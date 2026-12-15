# Research methodology: implementation report for Codex review

Date: December 11, 2026. Author: Claude (website owner). Handoff: [2026-12-11-research-methodology-claude-handoff.md](2026-12-11-research-methodology-claude-handoff.md).

- Repository `yinyangeqlab/yinyang-eq-lab`, worktree `work/research-methodology`, branch `work/research-methodology`.
- Base: recorded live update256 `c33cdeceef0d3e97793a6a935b81ed4f703b0a05`. The tree is dirty: 21 files modified and 8 new, **nothing committed**. The full patch is in the ignored `artifacts/research-methodology/research-methodology.patch` (sha256 `3f859ddb…a9a5f3`).
- Only synthetic local fixtures were used. No production data was read and nothing was collected, recruited, published or deployed. Community public numerical results stay disabled (`publicReady: false`).
- Not touched: Tuning, Guided tuning, Android, and the earlier website polish task.

## What changed, by phase

### 1. Community evidence eligibility and method identity

- `site/lib/community-method.ts`: the single constant `COMMUNITY_METHOD = "uniform-reference-fixed10-v2"`. `community-reference.ts` re-exports it. The public route `api/community-preferences` now reports it (the route previously hard-coded v1) and keeps the same safe shape: `method`, `publicReady: false`, `status`, `message`.
- `site/lib/community-eligibility.ts`: checks each block's frozen recording against the catalog's `music_json` and the current listening pool. Problems, in priority order:
  1. `recording-unverifiable`: no version stored. This covers historical blocks.
  2. `recording-conflict`: the frozen entry is missing, duplicated or different.
  3. `recording-unavailable`: the song is not in the pool.
  4. `recording-changed`: the pool sha256 differs, is missing or is duplicated.
- `community-pilot.ts`: `eligibleCommunityBlocks()` keeps every existing target, permission, moderation, withdrawal and test-account check, then withholds blocks whose recording fails. Withheld blocks are counted for owner review (`recordingChecks.withheld` / `ownerReview`) and are never silently dropped or deleted. Every status now returns `method`.

### 2. Blind Target ranks that reflect observed comparisons

- `preference-ranking.ts`: union-find over exactly the observations the fit uses, giving `components`, `connected` and `placeRule`. Each row gets `component`, `componentSize`, `componentPlace`, `componentPairs`, `componentPossiblePairs` and `componentGroups`. Places are competition places by `Math.round(rating)` within a component; equal places share. The global fit and sort are unchanged.
- `api/targets` adds `comparisonGroup` and `groupPlace` (null when unranked). Existing consumers keep their order.
- `shootout-view.tsx` and `rankings.css`, rankings list only:
  - Rows render per group, with "Group N" and a line giving targets, pairs compared out of possible pairs, and participant groups.
  - When there is more than one group, a note says scores from different groups can't be compared.
  - A shared place shows "=" with an aria-label.
  - Search filters rows without renumbering places or groups.
  - Places are suppressed with a note when the payload predates these fields (`site/lib/ranking-groups.ts` returns null).
- `RESEARCH_PROTOCOL.md`: a display note marked "not yet released".

### 3. The registered private v2 analyses

- `site/lib/community-v2-analyses.ts`:
  - Primary: complete blocks only; ties count as half; Hoeffding union-bound radius `(K/2)·sqrt(ln(2K/α)/(2n))`.
  - A matched: `(K_m/2)·s/m`.
  - B mixed: the Other share per account, averaged over accounts, with upper bound `mean + sqrt(ln 20/(2n))`; months pooled.
  - C rig: the same on the rig axis, excluding unknown listener rigs.
  - Completion and attrition: the stop rate is reported as unavailable; `resumableAtFirstOpenPosition`.
  - Recruitment splits: four in-app changes live at `2026-12-09T12:04:02Z` from update250; no outside posts recorded.
  - Trigger: at least 50 complete blocks and an upper bound strictly below 0.30.
  - The report filters on `COMMUNITY_METHOD` and counts excluded other-method catalogs.
- `communityV2Report(db, cutoff)` in `community-pilot.ts` reads at most 24 v2 catalogs. It is reachable only through the owner route `api/owner-research/community-pilot?v2Cutoff=ISO`; the cutoff is clamped to now, and an invalid date returns 400.
- Calibration (`check_community_estimator_calibration.mjs`): held-out seeds 2001 and 3001, which are disjoint from the earlier seeds, for matched and mixed. Coverage 100/100 and RMSE about 0.03.

### 4. Activity panel route and event contract

