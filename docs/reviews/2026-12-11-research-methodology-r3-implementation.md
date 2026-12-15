# Research methodology r3: implementation report

**Date:** December 11, 2026. **Author:** Claude (website area owner), for Codex review.
**Assignment:** owner-pasted r3 assignment answering `docs/reviews/2026-12-11-codex-research-methodology-r2-review.md`.
**Worktree and branch:** `work/research-methodology`, branch `work/research-methodology`, base recorded live update256 `c33cdeceef0d3e97793a6a935b81ed4f703b0a05`. **Nothing committed, pushed or deployed.** All of r1, r2 and r3 are uncommitted changes on `c33cdec`.
**Patch (r1+r2+r3 against `c33cdec`):** `artifacts/research-methodology/r3/research-methodology-r3.patch`, sha256 `18961f5c9c7ff22fa70d11ba4f7328269ed7e23fee18061f20ad35290b3e72b7`, 47 paths (sidecar `.sha256` beside it). It contains every changed and new path except this report and its handoff (which name its hash) and the ignored `artifacts/`; applied to a clean copy of `c33cdec` it reproduces all 47 files byte for byte. The R2 patch (`83a9a1a2…ea7d92b6`, 42 paths) is unchanged in `artifacts/research-methodology/r2/`.

**Two decisions, kept separate.**
- *Website implementation readiness.* The code changes private owner reports, the private activity panel, client activity reporting and checks. Public Community results stay disabled (`site/app/api/community-preferences/route.ts` still returns status only with `publicReady:false`). Ready for Codex review; then commit, release and deploy each need owner approval.
- *Scientific publication readiness.* Not ready. All five gates in the study draft (section 10) are open. Nothing in r3 moves a gate; the simulation is planning evidence about an invented model.

## 1. R2 findings: resolution

Every finding was reproduced on synthetic data before fixing (section 3). "Accept" means the finding was verified against source and fixed.

