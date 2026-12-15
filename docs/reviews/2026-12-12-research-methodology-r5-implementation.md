# Research methodology R5: remaining website findings from Codex's R4 review

December 12, 2026 · Claude · answers [Codex's R4 review](../../../../docs/reviews/2026-12-12-codex-research-methodology-r4-review.md) (canonical `workspace/docs/reviews/`)

**Scope.** Website implementation only. The study draft, both simulators, the saved simulation results and the protocol files are byte-identical to R4 (checked with `sha256sum -c artifacts/research-methodology/r5/study-r4-hashes.txt`, 11 files OK). Study findings 1–8 from R3 remain open for their own revision. Public Community numerical results stay disabled (`publicReady: false`).

## State

| Item | Value |
|---|---|
| Repository | `yinyangeqlab/yinyang-eq-lab` |
| Worktree / branch | `work/research-methodology` / `work/research-methodology` |
| Base and HEAD | `c33cdeceef0d3e97793a6a935b81ed4f703b0a05` (recorded update256); all changes uncommitted, nothing staged |
| Cumulative patch (R1–R5) | `artifacts/research-methodology/r5/research-methodology-r5.patch`, SHA-256 `8124c66d9dfceac9b9c1c86b5105f41d109e2dec74bef68084b7521904d623ce`, 53 paths (R4 48 plus the new activity history module, hook and check, the owner activity route and `check_main_workflows.mjs`); applying it to a `git archive c33cdec` export reproduces every file byte for byte |
| Patch convention | Same as R4: everything under `site/`, `scripts/`, `docs/research/`, plus the R1 and R2 review notes; excludes `artifacts/` and the R3, R4 and R5 review notes |

## R4 → R5 change inventory

| File | Change |
|---|---|
| `site/lib/community-pilot.ts` | Moderation counted per population (`moderatedAnalysed`, `moderatedProtocol`, lines 163, 173, 178). Recording and undated totals use `analysedOnly` (187) with their own reason. With an operational omission, `moderatedBlocks` is `{available:false, analysedCatalogsOnly, protocolExcludedCatalogsOnly, knownSubtotal, scope, reason}` (190); otherwise the complete number. New `moderatedByCatalogKind` always (211). Assignments grouped by block once (88–91, self-review). |
| `site/lib/community-v2-analyses.ts` | Alias `resumableAtFirstOpenPosition` removed; `unchangedFirstOpenPositionSinceCutoff` only (226). `reconcileScope` (222) and new `recruitment.scope` (257) name the analysed-catalog population (self-review). |
| `site/app/api/owner-research/activity/route.ts` | New active-window summary on the newest-page request only (41–46): latest event per session among events in the last 90 s, kept when it says a test is active; at most 1000 timestamps plus `limited`; no IDs returned. |
| `site/lib/activity-history.ts` (new) | Pure reconciliation: `refreshActivity` (51), `loadOlderActivity`, `activeCount` with clock-skew correction (94), `latestBySession`, `activeCountText` (109). |
| `site/components/use-activity-history.ts` (new) | Hook: one request at a time through a promise queue (34), a waiting refresh is not queued twice, results ignored after unmount, 30 s refresh, 1 s clock. |
| `site/components/activity-monitoring-panel.tsx` | Uses the hook; count sentence from `activeCountText`; reset notice; keeps "This does not prove someone is listening." |
| `site/components/privacy-events.tsx` | Heartbeat on becoming visible waits one task for the Listen screen to resume (43, self-review). |
| `site/lib/activity-contract.ts` | Unused `lifecycleEvents` removed (self-review). |
| Fixtures | Alias assertions renamed in `check_community_{eligibility,v2_report,v2_coverage,v2_analyses}.mjs`; `check_community_v2_scope.mjs` rewritten around both R4 cases, the stronger scheduler test, undated withholding, alias absence and a session-expiry test. |
| Checks | New `scripts/checks/application/check_activity_history.mjs` (registered `activity-history`, public profile). `check_activity_monitoring.mjs`: two wording assertions point to the new text. `check_main_workflows.mjs`: its mounted panel harness now loads the real hook and its fake response carries the new `active` summary; its assertions are unchanged. |
| Registry and allowlist | `activity-history` suite added; `community-v2-scope` scope text updated; three new files added to `scripts/peqdb-source-allowlist.json`. |
| `scripts/check-release.py` | **Unchanged from R4.** |

## Resolution of the R4 findings

| R4 item | Resolution | Evidence |
|---|---|---|
| 9 · Medium · partial moderation subtotal named the wrong population | **Fixed.** Each figure names the catalogs it covers. Recording and undated stay analysed-only. Protocol exclusions keep decisions; operational omissions withhold them. | `site/lib/community-pilot.ts:163–211`; `scripts/checks/research/check_community_v2_scope.mjs:133–192` |
| 10 · alias kept temporarily | **Removed**, as recommended for the next coordinated fixture revision. No application consumer existed; the five fixtures use the canonical name. `grep -rn resumableAtFirstOpenPosition site scripts` finds nothing. | `site/lib/community-v2-analyses.ts:226–227`; scope fixture asserts absence (`:223`, `:241`) |
| 10 · test improvement | **Done.** November-only lookup returns `{block:null}`; with November and December, the returned block ID is the December one, the ordinal checked separately; undated block withheld and in neither map. | `check_community_v2_scope.mjs:194–243` |
| Low · a refresh could skip the event that ends a test | **Fixed** with a server summary for the count and contiguous client history. | `route.ts:41–46`, `activity-history.ts:51–80`, `use-activity-history.ts:34–66`; `check_activity_history.mjs` |
| Clock clarification | Study time stays the fixed `Clock`; sessions expire in 2100, so no fixture depends on the real date. A dedicated test now shows an expired session is refused by `ownership_session_guard` and a live one starts a block. `check_community_reference.mjs` is untouched (its `Date.now()`-relative expiry does not age). | `check_community_v2_scope.mjs:245–259` |

### Design choice for the activity count

Two approaches were evaluated:

- **Client reconciliation only.** The count would be correct only after every page since the last refresh had been read. It needs unbounded reads under load, or it stays wrong.
- **Server summary (chosen).** One bounded query per refresh over events in the last 90 seconds. A session is active only if its latest event is inside the window, so older events are never needed. The count no longer depends on loaded history.

Loaded history is still reconciled, because each row's status ("Active in test" or "Last seen") comes from it.

- A refresh reads newer pages until it reaches the newest loaded event, at most 4 extra pages.
- It then re-reads a 90-second margin below that event, at most 2 extra pages, so an event committed late or with an identical timestamp is picked up.
- If it cannot reach loaded history within 4 pages (more than 1000 new events), the disconnected older part is dropped and the panel says so. It never shows history with a gap.
- The older-page cursor is kept across refreshes.

**Cost.** One added query per 30-second refresh on an owner-only page. There is no `created_at` index on `activity_events`, so it scans the table, like the existing list query already does. The table is bounded by 30-day retention and the per-account flood limit. No migration was added.

**Collection.** No new tracking, identifiers, event types or data collection. The summary returns timestamps only.

## Before and after

Scope test run against the R4 code and against R5. Probes are in `artifacts/research-methodology/r5/scope-probe-before-r4-code.json` and `scope-probe-after.json`.

| Case | R4 `moderatedBlocks` | R5 `moderatedBlocks` |
|---|---|---|
| A: 0 analysed, 1 protocol (1 moderated), 1 operational | `analysedCatalogsOnly: 1`; reason says the changed catalog's blocks "were not read" | `analysedCatalogsOnly 0, protocolExcludedCatalogsOnly 1, knownSubtotal 1`; moderation-specific reason |
| B: 1 analysed (1), 1 protocol (2), 1 over-limit (1 + 501) | `analysedCatalogsOnly: 3` | `1, 2, 3`; `available:false`; completion unavailable; the ie trigger is `unavailable` |
| No operational omission (R3 case and mixed case) | 1 and 2 | 1 and 2 (complete totals), plus `moderatedByCatalogKind` |

Activity behavior. The R4 panel logic is kept inline in the test for comparison. Probe: `artifacts/research-methodology/r5/activity-probe.json`.

| Case | R4 panel | R5 |
|---|---|---|
| 201 active sessions, first page of 200 | 200 until the older page was loaded | 201 from the server; history completes on loading older |
| Codex's case: 1 active, then its end and 200 new active sessions | **201**, no warning | **200**; 2 requests; the ended session shows "Last seen" |
| 450 new events above a partly loaded history | gap | 3 requests, older cursor kept, complete after loading older |
| 1100 new events | gap | reset after 5 requests, 1000 newest contiguous, the rest via "Load older activity" |
| 1300 recent events loaded, 1 new (self-review case) | n/a | no reset, 3 requests, 1301 events |

## Self-review (R1–R5)

A separate read-only subagent reviewed the cumulative website diff against the checklist. I checked each finding against the source.

| Finding | Verdict | Action |
|---|---|---|
| A refresh could reset history after one new event when more than about 1000 events were inside the 90 s re-read margin (introduced in R5) | Confirmed | The re-read margin now has its own page limit, which ends in a merge and never a reset. Tested in `check_activity_history.mjs` §4b. |
| Rows of someone who opted out, older than the refreshed range, stay on screen until reload | Confirmed; the R4 panel already did this | Not changed: fixing it needs new server data or a full reload. Rows inside the refreshed range are dropped. Listed under remaining risks. |
| The heartbeat on returning to a tab reported "no test" for up to 30 s (R2/R3 lifecycle) | Confirmed by reading | It now waits one task for React to resume the comparison. Covered by a source assertion only; see limits. |
| The count compared server times with the device clock | Confirmed | Fixed: it uses `asOf` plus the time elapsed since the summary arrived. Tested. |
| `reconcileScope` did not say it covers analysed catalogs only | Confirmed | Fixed, and `recruitment.scope` added. Asserted in the scope fixture. |
| Assignments were filtered per block (blocks × assignments, up to 24 catalogs) | Confirmed; the pattern predates this work | Assignments are now grouped once. |
| `lifecycleEvents` had no callers | Confirmed | Removed. `reportRunningTest` stays: it is a thin wrapper used by the activity checks. |
| `v2Report` repeats the SQL cutoff and undated filtering | Harmless | Kept: the offline fixtures use it. |

Found clean on reading: cutoff boundaries, consent, deletion, moderation and test-account exclusions on every path, completion and scoreability reconciliation, interval display fallbacks (display only), the reference scheduler (unchanged apart from re-exporting `COMMUNITY_METHOD`), and ranking groups.

Two public-visible changes came from earlier rounds and are unchanged in R5, both already reviewed by Codex:

- `/api/community-preferences` reports the method `uniform-reference-fixed10-v2`.
- `/api/targets` adds `comparisonGroup` and `groupPlace`.

## Verification

All of it used pinned Node 26.12.0 and synthetic data only.

| Check | Result |
|---|---|
| Focused suites | All pass: community v2 scope, report, coverage, analyses, eligibility, reference; activity history (3 consecutive runs), activity monitoring, main workflows |
| `verify --profile public` | **143/144** (`artifacts/verification/run-8lTcH4`). Only `live-source` fails: the changed files differ from `docs/rebuild-manifest.json`, which is refreshed at release preparation. Not an implementation failure. An earlier run stopped itself because this note was written into the worktree mid-run, and the one before it found `main-workflows` failing on the new hook (fixed, see the inventory). |
| `tsc --noEmit` (site) | 0 errors (`artifacts/research-methodology/r5/tsc.log`) |
| ESLint | Clean on all 23 changed or new site TS/TSX files and the two new or rewritten checks (`eslint.log`) |
| `git diff --check` | Clean |
| Release scanner | Scratch `GIT_INDEX_FILE` holding the 53 patch paths: exactly the four changed target-seed fixtures fail closed (`check_community_eligibility`, `v2_coverage`, `v2_report`, `v2_scope`); nothing else is flagged. Real index: 0 staged. |
| Study isolation | 11 study, simulator, result and protocol files byte-identical to R4 |

**Coverage limits.**

- No browser check. The panel lives on the owner research page, which needs an admin session, and that needs a separate owner exception.
- The panel was instead mounted twice:
  - `check_main_workflows.mjs` renders the real panel with its real hook in that suite's React harness. It reads "1 session", then ages to "0 sessions" on a clock tick.
  - `check_activity_history.mjs` mounts the real hook in React with real request serialization.
- The deferred heartbeat on returning to a tab has a source assertion only. A behavioral test would need a DOM to order React's commit against the event listener.
- The route tests use node:sqlite, not D1. The window-function query is standard SQLite, but it was not run against D1.

## Fixtures for fresh review

All three Codex-approved R4 blobs changed in R5, so **none was pinned**. `scripts/check-release.py` is unchanged: same exact path and SHA-256 matching, same single target-seed exception, and the edited fixtures fail closed. The approved bytes are saved in `artifacts/research-methodology/r5/approved/`, with exact diffs in `artifacts/research-methodology/r5/fixture-diffs-*.diff`.

| Fixture | Approved / pinned SHA-256 | R5 SHA-256 | Change |
|---|---|---|---|
| `scripts/checks/research/check_community_v2_scope.mjs` | `a89a21da…f14586` (approved R4, not pinned) | `3feaba1e4e39c2996e6876893adb3b860bc7bee47425edff84e08cd5e2dffb69` | +103 −21: both R4 cases, scheduler, undated, alias absence, scope labels, session expiry |
| `scripts/checks/research/check_community_eligibility.mjs` | `fba399aa…f1a1da` (approved R4; pin still `15c9529f…`) | `b54d0ee8cd7b65728eb02c27e00f9d8b452f51f81dace395b30c581db417cc6a` | +1 −1: alias renamed (line 159) |
| `scripts/checks/research/check_community_v2_report.mjs` | `bfb8b0d5…a0e318` (approved R4; pin still `40f056cb…`) | `60f283f59e315ac027cf296d069ce8bf0ed79aed27d4db208e85715d7b82f42e` | +9 −9: alias renamed (134, 144, 190, 201) and five comments reworded |
| `scripts/checks/research/check_community_v2_coverage.mjs` | `121b869f…6b8d` (approved and pinned R3) | `453be836e664b5d4b828ca1cdc3b55437ef64ac0b806fb0bf7b70abfeedeb0a9` | +2 −2: alias renamed (145, 154) |

`check_community_v2_analyses.mjs` also changed (+2 −2, alias), but it contains no target rows and is outside the exception. Its new SHA-256 is `c3781b74d3d077106a222c10f6055c1ca5d2d6d0afb130bc95d5b4f9b80dcb8b`. `check_community_reference.mjs` is unchanged (`c273ac50…`, pinned).

## Remaining risks and open decisions

- Activity rows of someone who opted out, older than the refreshed range, stay visible until the panel is reloaded. This is pre-existing. A fix needs either a periodic full reload or server-sent removal data.
- An event stored more than 90 s late, or more than 2 pages deep into loaded history, stays unloaded until reload. The count is not affected.
- The activity summary scans `activity_events` without a `created_at` index. That is acceptable at current volume. An index would need a migration and a backup decision.
- The two older pins (`15c9529f…`, `40f056cb…`) and the coverage pin now name obsolete bytes. They fail closed. They should be replaced only by reviewed R5 hashes.

## Readiness

**Website implementation.** With R5, every website finding from the R3 and R4 reviews is addressed, and the self-review findings are fixed or documented. Remaining before release integration:

- Codex's independent review of R5.
- Fresh approval of the four fixture hashes above, which the owner or Codex then pins.
- The release-manifest refresh (`live-source`).

No commit, push or deploy has happened.

**Scientific publication: hold, unchanged.** Study findings 1–8 are untouched in R5 and need their own revision.
