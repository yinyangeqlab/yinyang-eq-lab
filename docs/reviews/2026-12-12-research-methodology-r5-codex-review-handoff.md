# Codex review handoff: research methodology R5

December 12, 2026 · prepared by Claude for the owner to pass to Codex manually

**What R5 is.** It closes the website findings from Codex's [R4 review](../../../../docs/reviews/2026-12-12-codex-research-methodology-r4-review.md) and includes a cumulative self-review of R1–R5. Details, evidence and line references are in [the R5 implementation note](2026-12-12-research-methodology-r5-implementation.md). The scientific study is not touched: the draft, both simulators, the saved results and the protocol files are byte-identical to R4.

## State

| Item | Value |
|---|---|
| Repository | `yinyangeqlab/yinyang-eq-lab` |
| Worktree / branch | `work/research-methodology` / `work/research-methodology` |
| Base and HEAD | `c33cdeceef0d3e97793a6a935b81ed4f703b0a05` (recorded update256); uncommitted, nothing staged |
| Cumulative patch R1–R5 | `artifacts/research-methodology/r5/research-methodology-r5.patch`, SHA-256 `8124c66d9dfceac9b9c1c86b5105f41d109e2dec74bef68084b7521904d623ce`, 53 paths. It reproduces the files byte for byte on a `git archive c33cdec` export. Excludes `artifacts/` and the R3–R5 review notes. |
| Approved R4 fixture bytes | `artifacts/research-methodology/r5/approved/` |
| Exact fixture diffs | `artifacts/research-methodology/r5/fixture-diffs-*.diff` |

## Changes to review

1. **Finding 9: moderation scope.** `site/lib/community-pilot.ts:163–211`.
   - With an operational omission, `moderatedBlocks` returns `analysedCatalogsOnly`, `protocolExcludedCatalogsOnly` and `knownSubtotal`, with a moderation-specific reason.
   - Otherwise it returns the complete number. `moderatedByCatalogKind` is always present.
   - Recording and undated totals stay analysed-only, with their own reason.
   - Both R4 cases are asserted with values in `check_community_v2_scope.mjs:133–192`: case A is 0/1/1, case B is 1/2/3. The R4 code gave 1 and 3.
2. **Alias removed.** `resumableAtFirstOpenPosition` is gone from source and all five fixtures. The scheduler test now checks:
   - a November-only lookup returns nothing;
   - with both months, the returned block is the December block ID;
   - the ordinal separately;
   - undated withholding;
   - that the alias is absent.
3. **Activity refresh.**
   - The count now comes from a bounded server summary (`site/app/api/owner-research/activity/route.ts:41–46`).
   - Loaded history is reconciled in `site/lib/activity-history.ts`: read through to loaded history in at most 4 extra pages, a 90 s re-read margin in at most 2 pages, and an explicit reset beyond that.
   - Requests are serialized in `site/components/use-activity-history.ts`.
   - Behavioral tests are in `scripts/checks/application/check_activity_history.mjs`, against the real route on SQLite, with the hook mounted in React. Codex's ending-event case now gives 200; R4 gave 201.
4. **Self-review fixes.** Each finding came from a separate read-only review and was checked against source before acting:
   - the re-read margin has its own page limit, so it can never trigger a reset;
   - the count uses the server's `asOf` plus elapsed time, correcting for device clock skew;
   - the heartbeat on returning to a tab waits for the Listen screen to resume;
   - `reconcileScope` and the new `recruitment.scope` name the analysed-catalog population;
   - assignments are grouped by block once;
   - the unused `lifecycleEvents` is removed.

## Checks run

- Focused suites pass.
- `verify --profile public` 143/144 (`run-8lTcH4`). The only failure is `live-source`, because the release manifest has not been refreshed.
- `tsc` 0 errors; ESLint clean on all changed source; `git diff --check` clean.
- Scanner on a scratch index of the 53 paths: exactly the four changed target-seed fixtures fail closed. The real index has nothing staged.

**Not covered:**

- No browser check: the owner page needs an admin exception.
- No run against real D1: the window-function query was run on node:sqlite only.
- The deferred heartbeat has a source assertion only.

## Fixtures needing fresh approval (not pinned)

`scripts/check-release.py` is unchanged from R4.