| # | Codex R2 finding | Verdict | Evidence and fix |
|---|---|---|---|
| S1 | High · #7: 550 per arm fails the draft's own rule; survival model inconsistent; nominal vs achieved rates; no true differences | **Accept** | Codex's six numbers reproduced exactly with the unchanged R2 simulator (`artifacts/research-methodology/r3/reproduce-codex.mjs` → `reproduce-codex-r2.json`: 0.895, 0.7125, 0.7975, 0.90, 0.845, 0.6375; completers 384.58/297.75 and 356.94/246.54). Simulator rewritten (section 4). 550 fails under strong shared selection (68.8%, confirmation 65.4%); 850 is not settled (89.2%, 95% CI 88.1–90.2% after 3,200 studies; confirmation 90.1%, 88.6–91.5%); 1,000 reaches 95.0% (94.6%). 850 not adopted; options A/B/C in the draft, section 11 |
| S2 | High · #8: missingness gate impossible; observed answers discarded | **Accept** | Confirmed the whole-block extreme rule cannot pass (worst-case width 0.22–0.52 > 0.20 in every scenario, 0 passes). New policy: observed answers kept, only missing outcomes bounded with registered weights (0.2 per R answer, 1/12 per V presentation); worst case reported, not a gate; tipping-point gate with owner-chosen θ*; joint gate simulated separately (draft 8.1, Table E) |
| S3 | High · #8: calibration evidence vs rule selection | **Accept** | H2 now descriptive; development, freezing and held-out confirmation separated with reference uncertainty; populations and estimands stated; Hoeffding (registered) and max-t (exploratory) separated in text and Table F; H1 keeps the full V sample, so power is unchanged (draft section 7) |
| S4 | Medium · #6: measurement and repeat sampler | **Accept** | Verified `site/app/community-preferences/page.tsx:64–65,115–117` (`runStart` returns without a measurement). Measurement now required (individual or database), no-measurement listeners counted not randomized; repeated-fit block with a 150-completer minimum; repeats 4 of 24 without replacement per listener, tested for coverage of pairs, tracks and sides (check) |
| P1 | Medium · #1–2: withdrawn-only catalogs consumed the limit | **Accept** | Reproduced: R2 returned `analysis-limit` for 1 kept + 24 withdrawn-only catalogs. Discovery now requires an eligible block (current consent, notice, test-account exclusion) by the cutoff (`site/lib/community-pilot.ts:138–140`). R3: `ok`, 1 catalog |
| P2 | Medium · #1–2: other-method catalog counted before first use | **Accept** | Reproduced (R2: early 1, late 2). Now `firstUsedByCutoff` and `firstUseUnknown` counted separately (`community-pilot.ts:150`) |
| P3 | Medium · #1–2: zeros for unexamined catalogs | **Accept** | Reproduced: 501 conflicting blocks in an omitted catalog showed 0 conflicts. Recording, undated and moderated totals become `{available:false, analysedCatalogsOnly, reason}` when any catalog was not examined |
| P4 | Medium · #1–2: recording exclusions described as operational omissions | **Accept (documentation)** | The R2 implementation report's finding 1 was wrong: recording changes are block-level protocol exclusions; operational omissions are catalogs not examined. Corrected in `exclusions.kinds` text and here; the R2 report keeps its original wording as a historical record |
| P5 | Medium · #1–2: undated answer reported as resumable; no-cutoff path scored it | **Accept** | Reproduced (R2: resumable `{2:1,3:1}`, owner path complete 2). One policy on every path: a block with an answered row and no `answered_at` is withheld and counted (`undatedBlocksWithheld`, `recordingChecks.undatedAnswerBlocks`), with or without a cutoff. Resumable now only blocks with no answer recorded since the cutoff; `openAtCutoffFirstPosition` reported separately; `cutoffPolicy` text states the difference. R3: resumable `{3:1}`, undated withheld 1 on every path |
| P6 | Medium · #3: finished skips counted as incomplete on the primary path | **Accept** | Reproduced (R2 primary: complete 1, incomplete 3 vs completion incomplete 2). Shared `blockStatus`/`blockCounts` in `site/lib/community-estimator.ts:55–75` used by the per-catalog result, completion and recruitment. `incompleteBlocks` now means unfinished; `excludedFromScoringBlocks` is the legacy "not scored" count; `completeBlocks` kept as the registered name for scoreable. One fixture reads `{assigned 3, finished 2, scoreable 1, withSkip 1, incomplete 1}` on all four paths (`check_community_v2_coverage.mjs`, probe 4) |
| A1 | Medium · #4: blocking sheets, hidden tab, background load | **Accept** | `listenComparisonScreen` (`site/lib/activity-contract.ts:65`) derives the screen from the actual Listen state (setup, after-pair, data choices and sound-check sheets block); `useDocumentVisible` (`site/components/use-running-test.ts:13`) makes hiding a pause, not an end; a start is sent only on the first visible running state, so a background load sends nothing |
| A2 | Medium · #4: `shootout_tab` on Listen and Privacy | **Accept** | Reproduced from the R2 handler: tab stored on `/privacy` and `/listen`. Client effect runs only on `TAB_ROUTE` (`site/components/use-blind-open-session.tsx:266`); `activityEvent` drops it elsewhere; server `storedTab` (`activity-contract.ts:159`, `site/app/api/activity/route.ts:23`) refuses a tab off `/shootout` and a `shootout_tab` without a tab (400) |
| A3 | Medium · #4: mounted test supplied a boolean | **Accept** | Mounted-hook test now drives `useRunningTestReport` with a document-visibility stub and the real screen-state derivation (hidden → visible, sheets, mode change while paused, leaving while paused). Still not a browser test (section 6) |
| A4 | Medium · #4: panel claim | **Accept** | Panel now says it counts sessions whose latest event in the window reported a ready Blind or Open comparison, and that a comparison hidden or paused within the window can still be counted |
| I1 | Medium · #5: empty interval makes others overlap | **Accept** | Reproduced Codex's six-curve, 500-block case: R2 labelled F (lower 0.738) `overlapping-uncertainty` via A's [0,1] fallback. Empty intersections now have `lower/upper: null` and separate `displayLower/displayUpper`; overlap only between comparable rows; F becomes `comparison-indeterminate` in both estimators (`community-estimator.ts:21–45`, `community-v2-analyses.ts`). Permanent regression in `check_community_estimator_intervals.mjs` |
| F1 | Fixture decision | **Accept** | The approved `check_community_v2_report.mjs` (`cdb58e12…2537`) had to change (intended behaviour changes, section 7), so it is **not pinned**; new hash for review below. The original is kept as `artifacts/research-methodology/r2/check_community_v2_report.approved.mjs` |

