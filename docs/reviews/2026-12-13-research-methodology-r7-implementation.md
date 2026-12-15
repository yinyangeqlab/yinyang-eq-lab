# Research methodology R7: activity rows expire during failed refreshes, and the periodic heartbeat waits during resume

December 13, 2026 · Claude · website only, local and uncommitted

R7 answers the two remaining findings in Codex's [R6 review](../../../../docs/reviews/2026-12-13-codex-research-methodology-r6-review.md):

- **Medium:** expired cached activity stayed visible while refreshes failed.
- **Low:** the 30-second heartbeat could send during the tab-return wait.

Nothing else changed.

## State

| | |
|---|---|
| Worktree | `work/research-methodology` |
| Branch | `work/research-methodology` |
| Base and HEAD | `c33cdeceef0d3e97793a6a935b81ed4f703b0a05` (recorded update256); all changes uncommitted, real index empty |
| Starting state | Checked against the R6 patch (SHA-256 `7235cf99c1459681b10ab18ffdc9d0660deec9a97f9c24ad74ad77a6fc0524d9`, 53 paths): applied to a clean export of the base, all 53 files byte-identical to the worktree |
| Cumulative patch | `artifacts/research-methodology/r7/research-methodology-r7.patch`, SHA-256 `2b6c84fc92d177895771586b604fe7279da61fa6d9851bbb664337d34509eed2`, 53 paths (the same path list as R6) |
| R6 to R7 | `artifacts/research-methodology/r7/r6-to-r7.diff`: 5 files, 201 lines added, 42 removed. R6 copies are in `artifacts/research-methodology/r7/r6-code/` |

Files changed since R6:

- `site/lib/activity-history.ts`
- `site/components/use-activity-history.ts`
- `site/components/activity-monitoring-panel.tsx`
- `site/components/privacy-events.tsx`
- `scripts/checks/application/check_activity_history.mjs`

Unchanged since R6:

- The route `site/app/api/owner-research/activity/route.ts`.
- `scripts/check-release.py` and the four approved fixtures. Their hashes match R6 and the four exact pins.
- All Community code.
- The 11 study-scope files. `sha256sum -c artifacts/research-methodology/r5/study-r4-hashes.txt` reports all OK.
- `site/app/api/community-preferences/route.ts:3`, which still returns `publicReady: false`.

## 1. Expiry during failed refreshes (medium)

### Before (R6 code)

Measured with `artifacts/research-methodology/r7/probe-r6-vs-r7.mjs r6`; output in `probe-r6.json`. The probe swaps in the R6 hook, library and component from `r6-code/`.

**Setup:**
- 2,003 synthetic events.
- One opted-out row, one erased row and one protected row, more than 800 events deep. That is below the 600 rows a refresh re-reads.
- All of it loaded through the mounted hook, then the exact opt-out and erasure statements run.

**Ten failed refreshes, 30 s apart:** the deleted rows were visible at every step, including after 300 s, as Codex observed. All 2,003 rows stayed loaded.

**A refresh in flight when the rows pass two minutes:**
- While the refresh was waiting for its second page, the rows were still shown.
- After it finished, they were still shown, because R6 merged its starting snapshot and judged expiry at the first page's arrival.

### Change

- **Per-page confirmation.** Each row's `seenAt` is now the arrival time of the page that returned it, not the first page's time (`site/lib/activity-history.ts:99`, `:135`).
- **Display tick.**
  - Every second, the hook runs `clearUnconfirmed` on the history as it is (`site/components/use-activity-history.ts:66–69`, `:96`).
  - This runs whether the last refresh succeeded, failed, timed out or is still reading pages.
  - The tick commits the shortened history, so the table and its filters (which search loaded rows only) lose the rows together.
- **Bound.**
  - A row leaves the screen at the first tick more than `CONFIRM_MS` (120 s) after the server last returned it, so within 121 s.
  - The rule is unchanged: the first expired row and everything below it are cleared, and the older cursor moves to just below the last kept row (`site/lib/activity-history.ts:77–82`).
  - If every row has expired, the history is empty, `older` is null and `hasMore` is false. The next successful refresh starts again from the newest page.
