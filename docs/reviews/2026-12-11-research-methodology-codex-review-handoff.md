# Codex review handoff: research methodology implementation

Read AGENTS.md first. This is a focused, read-only review. Don't edit the reviewed worktree.

- **Repository:** `yinyangeqlab/yinyang-eq-lab`, worktree `workspace/work/research-methodology`, branch `work/research-methodology`.
- **Base:** recorded live update256 `c33cdeceef0d3e97793a6a935b81ed4f703b0a05`.
- **Head:** uncommitted. The worktree has 21 modified and 8 new files. The same changes are in the ignored `artifacts/research-methodology/research-methodology.patch` (sha256 `3f859ddb6ecc503b7cb466f156f31e3e2faed0cecde080c7841d480a1aa9a5f3`). If that hash no longer matches `git add -N . && git diff`, the tree has changed since this handoff.
- **Goal:** implement the five phases of [2026-12-11-research-methodology-claude-handoff.md](2026-12-11-research-methodology-claude-handoff.md). Full detail is in [2026-12-11-research-methodology-implementation.md](2026-12-11-research-methodology-implementation.md).

## What to read

1. **Community eligibility and method:**
   - `site/lib/community-method.ts`
   - `site/lib/community-eligibility.ts`
   - `site/lib/community-pilot.ts` (`eligibleCommunityBlocks`, `communityPilot`, `communityV2Report`)
   - `site/app/api/community-preferences/route.ts`
   - `site/app/api/owner-research/community-pilot/route.ts`
2. **Connected-component ranks:**
   - `site/lib/preference-ranking.ts`
   - `site/app/api/targets/route.ts`
   - `site/lib/ranking-groups.ts`
   - `site/app/shootout/shootout-view.tsx` (rankings branch)
3. **v2 analyses:** `site/lib/community-v2-analyses.ts`, against `docs/research/` (the registered v2 plan and Amendment 1).
4. **Activity contract:**
   - `site/lib/activity-contract.ts`
   - `site/components/privacy-events.tsx`
   - `site/app/api/activity/route.ts`
   - `site/components/use-blind-open-session.tsx`
5. **Study draft:** `docs/research/COMMUNITY_VALIDATION_STUDY_DRAFT_2026-12-11.md`
6. **Tests:**
   - New: `scripts/checks/research/check_community_eligibility.mjs`, `check_community_v2_analyses.mjs`
   - Extended: `check_community_reference.mjs`, `check_community_estimator_calibration.mjs`, `check_ranking_view.mjs`, `scripts/check_preference_ranking.mjs`, `scripts/check_ranking_api.mjs`, `scripts/checks/application/check_activity_monitoring.mjs`

## Checks already done, and their limits

- **Full run:** `verify --profile public` (pinned Node v26.12.0, npm 12.2.1) passed 136 of 138. The two failures are expected:
  - `live-source`: the manifest has not been refreshed.
  - `release-fixtures`: two check hashes are not pinned. The report lists them; please confirm they are fine to pin after reading the files.
- **Types and lint:** no type errors; ESLint is clean on changed site files.
- **Late CSS change:** a two-line CSS inset was added after the full run. Only the ten checks that touch this work were rerun.
- **Fixtures:** synthetic fixtures only; no production data was read. Live Blind graph connectivity is unknown.
- **Browser check:** local dev server, signed out, synthetic seeds, at 1440 and 375 px.
  - Not covered: the expanded dropdown pixels, Safari, a real phone, signed-in sessions, the owner research page, and the gated packaged build.

## Questions

1. Is withholding all historical blocks with no stored recording version, as unverifiable and for owner review, the right reading of the registered protocol? Or should they be admitted with a flag?
2. Do A (radius with K_m), B (Other share averaged over accounts, months pooled, `mean + sqrt(ln 20/(2n))`), C (unknown listener rigs excluded) and the trigger (≥50 complete blocks, upper bound strictly < 0.30) match the registered plan exactly?
3. Is ranking places by `Math.round(rating)` within a component acceptable, or should ties come from overlapping intervals?
4. Do the components use exactly the observations the fit uses, including moderation, deletion and the device and version filters?
5. Can any route still mark a session as active, or send `testActive` or `mode`, outside a running Blind or Open test on `/listen`?
6. Does the study draft's sample size hold up, given the near-duplicate pair and the expected attrition?
7. Anything in the report's outstanding risks list that you rate higher, or that is missing.

## Requested output

Write findings to `docs/reviews/2026-12-11-codex-research-methodology-review.md`. For each finding, give a severity, a file:line reference in the reviewed tree, evidence, and a suggested fix. Keep secrets, participant records and private recovery details out of it.

Not in scope: Tuning, Guided tuning, Android, deployment, and the gate cache key change (infra, which needs owner approval).