No finding was disagreed with.

## 2. Cumulative R1 status

| R1 finding | After R2 (Codex) | After R3 |
|---|---|---|
| 1. Partial pooled decisions | Resolved for decisions | Unchanged; 50+501 fail-closed kept (`check_community_v2_report.mjs`) |
| 2. Retrospective cutoff | Core fixed, residual issues | Residuals P1–P5 fixed; withdrawal effective at every cutoff (fixture: report after withdrawal has 0 catalogs) |
| 3. Finished vs scoreable | Recruitment fixed, summaries disagree | P6 fixed; one vocabulary on every path |
| 4. Activity lifecycle | Partial | A1–A4 fixed; browser coverage still limited (section 6) |
| 5. Reversed intervals | Endpoints fixed, overlap wrong in one case | I1 fixed |
| 6. H4 and arm V | Core design fixed | Measurement, repeated fits and repeat sampler fixed (S4) |
| 7. Power and allocation | Open, high | Simulator rebuilt, options and owner decisions; no size chosen (S1) |
| 8. Calibration and selection | Partial, high | S2, S3; gates remain open by design |

## 3. Before and after reproductions

All synthetic, in-memory SQLite, no production data. The R2 reference tree is base + R2 patch.

- **Coverage probe** (`scripts/checks/research/check_community_v2_coverage.mjs`, run against the R2 tree with `ROOT=… PROBE=1`): `artifacts/research-methodology/r3/r2-probe.json` vs `r3-probe.json`.

| Probe | R2 | R3 |
|---|---|---|
| 1 kept + 24 withdrawn-only catalogs | `analysis-limit`, no catalogs | `ok`, 1 catalog |
| 501 conflicting blocks in an omitted catalog | recording conflicts 0 | totals `available:false`, scoped to analysed catalogs, with reason |
| Other-method catalog, no assignment yet | counted before first use (early 1, late 2) | `firstUseUnknown` 1; `firstUsedByCutoff` 0 early, 1 late |
| One fixture on four paths | owner: complete 2, incomplete 2; primary: incomplete 3; completion: incomplete 2, resumable `{2:1,3:1}`; recruitment 0.5/0.25/0.5 | every path: assigned 3, finished 2, scoreable 1, with skip 1, incomplete 1; undated withheld 1; resumable `{3:1}`; recruitment 0.667/0.333/0.333 |