- **Late refresh.**
  - `refreshActivity` takes a `current()` getter. The hook passes the history as it is now (`site/components/use-activity-history.ts:64`, `:77`).
  - Fetched rows are merged with the current rows below the fetched range, not with the starting snapshot (`site/lib/activity-history.ts:115–118`).
  - If none remain below that range, the fetched pages are the history and older pages continue below the last fetched page.
  - Expiry is applied again when the result is committed, at that moment (`:104`).
  - A deleted row the refresh did not return therefore cannot come back. A row the server did return is confirmed and can reappear.
- **Late older page.**
  - `loadOlderActivity` checks that the history still ends at the cursor the request used.
  - If rows expired meanwhile, the page no longer joins without a gap. It is dropped, and the current history is returned with expiry applied (`site/lib/activity-history.ts:144–149`).
  - Loading older again continues from the current cursor.
- **Elapsed-time clock.**
  - The hook's default clock is now `performance.timeOrigin + performance.now()` (`site/components/use-activity-history.ts:9`). This is monotonic, so changing the device's wall clock does not shorten or extend the lifetime.
  - The server summary and row status already used only differences on this clock.
- **Notice.** In the panel (`site/components/activity-monitoring-panel.tsx:20`):
  - "Loaded activity the server hasn’t returned again for 2 minutes is cleared, even while refreshes fail, so entries removed by an opt-out or a deletion don’t stay on screen."
  - It then adds either "Load older activity to see the cleared entries again." or, when nothing is left, "Activity loads again after the next successful refresh."
  - The notice stays until older activity is loaded, or until a successful refresh leaves nothing older to load (`site/components/use-activity-history.ts:85`).
- **Unchanged:**
  - The server summary still drives the headline count.
  - Retention still keeps protected rows on the server's clock.
  - Pagination limits are unchanged: 4 catch-up pages, 2 re-read pages, the 1,000-event reset notice and the 20 s page timeout.
  - The opt-out and erasure statements are untouched.

### After (R7 code)

From `probe-r7.json` and the check's measured values:

| Case | R6 | R7 |
|---|---|---|
| Deleted rows visible after each failed refresh (30 s steps) | shown at all 10 steps | shown at 30–120 s, gone from 150 s |
| Rows loaded after 300 s of failures | 2,003 | 0 (whole cache expired; panel says it reloads on the next success) |
| Refresh in flight at +130 s: rows shown while waiting | 2,003, deleted rows shown | 600, deleted rows gone |
| Same refresh after it finishes at +135 s | 2,003, deleted rows shown | 600, deleted rows gone, more to load |

### Mounted coverage

In `scripts/checks/application/check_activity_history.mjs`; shared fixture at `:496–516`.

**Section 13 (`:517–553`), opt-out and erasure below the re-read range, then ten failed refreshes:**
- The rows are shown until 120 s and gone at 150 s.
- `refreshFailed` is true.
- The whole cache expired and the notice is set.
- The exact boundary: still shown at `CONFIRM_MS`, gone 1 ms later.
- Recovery: a successful refresh, then Load older, gives the server history exactly.
  - The protected row is back; the opted-out and erased rows are not.
  - The notice stays until older activity is loaded.

**Section 14 (`:555–582`), a refresh in flight when cached rows expire:**
- The first page arrives before expiry, and the refresh is held waiting for its second page.
- A tick at +130 s clears the rows while the request is pending.
- The finished refresh leaves 600 contiguous rows with no deleted row.

**Section 15 (`:583–604`), older activity after expiry:**
- Loading older from the cursor that is left equals the server history, including the protected row.
- An older-page load still in flight when everything expires adds nothing below a gap.
- The next refresh and older pages give the server history again.

**Section 9, library level:** the existing deletion tests still pass with the new signatures. `loadOlderActivity` now takes a clock function.

## 2. Periodic heartbeat during the tab-return wait (low)

### Before (R6 code)

`probe-r6.json`, `periodicDuringResume`. The 30-second timer was fired after the tab became visible and before Listen reported. It sent `/listen false`, followed by `/listen true` once Listen reported, as Codex observed.

### Change

