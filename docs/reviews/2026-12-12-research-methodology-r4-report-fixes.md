# Research methodology r4: private report fixes after Codex R3

December 12, 2026 · Claude · worktree `work/research-methodology`, branch `work/research-methodology`, base and HEAD `c33cdeceef0d3e97793a6a935b81ed4f703b0a05` (recorded live update256), uncommitted.

Owner direction: "Yes, fix and pin", then "Yes, fix and hand off" for the expired-session fixtures. First answer: whether to make the two private-report fixes from [Codex's R3 review](2026-12-11-codex-research-methodology-r3-review.md) and pin the two fixtures it approved. The study findings (1–8) are not addressed here. The study stays on hold, and the draft is unchanged.

## What changed

| Codex R3 item | Reproduced first (new check, probe mode, R3 code) | Change |
|---|---|---|
| 9 · Medium · Scope block counts when a catalog changes | One catalog with one moderated block: `moderatedBlocks` 1, then 0 after a target was rejected, with `coverage.complete` true and bare recording and undated totals. Mixed case (one analysed catalog with a moderated block, one changed catalog with a moderated block): 1 instead of 2. | `site/lib/community-pilot.ts:160–198`. Moderation is counted in every in-scope catalog, including protocol-excluded ones, because it does not depend on targets. It is unavailable as a total only when a catalog was not examined. Recording and undated totals become `{available:false, analysedCatalogsOnly, scope, reason}` whenever any catalog was skipped, for either reason. `scope` gives the analysed, protocol and operational counts, and `reason` names both reasons. Protocol exclusions still leave coverage complete, so decisions for the remaining evidence stand (checked: trigger `not-met`, not `unavailable`). |
| 10 · Medium · The report cannot promise scheduler resumption | November and December blocks, each with 3 answers, clock December 11: the report said `resumableAtFirstOpenPosition {3:2}` and the text said the scheduler would resume there. `nextReference` resumes only December, at 3. A December cutoff after answer 2: `{}` while the scheduler resumes at 3. | `site/lib/community-v2-analyses.ts:190–229, 297`. New descriptive field `unchangedFirstOpenPositionSinceCutoff`. The `resumability` and `cutoffScope` text and the doc comments now say the figures are descriptive and make no claim about the scheduler, and why: it reads only the current month's catalog for a listener's rig and type. **`resumableAtFirstOpenPosition` is kept as a deprecated alias with identical values**, because the pinned `check_community_eligibility.mjs` and both newly approved fixtures assert it. Renaming it would change their bytes and void the pins. Remove the alias the next time those fixtures are revised. |
| Low · Activity count under pagination | Source read: the count is the latest event per session among the loaded rows, and the endpoint pages at 200. | `site/components/activity-monitoring-panel.tsx:61`: "Counted among the events loaded below". When more events exist, it adds "older events have not been loaded, so this can be lower than the true count until you load them". Assertion added in `scripts/checks/application/check_activity_monitoring.mjs`. |
| Fixture decision | Both files byte-identical to the approved hashes. | `scripts/check-release.py`: the two exact path and hash entries Codex approved, `check_community_v2_report.mjs` `40f056cb…1e95` and `check_community_v2_coverage.mjs` `121b869f…75fb8d`. No other change to the exception or scanner. The report fixture was then changed for the expired sessions (below), so its new pin is stale and fails closed until re-reviewed. |

New regression check `scripts/checks/research/check_community_v2_scope.mjs` (registry id `community-v2-scope`, public profile; allowlisted). It covers Codex's changed-catalog case, the mixed case, both exclusion reasons in one report (501-block catalog plus a changed catalog), the two scheduler cases above, and alias equality. It loads the real scheduler. `PROBE=1` prints the measured values.

## Fixtures for review (not pinned)

Three fixtures need Codex's hash review. None is pinned. The two that were pinned now fail the scanner (fail-closed) until their new hashes are approved. The approved copies are kept in `artifacts/research-methodology/r4/approved/` for diffing.

| Path | New sha256 | Was | Change |
|---|---|---|---|
| `scripts/checks/research/check_community_v2_scope.mjs` | `a89a21daf6c46080a8330a6f9677bb34090ccf8679de0ccbc1298f7dfff14586` | new | Findings 9 and 10 regressions (above) |
| `scripts/checks/research/check_community_eligibility.mjs` | `fba399aa526fc8a90786dd082248545af32a6cc9de813f9165886e8dbbf1a1da` | `15c9529f…4ced3` (pinned since R2) | Line 53 only: session expiry `now + 86400000` → `Date.UTC(2100, 0, 1)`, plus a block comment |
| `scripts/checks/research/check_community_v2_report.mjs` | `bfb8b0d5151a86fb81e4768e31c63a55dd2d9f555d970169e674f1cbd4a0e318` | `40f056cb…1e95` (approved in R3, pinned in r4) | Line 53 only: the same expiry change, plus a line comment |

The new check is disposable in-memory SQLite with every migration, synthetic flat target curves (status `approved`, then one set to `rejected` in memory), generated subjects and the two fixture recordings. It needs no live services and contains no production values.

**Why the expiry changed.** Both older fixtures created test sessions that expire at `now + 86400000`, where `now` is their fixed clock, 2026-12-11 12:00Z. The `ownership_session_guard` trigger (`site/drizzle/0025_legacy_review.sql:43–52`) compares that expiry with SQLite's real `unixepoch()`. From 2026-12-12 12:00Z both therefore stopped with "Active participation or independently verified legacy ownership required" when storing an answer. Before changing them, I confirmed the cause: ignored copies with only the expiry and the relative import depth changed (`artifacts/research-methodology/r4/expiry-probe/`) passed in full. `check_community_reference.mjs` and `check_community_v2_coverage.mjs` use the same expression but never reach the trigger, so they are unchanged.

## Checks (pinned Node 26.12.0)

- `verify --profile public`: **142/143** (`artifacts/verification/run-AjicYR`, log `artifacts/research-methodology/r4/verify-public.log`). The only failure is `live-source`, because the manifest is left for the release, as in r3. Passing suites include `community-v2-scope`, `community-v2-report`, `community-eligibility`, `community-v2-coverage`, `community-v2-analyses`, `community-estimator-intervals`, `validation-power-simulation` and activity monitoring.
- `tsc`: 0 errors. ESLint is clean on the three changed site files. `git diff --check` is clean.
- `check-release.py` on a scratch index of the 48 patch paths (the real index was untouched) flags exactly the three fixtures above. Everything else passes, including the newly pinned `check_community_v2_coverage.mjs`.
- Not run: a browser check of the panel sentence.

## Patch

r1+r2+r3+r4 against `c33cdec`, 48 paths (the 47 R3 paths plus the new check), excluding `artifacts/` and the review notes: `artifacts/research-methodology/r4/research-methodology-r4.patch`, with its sha256 in the `.sha256` beside it.
