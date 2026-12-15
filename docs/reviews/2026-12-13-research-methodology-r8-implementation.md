# Research methodology R8: older-page notice and mixed-confirmation coverage

December 13, 2026 · Claude · website only, local and uncommitted

R8 covers the two nonblocking follow-ups in Codex's [R7 review](../../../../docs/reviews/2026-12-13-codex-research-methodology-r7-review.md). That review rated the website implementation ready for integration review:

1. **Notice (code change).** The cleared-history notice now stays when an older-page response is thrown away.
2. **Coverage only.** A mixed-confirmation regression test for `refreshActivity`. No code changed for this, because the test passes on the R7 merge.

## State

| | |
|---|---|
| Worktree / branch | `work/research-methodology` / `work/research-methodology` |
| Base and HEAD | `c33cdeceef0d3e97793a6a935b81ed4f703b0a05` (recorded update256); all changes uncommitted, real index empty |
| Starting state | Checked against the R7 patch (SHA-256 `2b6c84fc92d177895771586b604fe7279da61fa6d9851bbb664337d34509eed2`, 53 paths): applied to a clean export of the base, all 53 files byte-identical |
| Cumulative patch | `artifacts/research-methodology/r8/research-methodology-r8.patch`, SHA-256 `28cf099b14925474e26a864d738d0bfeb170435809ccfdfa28ea8c405b851d3e`, 53 paths (same list as R6 and R7) |
| R7 to R8 | `artifacts/research-methodology/r8/r7-to-r8.diff`: 4 files, 75 lines added, 18 removed. R7 copies are in `artifacts/research-methodology/r8/r7-code/` |

Files changed since R7:

- `site/lib/activity-history.ts`
- `site/components/use-activity-history.ts`
- `site/components/activity-monitoring-panel.tsx`
- `scripts/checks/application/check_activity_history.mjs`

Byte-identical to R7:

- the activity route `site/app/api/owner-research/activity/route.ts`
- `scripts/check-release.py`
- the four pinned fixtures: `check_community_v2_scope`, `check_community_eligibility`, `check_community_v2_report` and `check_community_v2_coverage`

All 11 files in `artifacts/research-methodology/r5/study-r4-hashes.txt` report OK. `site/app/api/community-preferences/route.ts:3` still returns `publicReady: false`.

## 1. Keep the notice when an older page is discarded

**Before (R7 hook).** A completed older-page call always cleared the notice, including when the library discarded the page because expiry had made its cursor obsolete. In the new section 15 partial case, R7 kept the right rows, cursor and `hasMore`, but set `notice: false`. The assertion diff is in `before-and-mutation-detail.txt`.

**Change:**

- **Library.** `loadOlderPage` returns `{ history, accepted }` (`site/lib/activity-history.ts:145–151`).
  - A discarded page returns `accepted: false`, with the current rows and cursor after expiry (`:149`).
  - A page that joins returns `accepted: true` (`:150`).
  - `loadOlderActivity` keeps its signature and returns only the history (`:153–155`).
- **Hook.** The hook clears the reset and cleared notices only when `accepted` is true (`site/components/use-activity-history.ts:92–97`).
  - Refreshes still drop the cleared notice once nothing older remains to load (`:85`, unchanged).
- **Wording.** With rows still shown, the notice now ends: "Load older activity to see the entries still on the server again." With nothing shown it still ends: "Activity loads again after the next successful refresh." (`site/components/activity-monitoring-panel.tsx:20`.)
  - Deleted entries can't come back, so "still on the server" makes the promise accurate.

**Mounted coverage, section 15** (`scripts/checks/application/check_activity_history.mjs:589–627`):

1. Older pages expire and the newest 600 rows stay; the notice is shown.
2. An older page that joins is added, and the notice clears.
3. **Partial discard** (`:597–611`):
   - A just-loaded page expires while the next older page is in flight.
   - The response is discarded, keeping 600 rows, the same cursor, `hasMore` true and the notice.
   - An older page then accepted from that cursor clears the notice and joins without a gap.
4. **Whole-cache discard** (`:612–627`):
   - Everything expires while an older page is in flight.
   - The response is discarded: empty table, `hasMore` false, notice kept.
   - A successful refresh restarts at the newest page; the notice stays because older rows can still load.
   - Loading all older pages recovers the server history exactly, and the notice goes.

