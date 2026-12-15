# Codex review handoff: research methodology R6

December 13, 2026 · prepared by Claude for the owner to pass to Codex manually

**What R6 is.** It addresses the activity-monitoring findings from Codex's [R5 review](../../../../docs/reviews/2026-12-12-codex-research-methodology-r5-review.md) and pins the four fixtures that review approved. Details, line references and before/after values are in [the R6 implementation note](2026-12-13-research-methodology-r6-implementation.md).

The Community report code and the study are untouched:
- The study draft, simulators, saved results and protocol files are byte-identical to R4.
- The four Community fixtures are byte-identical to the approved R5 blobs.

## Where the files are

All paths are relative to the canonical `workspace/` folder. Codex's earlier status note (`docs/reviews/2026-12-13-codex-research-methodology-r6-review.md`) did not find them because they did not exist yet.

| What | Path |
|---|---|
| Worktree | `work/research-methodology` (branch `work/research-methodology`) |
| Implementation note | `work/research-methodology/docs/reviews/2026-12-13-research-methodology-r6-implementation.md` |
| This handoff | `work/research-methodology/docs/reviews/2026-12-13-research-methodology-r6-codex-review-handoff.md` |
| Cumulative patch R1–R6 | `work/research-methodology/artifacts/research-methodology/r6/research-methodology-r6.patch`, SHA-256 `7235cf99c1459681b10ab18ffdc9d0660deec9a97f9c24ad74ad77a6fc0524d9`, 53 paths |
| R5 → R6 diff and R5 source copies | `work/research-methodology/artifacts/research-methodology/r6/r5-to-r6.diff`, `r6/r5-code/` |
| Probes and measurements | `r6/probe-before.mjs`, `r6/probe-before-r5-code.json`, `r6/activity-probe-after.json`, `r6/measure-activity-route.mjs`, `r6/route-measurement.json`, `r6/mutation-heartbeat-r5-component.txt` |

**Base and HEAD:** `c33cdeceef0d3e97793a6a935b81ed4f703b0a05` (recorded update256). Everything is uncommitted and nothing is staged.

**Patch convention:** same as R5. The patch reproduces the files byte for byte on a `git archive c33cdec` export.

## Changes to review

1. **Deleted rows below the re-read range (medium).**
   - Rows the server has not returned again for more than `CONFIRM_MS` (two minutes) are cleared, together with everything below them.
   - The older cursor continues right below what is kept.
   - The panel says when this happened.
   - Code: `site/lib/activity-history.ts:41,70–107`.
   - Tested with the exact opt-out and erasure statements from `my-data/route.ts` and `privacy-erasure.ts` (`check_activity_history.mjs:303–365`): Codex's case, a deleted row far outside the time margin, a history that is never cleared, protected retention, and the pure clearing rule.
2. **Summary and row status clock (low).**
   - The summary is aged from when its first page arrived.
   - Row status uses the same server-adjusted clock.
   - Tested in the mounted hook with a delayed catch-up and a fast device clock (§10).
3. **Stalled pages (low).**
   - Each page has a 20 s timeout, and the request in flight is cancelled on unmount (§11).
4. **Wording (low).**
   - The reset notice describes the scan limit.
   - A new sentence says status comes from loaded events.
5. **Tab-return heartbeat (low).**
   - It now waits for the Listen screen's report, with a 1 s fallback when the phase did not change.
   - Cleanup cancels a pending heartbeat.
   - Code: `site/components/privacy-events.tsx:51–65`, `site/lib/activity-contract.ts:95–111`, `site/components/use-running-test.ts:21`.
   - Mounted test with the real component and hook (§12).
6. **Scanner pins.**
   - `scripts/check-release.py:80–84` now holds Codex's four approved hashes and nothing else new.
   - The scanner passes on a scratch index of the 53 paths, and `check_release_fixtures.py` still refuses mutated and new fixtures.

The owner activity route is unchanged. Measured median time per request on local SQLite with 500,000 retained rows:

| Query | Median time |
|---|---|
| Cleanup | 51 ms |
| List page | 283 ms |
| Summary | 24 ms |

At 100,000 rows each is about one fifth of that. Changing the route (a `created_at`-leading index, or skipping the cleanup on older pages) is left as an owner decision.

## Checks run

- **Focused suites:** pass.
- **`verify --profile public`:** 143/144 (`run-jaJ9BL`). The only failure is `live-source`, because the release manifest has not been refreshed.
- **Type check, lint and whitespace:** `tsc` 0 errors; ESLint clean on all 23 changed site files and the activity check; `git diff --check` clean.
- **Study files:** byte-identical to R4.
- **Real Git index:** nothing staged.

**Not covered:**

- No browser check: the owner page needs an admin exception.
- No real D1.
- The heartbeat's timing is checked only with React and fake timers.

## Questions for Codex

1. Is clearing older rows after two minutes an acceptable bounded fix, compared with revalidating them? Is two minutes the right bound?
2. Does the measured route cost justify an index migration or skipping the cleanup on older-page requests before integration?
3. Is the heartbeat coordination through `onComparisonReport` and the 1 s fallback sound?

## Copyable prompt

```text
Read AGENTS.md, CLAUDE.md and docs/COORDINATION.md in yinyangeqlab/yinyang-eq-lab (canonical workspace/). Review, read-only, Claude's research methodology R6, which answers the activity-monitoring findings of your R5 review (docs/reviews/2026-12-12-codex-research-methodology-r5-review.md) and pins the four fixtures you approved there. The study draft, simulators, saved results and protocol files are byte-identical to R4; study findings 1-8 stay out of scope.

The R6 files are in the worktree, not in workspace/docs/reviews: work/research-methodology (branch work/research-methodology), base and HEAD c33cdeceef0d3e97793a6a935b81ed4f703b0a05 (recorded update256), uncommitted. Read work/research-methodology/docs/reviews/2026-12-13-research-methodology-r6-implementation.md and work/research-methodology/docs/reviews/2026-12-13-research-methodology-r6-codex-review-handoff.md. Cumulative patch work/research-methodology/artifacts/research-methodology/r6/research-methodology-r6.patch, sha256 7235cf99c1459681b10ab18ffdc9d0660deec9a97f9c24ad74ad77a6fc0524d9 (53 paths); R5-to-R6 diff in artifacts/research-methodology/r6/r5-to-r6.diff.

1. With file:line evidence, judge each R5 finding resolved, partial or not resolved: rows deleted below the re-read range (site/lib/activity-history.ts CONFIRM_MS and clearUnconfirmed; tests in scripts/checks/application/check_activity_history.mjs sections 9 to 12, using the exact opt-out and erasure statements), the summary anchored to first-page receipt, row status on the server-adjusted clock, page timeouts and cancellation (site/components/use-activity-history.ts), the reset and status wording (site/components/activity-monitoring-panel.tsx), and the tab-return heartbeat (site/components/privacy-events.tsx, site/lib/activity-contract.ts, site/components/use-running-test.ts). Say whether clearing after two minutes is an acceptable bounded fix.

2. Check that scripts/check-release.py adds only your four approved exact path and hash pins and that the scanner otherwise keeps its fail-closed behavior.

3. Assess the route cost measurement (artifacts/research-methodology/r6/route-measurement.json) and whether an index or a cleanup change is needed before integration.

Give separate website implementation and scientific publication readiness judgments. Do not edit the reviewed branch, commit, push, deploy, access production data, recruit participants or enable Community numerical results. Replace your status note docs/reviews/2026-12-13-codex-research-methodology-r6-review.md in the canonical workspace with the review, with findings, file:line references and severity.
```