- `site/lib/activity-contract.ts` is the single source shared by the client (`privacy-events.tsx`) and the server (`api/activity`).
  - Monitored routes: `/`, `/home`, `/listen`, `/shootout`, `/preference-tuning`, `/personal-tuning`, `/music-library`, `/my-data`, `/privacy`, `/curve-credits`.
  - Excluded with stated reasons: `/ear-tuning` (the handoff's disagreement, resolved as excluded), `/preference-tuning/guided`, `/community-preferences`, `/you`, `/sync`, `/account-sync`.
- Active state comes only from a running Blind or Open session. `use-blind-open-session.tsx` reports it when it has been restored, is on the shootout tab, has a pair, and is neither expired nor finished. It sends `test_started` / `test_ended` on change and clears on unmount. The server accepts `testActive` only on `/listen`, and `mode` only with an active test. The old read of `target-lab-page-state` is gone.
- The panel says "active Blind or Open test" and adds a "Limited coverage." paragraph listing the routes and the first-listen note.

### 5. Prospective validation study (draft)

[docs/research/COMMUNITY_VALIDATION_STUDY_DRAFT_2026-12-11.md](../research/COMMUNITY_VALIDATION_STUDY_DRAFT_2026-12-11.md):

- Hypotheses H1–H4; δ = 0.10 is a placeholder for the owner to set.
- Arms R and V, randomized 1:1, with K = 4 curves including a near-duplicate pair, 2 tracks, repeated fits, and a facilitated first-listen sub-study.
- Sample size: arm V needs 260 completers for ±0.10 and arm R 260 for ±0.20, so enrolment is about 435 and 350.
- Sensitivity analyses: worst-case bounds, IPW, re-entry and time effects.
- Publication tiers and ordering rules, a mock public JSON, and gates G1–G5, all "Not met".
- It is a proposal only. Nothing is collected or recruited.

## Regression tests for each identified issue

| Issue | Test |
|---|---|
| Changed or unverifiable recordings counted as evidence | `check_community_eligibility.mjs` uses the real scheduler with deterministic draws on SQLite. Eligible blocks **2 → 1** when song 0's hash changes, and **stay 2** when an unrelated song 2 changes. It also covers unavailable songs, zero evidence, historical null-version blocks (unverifiable) and conflicts, changed targets, moderation, withdrawal, erasure, the scheduler refusing a changed recording, and the v2 report through SQLite. Mutation: the test fails when the analyzer check is removed. |
| Method identity drift (v1 in the public route) | `check_community_reference.mjs`: the method constant, the exact key set, `no-store` and a separate notice ID. |
| Global ranks across disconnected comparisons | `check_preference_ranking.mjs` (components), `check_ranking_api.mjs` (API groups, filters, moderation and deletion splitting a group, gate cache source), `check_ranking_view.mjs` (groups, shared places, search without renumbering, suppression for old payloads). |
| v2 analyses | `check_community_v2_analyses.mjs`, with hand-calculated fixtures: A 0.75/0.375/0.375; B 9/9 and 0/1 give 50% (not pooled trials); months pooled 7/19; zero-m blocks; unknown rig vs unlabelled curve; v1 excluded; empty groups; skips and resumption; the cutoff; zero denominators; recruitment splits; the trigger at 49 vs 50 blocks and the strict 0.30 bound. Mutation: the test fails if B pools trials. |
| Calibration on reused seeds | `check_community_estimator_calibration.mjs`, held-out seeds. |
| Activity "active" from page state and route drift | `check_activity_monitoring.mjs`: the contract block, the fixture moved to `/listen`, server rejection off-route. |

## Verification

- Full run `scripts/verify.mjs --profile public` (pinned Node v26.12.0, npm 12.2.1; run `run-6NbsvP`): **136/138 passed**, 12 outside coverage. The two failures are expected review gates, not regressions:
  - `live-source`: the new files and the draft are not in `docs/rebuild-manifest.json`. That refresh is left for release preparation.
  - `release-fixtures`: `scripts/check-release.py` pins reviewed fixture hashes. I did **not** self-pin them. A reviewer should pin these after reading the files:
    - `scripts/checks/research/check_community_reference.mjs` changed from the pinned `50f5823a…` to `c273ac50fa9d636a0ef67d18bc41d89961e19814ac24ee4ec06a1d04d0de16e9`.
    - New `scripts/checks/research/check_community_eligibility.mjs` is `15c9529f6f359ff62e2ef8ecb89089052b0af2648e1d0be472ff22a219e4ced3`.
- Site `tsc`: 0 errors. ESLint (`scripts/eslint.config.mjs`) is clean on every changed site file.
- After the full run, two CSS declarations were added (the group heading and meta inset, `rankings.css`). All ten focused suites were rerun and pass: community-eligibility, community-v2-analyses, community-reference, community-estimator-calibration, preference-ranking, ranking-api, ranking-view, activity-monitoring and the rest of the touched set. The full run was not repeated after that CSS change.

## Browser check (local synthetic preview)

Vinext dev server on 127.0.0.1:5197 (launch entry `research-methodology-dev`), with a disposable local D1 initialized by `init-local.mjs`. Synthetic targets came from the ignored `artifacts/research-methodology/seed-two-groups.sql`: Warm beats Bright 3–1, and V beats Flat 2–1. Signed out, no admin session, no gate.

Screenshots are in the ignored `artifacts/research-methodology/screenshots/`:

- `desktop-1440-two-groups.jpg` and `phone-375-two-groups.jpg`: the note "These results form 2 separate groups…", then Group 1 and Group 2, each with places 01 and 02.
- `desktop-1440-two-groups-light.jpg`: the light theme.
- `desktop-1440-joined.jpg`: after `seed-bridge.sql` (Bright beats V), one group of 4 targets with places 01–04, "3 of 6 target pairs compared", and no note.
- `phone-375-two-groups-before-padding.jpg`: the defect found and fixed during the check (the heading sat flush to the list edge).

Also checked:

- No horizontal overflow at 375 px (scrollWidth 375).
- Searching "Flat" keeps "Group 2" and place 02.
- The light theme is readable.
- Closed native selects in the panel ("Test version", "Research music source"; not changed by this work): `color-scheme: dark`, with dark option backgrounds and light text.

Not checked:

- Expanded popup pixels.
- A shared "=" place (covered by the view check, not rendered with fixtures).
- The old-payload suppression note in a browser (covered by the check).
- Keyboard Tab order through the groups (no new interactive elements were added).
- The owner research page and admin UI, which need an owner exception.
- Safari, a real phone, a signed-in session, and the gated packaged build.

## Outstanding methodology risks and cross-task flags

1. **Gate edge cache serves old-shape payloads.** `/api/research` is cached as `v4-all-fitters/{ranking_revision}` in `infra/pulumi/private-gate.mjs`. Until the revision bumps, visitors receive payloads without the component fields. The view then hides places and shows a note rather than misleading global ranks. Bumping the key is an infra change and needs owner approval; it is not made here.
2. **Other consumers still read global order as a leaderboard.** `site/app/preference-tuning/editor.tsx:907` takes `ranking.rows[0]` as the leader (Tuning area, Claude's Guided-tuning claim; not edited). Android Phone EQ shows website ranks (Codex). Both should use `connected` and the components.
3. **Live Blind graph connectivity is unknown.** I read no production data. If the live graph is disconnected, the public view will change from one list to several groups on deployment.
4. **Pool tracks without sha256.** Blocks on such tracks are now withheld as unverifiable. The scheduler still schedules them (unchanged), so new evidence could be collected and then withheld. Either the scheduler should refuse unhashed tracks, or the pool should be hashed.
5. **Historical blocks have no stored recording version.** They are all withheld for owner review. Whether any can be re-admitted (for example by a dated pool snapshot) is an owner and method decision; no data was changed.
6. **Attrition is incomplete.** The stop rate is reported as unavailable because there is no reliable stop event. Moderation and withdrawal exclusions are not counted in the attrition report.
7. **Recruitment effects can't be separated.** All four in-app changes went live together at `2026-12-09T12:04:02Z`, and no outside posts are recorded (`OUTSIDE_RECRUITMENT_POSTS = []`). The splits are before and after that point only.
8. **v2 B pools listener rigs within a type.** That follows the registered text but could mask rig-specific mismatch. C covers the rig axis only for known rigs.
9. **The trigger threshold is fragile at small n.** With 50 blocks the B bound radius is about 0.17, so the trigger needs an observed mean below about 0.13. The study draft's δ and arm sizes are placeholders until the owner sets them.
10. **Activity coverage is partial by design.** Personal tests don't report active state, and the excluded routes report nothing. The panel now says so.
11. **The owner page does not render the v2 report.** It is available as a route only, and the admin UI was not browser-checked.
12. **Release gates.** Before release, the fixture hashes must be pinned by a reviewer and the manifest refreshed.

## Questions for Codex

- Is withholding historical null-version blocks (rather than admitting them with a flag) the right reading of the registered protocol?
- Are B (account-averaged) and the 0.30 strict trigger implemented as registered? Is the union-bound radius for A correct with K_m in place of K?
- Is competition-place rounding by `Math.round(rating)` an acceptable tie rule, or should ties use overlapping intervals?
- Does the study draft's power calculation hold for the near-duplicate pair?

## Local files outside the patch

- `workspace/docs/COORDINATION.md`: this task's claim row.
- The parent `.claude/launch.json`: entry `research-methodology-dev` on port 5197 (5193 was in use).
- The local D1 and seeds are under the worktree's ignored `.wrangler/` and `artifacts/`.

Commit, push, review handoff and any deployment each need separate owner approval.