**Section 8** (`:281`) pins the new wording.

## 2. Mixed-confirmation regression (coverage)

**Section 16** (`scripts/checks/application/check_activity_history.mjs:629–654`) tests the library directly.

**Setup:**
- The cached top row was confirmed at t=0, and two older rows at t=20 s.
- A refresh starts at t=100 s with its first page held.
- A tick at t=121 s clears the whole cached suffix; the test asserts this happens.
- At t=122 s the refresh completes with two rows and the server's continuation cursor, which sits just below the second row.

**Asserted:** the result is exactly `['fresh', 'returned']`, `older` is the fetched cursor, and `hasMore` is true.

**R7 merge:** passes unchanged, so the test found no defect and the code is untouched for this item.

## Mutations

`artifacts/research-methodology/r8/mutations.txt` and `before-and-mutation-detail.txt`. Each case was run in an isolated copy under the session scratchpad (`r8iso`), never the worktree. That copy holds `site/drizzle`, `lib`, `components`, the owner-research and my-data API folders and `scripts/checks/application`, with `node_modules` linked. Each case starts from the R8 files.

| Mutation | Result |
|---|---|
| R7 hook (clears the notice after any older-page call) | **fails**: section 15 partial discard, `notice: false` |
| Refresh merges the starting rows **and** starting confirmation map, with commit-time expiry still running | **fails**: section 16 gets `fresh, returned, older-a, older-b` and cursor `older-b` instead of `returned` |
| Refresh merges the starting rows only (live confirmation map) | passes, as Codex predicted: those rows have no confirmation time in the live map and are cleared at commit |
| A discarded older page reported as accepted | fails (section 15) |
| An obsolete older page appended below a gap | fails (section 15) |
| Control: unmutated R8 files | passes |

## Verification

Node 26.12.0 (the pinned toolchain), synthetic data only.

**Activity check.**
- Passes, 10 of 10 repeated runs (`repeat.txt`).
- Its `PROBE=1` output records the new values: `discardedOlderPartial`, `discardedOlderWhole` and `mixedConfirmation`.

**Focused suites** (`focused.log`), all exit 0:
- Activity: activity history, activity monitoring, main workflows.
- Community: v2 scope, eligibility, v2 report, v2 coverage, v2 analyses, estimator intervals, reference.
- `scripts/check_release_fixtures.py` PASS: mutated and new fixtures are refused.

**Static checks.**
- `tsc --noEmit` exit 0 (`tsc.log`).
- ESLint exit 0 on the four changed files (`eslint-files.txt`, `eslint.log`).
- `git diff --check` clean.

**`verify --profile public`:** 143 of 144 passed, 12 outside coverage (`run-42hNzl`, `verify-public.log`).
- The only failure is **`live-source`**, the source-manifest check. It lists files that differ from `docs/rebuild-manifest.json`, which is refreshed during release preparation.
- This is a manifest failure, not an implementation failure, and the same as R5 to R7.

**Release scanner.** Run on a scratch index of `c33cdec` plus the same 53 paths: "Release check passed for 53 staged files", exit 0 (`check-release.log`). The real index stayed empty.

**Patch.** Applying `research-methodology-r8.patch` to a `git archive c33cdec` export gives all 53 files byte-identical to the worktree (`clean-apply.txt`: bad=0).

## Remaining before integration or release

- **Integration review**, read-only, by Codex (handoff beside this note).
- **Integration itself:** which release carries this work, the commits, and the identity check before each commit. Each needs owner approval.
- **Release preparation:**
  - Manifest refresh, which clears `live-source`.
  - Release labels.
  - Pinned build.
  - Full `verify` on the release tree.
- **Browser check.** The owner panel needs an admin exception, or a synthetic owner harness. Codex suggested a hide-and-resume smoke test for timer throttling and OS suspend.
- **Route cost.** Measure on staged synthetic D1 data with distinct cursors, protected history and consent changes, as in Codex's R6 review. Consider a time-leading index only if reads dominate there.

## Not changed

- The study draft, simulations, results, protocols and scientific findings.
- Public Community numerical results stay disabled.
- No production access, recruitment, commit, push, merge, integration or deployment.