`site/components/privacy-events.tsx:61`: the interval sends only when no resume is pending (`if (!resumePending) heartbeat()`). These are unchanged:
- The single resume send (`:51`).
- The 1-second fallback.
- Cancellation on hide and on leaving the route (`:52–58`, cleanup).

### After and coverage

`probe-r7.json`: nothing is sent during the wait, then exactly `/listen true`. The mounted test (section 12) now captures the real interval:

- The ordinary periodic heartbeat sends the running test (`:467`).
- While hidden it sends nothing.
- Shown and waiting, the periodic heartbeat sends nothing (`:470–474`, asserted against `[]`).
- The report then sends exactly one active heartbeat, with no duplicate from the fallback.
- The periodic heartbeat resumes afterwards (`:476`).
- After the unchanged-phase fallback, the periodic heartbeat is not held back (`:481`).

The hide and navigation steps are kept.

## Mutation checks

`artifacts/research-methodology/r7/mutations.txt`. Each mutation was applied to one file, the check was run, and the file was restored and compared.

| Mutation | Check |
|---|---|
| R6 interval (no resume guard) | fails: periodic heartbeat during the wait |
| Display-tick expiry removed | fails: rows still shown after 150 s of failures |
| Late older page added below a gap | fails |
| Later pages' rows never marked confirmed | fails (section 2) |
| R6 late merge: starting snapshot, expiry at first-page arrival | fails: the finished refresh brings the rows back |
| Starting snapshot only (expiry still at commit time) | **passes** |

**Why the last mutation passes:**
- Expiry only removes more rows as time passes. A row the tick removed has a confirmation time already past the lifetime at commit, so the commit-time expiry removes it again even when merging from the snapshot.
- So the `current()` merge is defence in depth that no test isolates. The tested guarantee is commit-time expiry with per-page confirmation times.
- The merge also sets the older cursor directly from the current history.

## Verification

All on Node 26.12.0, the pinned toolchain, with synthetic data only.

**Focused suites** (`artifacts/research-methodology/r7/focused.log`), all exit 0:
- `activity-history`
- `activity-monitoring`
- `main-workflows`
- `community-v2-scope`, `community-eligibility`, `community-v2-report`, `community-v2-coverage`, `community-v2-analyses`, `community-estimator-intervals` and `community-reference`
- `scripts/check_release_fixtures.py` PASS: mutated and new fixtures refused.

**Repeatability:** the activity check passed 13 times in a row, 3 of them under four busy CPU cores.
- An earlier draft of sections 13–15 waited a fixed 5 ms for refreshes and failed once in a rerun.
- Those steps now await the refresh itself.

**Static checks:**
- `tsc --noEmit` exit 0 (`tsc.log`).
- ESLint exit 0 on 24 files: changed and new site TS/TSX plus the activity check (`eslint-files.txt`, `eslint.log`).
- `git diff --check` clean; no trailing whitespace in untracked source.

**`verify --profile public`:** 143/144 passed, 12 outside coverage (`run-CyKZNW`, `verify-public.log`).
- The one failure is **`live-source`**, the source-manifest check. It lists files that differ from `docs/rebuild-manifest.json` because the manifest is refreshed at release preparation.
- It is a manifest failure, not an implementation failure, and it is the same as R5 and R6.

**Release scanner:** run on a scratch index built from `c33cdec` plus the 53 R6 paths. "Release check passed for 53 staged files", exit 0 (`check-release.log`). The real index stayed empty.

**Patch reproduction:** applying `research-methodology-r7.patch` to a `git archive c33cdec` export gives all 53 files byte-identical to the worktree (`clean-apply.txt`: bad=0). The `.sha256` check reports OK.

## Coverage limits

- No browser check: the owner research page needs an admin exception.
- The display tick and heartbeat were tested in React with injected clocks and fake timers. Real browser timer throttling in background tabs was not tested.
  - A throttled tab may tick less often. The first tick after it wakes still clears expired rows.
- No real D1; the route is unchanged and was not re-measured.
- When every refresh fails for more than two minutes, the table empties. That is the intended bound, and the panel explains it.

## Not changed

- The study draft, simulators, saved results, protocols and findings 1–8.
- Public Community numerical results (still disabled).
- The route, scanner pins and fixtures.
- No production access, recruitment, commit, push, merge, publication or deployment.
