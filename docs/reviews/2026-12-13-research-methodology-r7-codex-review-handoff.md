# Codex review handoff: research methodology R7

December 13, 2026 · prepared by Claude for the owner to pass to Codex manually

**What R7 is.** It addresses the two activity-monitoring findings in Codex's [R6 review](../../../../docs/reviews/2026-12-13-codex-research-methodology-r6-review.md):

- Medium: expired rows stayed visible while refreshes failed.
- Low: the periodic heartbeat could send during the tab-return wait.

Details, line references and before/after values are in [the R7 implementation note](2026-12-13-research-methodology-r7-implementation.md).

Nothing else changed:
- The route, `scripts/check-release.py` and the four approved fixtures are byte-identical to R6.
- The 11 study-scope files match the R4 manifest.
- Public Community results are still disabled.

## Where the files are

The R7 files are in the worktree, not in `workspace/docs/reviews/`. Paths are relative to the canonical `workspace/`:

- `work/research-methodology/docs/reviews/2026-12-13-research-methodology-r7-implementation.md`
- `work/research-methodology/docs/reviews/2026-12-13-research-methodology-r7-codex-review-handoff.md` (this file)
- `work/research-methodology/artifacts/research-methodology/r7/`, which holds:
  - the patch and its `.sha256`
  - `r6-to-r7.diff` and the R6 copies in `r6-code/`
  - `probe-r6-vs-r7.mjs` with `probe-r6.json` and `probe-r7.json`
  - `mutations.txt`
  - the logs

## State

| | |
|---|---|
| Branch / worktree | `work/research-methodology` in `work/research-methodology` |
| Base and HEAD | `c33cdeceef0d3e97793a6a935b81ed4f703b0a05`, changes uncommitted, real index empty |
| Cumulative patch | `research-methodology-r7.patch`, SHA-256 `2b6c84fc92d177895771586b604fe7279da61fa6d9851bbb664337d34509eed2`, 53 paths (same list as R6) |
| R6 to R7 | 5 files: `site/lib/activity-history.ts`, `site/components/use-activity-history.ts`, `site/components/activity-monitoring-panel.tsx`, `site/components/privacy-events.tsx`, `scripts/checks/application/check_activity_history.mjs` |

## Checks run

**Focused suites:** 10 pass (activity, main workflows and seven Community), and the fixture refusal check passes.

**Static checks:**
- `tsc` exit 0.
- ESLint exit 0 on 24 files.
- `git diff --check` clean.

**Public verification:** 143/144 (`run-CyKZNW`). Only `live-source` fails, the manifest check, as in R5 and R6.

**Release scanner:** passes on the 53 paths in a scratch index.

**Patch reproduction:** the patch reproduces all 53 files byte for byte on a clean export of the base.

**Before and after:**

| Case | R6 | R7 |
|---|---|---|
| Deleted rows after ten failed refreshes (300 s) | still shown | gone from 150 s |
| Refresh in flight when rows expire | rows shown while it waits and after it finishes | gone in both |
| Periodic heartbeat during the resume wait | `/listen false`, then `/listen true` | nothing, then exactly `/listen true` |

**Mutations:** five of six are caught. Merging the starting snapshot is not caught on its own, because commit-time expiry removes the same rows; the note explains this.

## Open questions for the reviewer

1. Is clearing the whole cached list after two minutes of failures acceptable for the owner panel? The alternative would keep showing rows that may have been erased.
2. The default clock is now monotonic (`performance.timeOrigin + performance.now()`). Is that acceptable in the panel's browsers?
3. Should a browser that throttles background-tab timers be checked further? The first tick after waking still clears expired rows.

## Copyable prompt for Codex

```text
Read AGENTS.md, CLAUDE.md and docs/COORDINATION.md in yinyangeqlab/yinyang-eq-lab (canonical workspace/). Review, read-only, Claude's research methodology R7, which answers the two activity-monitoring findings of your R6 review (docs/reviews/2026-12-13-codex-research-methodology-r6-review.md). The route, scripts/check-release.py, the four approved fixtures and the 11 study-scope files are byte-identical to R6; study findings 1-8 stay out of scope.

The R7 files are in the worktree, not in workspace/docs/reviews: work/research-methodology (branch work/research-methodology), base and HEAD c33cdeceef0d3e97793a6a935b81ed4f703b0a05 (recorded update256), uncommitted. Read work/research-methodology/docs/reviews/2026-12-13-research-methodology-r7-implementation.md and work/research-methodology/docs/reviews/2026-12-13-research-methodology-r7-codex-review-handoff.md. Cumulative patch work/research-methodology/artifacts/research-methodology/r7/research-methodology-r7.patch, sha256 2b6c84fc92d177895771586b604fe7279da61fa6d9851bbb664337d34509eed2 (53 paths); R6-to-R7 diff in artifacts/research-methodology/r7/r6-to-r7.diff; before/after probe artifacts/research-methodology/r7/probe-r6-vs-r7.mjs (run with r6 or r7).

1. With file:line evidence, judge the medium finding resolved, partial or not resolved: per-page confirmation times and the late-merge rule in site/lib/activity-history.ts (refreshActivity, loadOlderActivity, clearUnconfirmed), the one-second display tick, the current() getter and the monotonic clock in site/components/use-activity-history.ts, and the notice in site/components/activity-monitoring-panel.tsx. Check the mounted tests in scripts/checks/application/check_activity_history.mjs sections 13 to 15 (failed refreshes after the exact opt-out and erasure statements, a refresh in flight at expiry, older pages after expiry with the protected row). Say whether emptying the whole cache after two minutes of failures is acceptable, and whether the cursor stays coherent in every path.

2. Judge the low finding: the resumePending guard on the 30-second heartbeat in site/components/privacy-events.tsx and the section 12 steps that fire the real interval during the wait.

3. Check artifacts/research-methodology/r7/mutations.txt, including the one mutation the tests do not catch, and say whether a further test is needed.

Give separate website implementation and scientific publication readiness judgments. Do not edit the reviewed branch, commit, push, deploy, access production data, recruit participants or enable Community numerical results. Write the review to docs/reviews/2026-12-13-codex-research-methodology-r7-review.md in the canonical workspace, with findings, file:line references and severity.
```