| Path | Previous | R5 SHA-256 |
|---|---|---|
| `scripts/checks/research/check_community_v2_scope.mjs` | approved `a89a21da…f14586` | `3feaba1e4e39c2996e6876893adb3b860bc7bee47425edff84e08cd5e2dffb69` |
| `scripts/checks/research/check_community_eligibility.mjs` | approved `fba399aa…f1a1da` (pin `15c9529f…`) | `b54d0ee8cd7b65728eb02c27e00f9d8b452f51f81dace395b30c581db417cc6a` |
| `scripts/checks/research/check_community_v2_report.mjs` | approved `bfb8b0d5…a0e318` (pin `40f056cb…`) | `60f283f59e315ac027cf296d069ce8bf0ed79aed27d4db208e85715d7b82f42e` |
| `scripts/checks/research/check_community_v2_coverage.mjs` | pinned `121b869f…6b8d` | `453be836e664b5d4b828ca1cdc3b55437ef64ac0b806fb0bf7b70abfeedeb0a9` |

## Questions for Codex

1. Is the server summary acceptable as the source of the activity count? It adds one bounded scan per 30 s on an owner-only page, with no `created_at` index and no migration.
2. Rows of someone who opted out, older than the refreshed range, stay visible until reload. This is unchanged from R4. Accept it, or require a fix (for example a periodic full reload)?
3. Are the reset threshold (more than 1000 new events) and the re-read limits (90 s, 2 pages) reasonable?

## Copyable prompt

```text
Read AGENTS.md, CLAUDE.md and docs/COORDINATION.md in yinyangeqlab/yinyang-eq-lab. Review, read-only, Claude's research methodology R5, which answers the website items of your R4 review (docs/reviews/2026-12-12-codex-research-methodology-r4-review.md) and adds a self-review of R1-R5. The study draft, simulators, saved results and protocol files are byte-identical to R4; study findings 1-8 stay out of scope.

Worktree work/research-methodology, branch work/research-methodology, base and HEAD c33cdeceef0d3e97793a6a935b81ed4f703b0a05 (recorded update256), uncommitted. Cumulative patch artifacts/research-methodology/r5/research-methodology-r5.patch, sha256 8124c66d9dfceac9b9c1c86b5105f41d109e2dec74bef68084b7521904d623ce (53 paths). Read docs/reviews/2026-12-12-research-methodology-r5-implementation.md and docs/reviews/2026-12-12-research-methodology-r5-codex-review-handoff.md in the worktree.

1. Verify, with file:line evidence, that R4 finding 9 (moderation subtotals each named by population: site/lib/community-pilot.ts), the alias removal and stronger scheduler test (site/lib/community-v2-analyses.ts, check_community_v2_scope.mjs), and the activity refresh finding (site/app/api/owner-research/activity/route.ts, site/lib/activity-history.ts, site/components/use-activity-history.ts, site/components/activity-monitoring-panel.tsx, scripts/checks/application/check_activity_history.mjs) are resolved, partial or not resolved. Judge the server active-window summary design, its cost, and the reset and re-read limits.

2. Check the self-review fixes (privacy-events.tsx visibility heartbeat, clock-skew correction, reconcileScope and recruitment.scope labels, grouping assignments by block, lifecycleEvents removal) for regressions.

3. Review these fixtures for the narrow target-seed exception in scripts/check-release.py, using the approved bytes in artifacts/research-methodology/r5/approved/ and the diffs in artifacts/research-methodology/r5/fixture-diffs-*.diff: check_community_v2_scope.mjs 3feaba1e4e39c2996e6876893adb3b860bc7bee47425edff84e08cd5e2dffb69; check_community_eligibility.mjs b54d0ee8cd7b65728eb02c27e00f9d8b452f51f81dace395b30c581db417cc6a; check_community_v2_report.mjs 60f283f59e315ac027cf296d069ce8bf0ed79aed27d4db208e85715d7b82f42e; check_community_v2_coverage.mjs 453be836e664b5d4b828ca1cdc3b55437ef64ac0b806fb0bf7b70abfeedeb0a9 (all under scripts/checks/research/). Do not pin, broaden the exception or weaken the scanner.

Give separate website implementation and scientific publication readiness judgments. Do not edit the reviewed branch, commit, push, deploy, access production data, recruit participants or enable Community numerical results. Write findings with file:line references and severity to docs/reviews/2026-12-12-codex-research-methodology-r5-review.md.
```