- **Six curves, 500 blocks** (Codex's I1 case): R2 F `overlapping-uncertainty`; R3 A has null bounds and `emptyIntersection`, F `comparison-indeterminate`, B–E overlapping, in both estimators.
- **Activity**: R2 handler stored a rankings tab on `/privacy` and `/listen`; R3 returns 400 for both and for a tab-less `shootout_tab`.
- **Power**: Codex's six numbers reproduced exactly (S1).

## 4. Simulation (revision 3)

- **Script** `scripts/research/simulate_validation_power.mjs`, sha256 `8a9917d6586b6de1be1900e6c722dac0b0dd07727b48bd208d6170f3e6c3d7d8` (recorded before the run in `artifacts/research-methodology/r3/simulator-at-run.sha256`, unchanged since). **Results** `docs/research/COMMUNITY_VALIDATION_POWER_SIMULATION_2026-12-11.json`, sha256 `8ec494613b4706295d6d38a856a4edba36144b55ccf6602a84a575f84fbb728d`, 76 cells plus 40 confirmation cells, run on 6 worker processes.
- **Command:** `node scripts/research/simulate_validation_power.mjs --workers 6 --out docs/research/COMMUNITY_VALIDATION_POWER_SIMULATION_2026-12-11.json` (Node 26.12.0). Master seed 20261211, confirmation seed 4041. Seeds: `rng(seedFor(seed, purpose or scenario, enrolment, batch))`, FNV-1a over the parts with a SplitMix32 finaliser.
- **Replication:** batches of 400 until the 95% Wilson interval of the criterion excludes the target (power 0.90, false equivalence 0.05) or 3,200; verdicts on unrounded counts; 1,600-study confirmation on the independent seed for primary cells at ≥550 per arm and all boundary cells.
- **Model:** one survival model (stop hazard × position weight × selection multiplier, then skip), calibrated so intended marginal scoreable rates after selection hold; achieved rates within 0.4 points of intended in every cell. 4 primary and 10 sensitivity scenarios; true differences ±0.03, ±0.05; boundaries ±0.10, ±0.12, ±0.15 (δ 0.10) and ±0.075 (δ 0.075).
- **Supplementary** `scripts/research/simulate_pilot_options.mjs` → `docs/research/COMMUNITY_VALIDATION_PILOT_OPTIONS_2026-12-11.json` (sha256 `7430d71ade78fa9221dcaa830fc53f559aab3f76ce779f24362c2f819d2bb94d`; seed 20261211, 400 studies per cell, 150/200/300 per arm) for option B.
- **Tables:** generated by `scripts/research/simulation_tables.mjs` into the study draft between markers; `check_validation_power_simulation.mjs` fails if they differ from the JSON.

Key results (the full tables, with Monte Carlo intervals, are in the draft, section 5):

| | Per arm | H1 at δ 0.10 (95% CI) | Confirmation | Joint H1 + tipping ≥ 0.05 |
|---|---:|---|---|---|
| Reference | 550 | 98.0% (96.1–99.0) | 97.5% | 97.0% |
| Moderate shared selection | 550 | 93.3% (90.4–95.3) | 93.6% | 91.3% |
| Strong shared selection | 550 | 68.8% (64.0–73.1) | 65.4% | 66.5% |
| Strong shared selection | 850 | 89.2% (88.1–90.2), not settled | 90.1% | 88.8% |
| Strong shared selection | 1000 | 95.0% (92.4–96.7) | 94.6% | 94.8% |
| Differential selection | 550–1000 | 8.5–25.3% (true complete-case difference 0.065) | 10.6–24.5% | 6.0–18.5% at θ 0.10 |
| True ±0.03 | 700 | 94.3–94.5% | – | – |
| True ±0.05 | 850 | 80.8–83.0% | – | – |
| At the margin ±0.10 | 550–850 | false equivalence ≤ 1.8% | ≤ 1.6% | – |

Completion intended → achieved: every cell within 0.4 points (Table A in the draft). Worst-case bounds: 0 passes anywhere. Exploratory max-t coverage of the enrolled truth under strong shared selection: 31.0% (550), 10.6% (850); of the pilot-population truth under enrolment selection: 0%. Registered Hoeffding: 100% everywhere except the pilot population under enrolment selection at 850 (98.0%).

## 5. Exact changes in r3 (file references)

- `site/lib/community-estimator.ts`: `BoundedInterval` with null bounds for empty intersections and separate display fallbacks; `comparison-indeterminate`; shared `BLOCK_ROUNDS`, `isScoreable`, `blockStatus` (unknown stored results and more than ten rows are malformed), `blockCounts`; `communityEstimate` reports the shared counts and `blockTerms`.
- `site/lib/community-v2-analyses.ts`: shared helpers; `undatedBlocks`, `atCutoff` withholding undated blocks and marking later answers; completion's `openAtCutoffFirstPosition`, `unfinishedAtCutoffAnsweredSince`, `resumableAtFirstOpenPosition`; `cutoffPolicy`; overlap state order.
- `site/lib/community-pilot.ts`: eligibility-based catalog discovery at the cutoff; undated blocks withheld and counted; other-method counts split; unavailable totals under operational omissions.
- `site/app/community-preferences/page.tsx`: the example band uses `displayLower/displayUpper` (only change on that page).
- `site/lib/activity-contract.ts`, `site/app/api/activity/route.ts`, `site/components/use-running-test.ts`, `site/components/listen/blind-open-listen.tsx` (hook call and sound-check condition), `site/components/use-blind-open-session.tsx` (tab effect on `/shootout` only), `site/components/activity-monitoring-panel.tsx` (wording).
- Checks: `check_community_v2_report.mjs` (changed fixture), new `check_community_v2_coverage.mjs`, `check_community_v2_analyses.mjs`, `check_community_estimator_intervals.mjs`, `check_activity_monitoring.mjs`, rewritten `check_validation_power_simulation.mjs`; registry scopes and timeouts; allowlist for the new scripts.
- Research: `scripts/research/simulate_validation_power.mjs` (rewritten), new `simulation_tables.mjs`, new `simulate_pilot_options.mjs`; the JSON results; study draft revision 3.
- Documentation: `docs/reviews/2026-12-11-research-methodology-r2-codex-review-handoff.md` reworded in one sentence so the release scanner no longer reads a quoted SQL phrase as seed data (wording only).

No change to Tuning, Guided tuning, Android, infrastructure, the gate cache key, historical registrations, the live sampling method or public Community results.

## 6. Verification

Pinned Node 26.12.0, npm 12.2.1.

| Check | Result |
|---|---|
| `node scripts/verify.mjs --profile public` | **141/142 passed**, 12 outside coverage (`artifacts/verification/run-uH7tTD`, log `artifacts/research-methodology/r3/verify-public.log`). The one failure is `live-source`: the rebuild manifest still lists the base hashes for the changed files; refreshing it is left for release preparation, as in R2. `git diff` hash identical before and after the run |
| Focused suites in that run | `community-v2-report`, `community-v2-coverage` (new), `community-v2-analyses`, `community-estimator-intervals`, `community-estimator-calibration`, `community-eligibility`, `community-reference`, `activity-monitoring`, `validation-power-simulation` (rewritten, 11 s), `release-fixtures`, `main-workflows`, ranking suites: all passed |
| `tsc --noEmit -p site/tsconfig.json` | 0 errors |
| ESLint (`scripts/eslint.config.mjs`) on the 35 changed script and source files | 0 errors, 0 warnings (one `react/no-unescaped-entities` error and five unused names found and fixed during r3) |
| `git diff --check` | clean |
| `scripts/check-release.py` on a scratch index of all 47 changed paths | fails only on the two fixtures in section 7 (expected; not pinned). The real index was not touched |
| Regression first | Each R2 finding reproduced on the R2 tree before the fix (section 3); the new malformed-result assertion fails on the previous `blockStatus` |
| Simulation reproduction | `check_validation_power_simulation.mjs` reruns a saved primary cell from its recorded seed (all 400 studies identical) and requires the draft tables to equal the generated ones |
| Browser (dev server 5197, signed out, local throwaway database, no admin, no test account needed) | Listen shows its access error locally (no session can start, as before). With the local monitoring flag set only for the check and removed afterwards: on `/listen` a `shootout_tab` event sends nothing (only `page_view`); on `/shootout?tab=rankings` it sends `shootout_tab` with `rankings`. The server answered 401 (no session) before its tab rule, so the server rule is covered by the handler test only. `/api/community-preferences` returns `method`, `publicReady:false`, `status`, `message` |
| Mounted hook vs browser | The activity lifecycle (sheets, hidden tab, background load, mode change, leaving while paused) is tested by contract tests and a mounted React hook with a visibility stub, **not** in a browser session |

## 7. Fixtures needing approval

The release scanner (`scripts/check-release.py`, run on a scratch index of all 47 changed paths; the real index untouched) flags exactly two files. **Neither is pinned; no pin, exception or scanner rule was changed.** Both create disposable in-memory SQLite databases from local migrations, with synthetic identifiers, flat curves, songs and responses, and touch no production service.

| File | Status | sha256 |
|---|---|---|
| `scripts/checks/research/check_community_v2_report.mjs` | Approved bytes `cdb58e12…2537` **changed** (assertions updated for the intended behaviour changes P5, P6 and withdrawal at a cutoff); needs fresh review | `40f056cbd5fa7476c0fff1c07007b372b7ab4c9c0501c818c69788d11f481e95` |
| `scripts/checks/research/check_community_v2_coverage.mjs` | New (Codex's probes as permanent regressions) | `121b869fef059ff59d47ce1430092c680122e102d65c3ad6abb4af4c2b75fb8d` |
| `scripts/checks/research/check_community_eligibility.mjs` | Pinned, unchanged | `15c9529f…24ced3` |
| `scripts/checks/research/check_community_reference.mjs` | Pinned, unchanged | `c273ac50…6e9` |

The changed assertions in `check_community_v2_report.mjs` (diff against the approved copy in `artifacts/research-methodology/r2/check_community_v2_report.approved.mjs`): early cutoff `[openAtCutoffFirstPosition, resumable, answeredSince] = [{9:1}, {}, 1]`; `undatedBlocksWithheld 1`; completion `[0,0,{}]`; `communityPilot(december).completeBlocks 0`; earlier report `[assigned 0, undatedBlocksWithheld 1]`; after withdrawal 0 catalogs; paused `[{3:1,4:1}, {3:1}, 1]`; PASS text.

## 8. Self-review of R1–R3

| Area | Finding | Action |
|---|---|---|
| Denominators | A stored result the answer route never writes (`community-reference.ts:128` accepts only a/b/tie/skip) would have read as a finished skip | Fixed in r3: malformed; regression in `check_community_v2_analyses.mjs` |
| Ranking claims | An empty interval could still order other curves | Fixed (I1); a curve with an empty interval is never placed (draft 8.2) |
| Statistical assumptions | H1 failure under differential selection is not evidence of estimator bias | Stated in the draft (finding 6, risk 3) |
| Selection | Shared selection and selection into the study are invisible to H1, the tipping point and the available-case diagnostic | Stated; claims limited to completers as recruited; no gate relies on detecting them |
| Pseudoreplication | Arm V has 24 presentations per listener | All analyses and simulated tests are listener-level; repeats never scored |
| Contamination | Pilot participants in the study | Flagged, sensitivity analysis; study data never enter pilot catalogs |
| Leakage | Calibration rules chosen and confirmed on the same data | Development/confirmation split with frozen hash (draft 7) |
| Simulation inflation | Adaptive replication stops on the Wilson interval (optional stopping) | Every deciding cell rerun at a fixed 1,600 studies on an independent seed; both reported |
| Self-confirming tests | The reproduction check reruns the same code | It only shows determinism; independent anchors are closed-form survival, hand-computed bounds, `communityEstimate`, the Hoeffding radius and the Wilson interval |
| Doc/code/result mismatch | Hand-copied tables could drift | Tables generated from the JSON and checked byte for byte; table generator bug (δ column read from the wrong key) found and fixed before the check was written |
| Consent edge cases | Withdrawal, deletion, moderation, test accounts at a historical cutoff | Discovery uses current consent; fixture checks withdrawal at every cutoff |
| Activity false positives | A comparison paused or hidden within the window still counts | Accepted limitation, stated in the panel |
| Activity false negatives | A visible comparison whose page cannot send heartbeats (blocked network) | Not counted; stated as "currently reporting" |
| Complexity | Three new research scripts | Each has one job; option script not covered by a check (it is reproducible from its seed); recorded as a coverage limit |

## 9. Coverage limits

- No real listening, no production data, no participants, no admin session. The activity panel (admin) was not viewed in a browser.
- The Listen comparison cannot start a session on the local dev server, so the activity lifecycle is covered by contract tests and the mounted hook with stubs, not by a browser session.
- Simulation results describe an invented model; they are not evidence about real listeners.
- `simulate_pilot_options.mjs` has no check of its own.
- Safari, phones and native select popups not checked (no select changed).
