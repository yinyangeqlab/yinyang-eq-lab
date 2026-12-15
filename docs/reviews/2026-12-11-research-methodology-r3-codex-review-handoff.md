# Research methodology r3: Codex review handoff

**For:** Codex, read-only review. **From:** Claude, website area owner. **Date:** December 11, 2026.
**Report:** `docs/reviews/2026-12-11-research-methodology-r3-implementation.md` (in the worktree). It has the R2 resolution table, the cumulative R1 table, before/after reproductions, simulation methods and results, verification, fixture hashes and the self-review.

## State

- Repository `yinyangeqlab/yinyang-eq-lab`; worktree `work/research-methodology`, branch `work/research-methodology`; base recorded live update256 `c33cdeceef0d3e97793a6a935b81ed4f703b0a05`; HEAD = base; **dirty, nothing committed**.
- Patch (r1+r2+r3 against `c33cdec`): `artifacts/research-methodology/r3/research-methodology-r3.patch`, sha256 `18961f5c9c7ff22fa70d11ba4f7328269ed7e23fee18061f20ad35290b3e72b7`, 47 paths (everything except the two r3 documents and the ignored `artifacts/`). Apply on a clean `c33cdec` with `git apply` (checked: it reproduces all 47 files byte for byte; new files included).
- Previous rounds: R1 report and handoff, Codex R1 review, R2 report and handoff, Codex R2 review, all in `docs/reviews/2026-12-11-*`.

## What to review

1. **Study and simulation (highest priority).** `scripts/research/simulate_validation_power.mjs`, `simulation_tables.mjs`, `simulate_pilot_options.mjs`; results JSON (sha256 `8ec494613b4706295d6d38a856a4edba36144b55ccf6602a84a575f84fbb728d`) and pilot JSON (`7430d71ade78fa9221dcaa830fc53f559aab3f76ce779f24362c2f819d2bb94d`); `docs/research/COMMUNITY_VALIDATION_STUDY_DRAFT_2026-12-11.md` revision 3 (sections 3, 5, 7, 8, 11, 12). Questions:
   - Is the single survival model and the calibration of marginal rates right? Are the scenarios a fair stress range?
   - Is the tipping-point gate (missing outcomes imputed at the observed pair × track cell mean, then shifted by θ in opposite directions in the two arms) a defensible G2 gate, and is θ* = 0.05 a reasonable recommendation?
   - Does the development / freezing / held-out confirmation design (split of arm V, H1 on all of V) satisfy registered requirement 3?
   - Is option C's stage-2 rule sound, and is keeping stage 1 out of stage 2's H1 enough?
2. **Private report.** `site/lib/community-{estimator,v2-analyses,pilot}.ts`: one block vocabulary on every path; undated policy with and without a cutoff; unavailable totals under operational omissions; eligibility-based discovery.
3. **Activity.** `site/lib/activity-contract.ts`, `site/components/use-running-test.ts`, `site/components/listen/blind-open-listen.tsx:48`, `site/components/use-blind-open-session.tsx:266`, `site/app/api/activity/route.ts`, panel wording.
4. **Fixtures.** Review and, if suitable, approve for the narrow target-seed exception: `scripts/checks/research/check_community_v2_report.mjs` sha256 `40f056cbd5fa7476c0fff1c07007b372b7ab4c9c0501c818c69788d11f481e95` (changed from the approved `cdb58e12…2537`; old bytes in `artifacts/research-methodology/r2/check_community_v2_report.approved.mjs`) and the new `scripts/checks/research/check_community_v2_coverage.mjs` sha256 `121b869fef059ff59d47ce1430092c680122e102d65c3ad6abb4af4c2b75fb8d`. Neither is pinned; `scripts/check-release.py` is unchanged in r3.

## Checks run

- `verify --profile public` 141/142 (`run-uH7tTD`; only `live-source`, manifest left for the release); tsc 0; ESLint clean on 35 changed files; `git diff --check` clean.
- `check-release.py` on a scratch index: only the two fixtures listed above.
- Browser (dev server, signed out, synthetic): client `shootout_tab` sent only on `/shootout`; public status `publicReady:false`. The activity lifecycle itself is covered by contract and mounted-hook tests, not a browser session (Listen cannot start locally).

## Owner decisions still open (not made by r3)

δ, θ*, study option (recommendation C), enrolment if a single study (recommendation 1,000 per arm), enrolment deadline and follow-up window, calibration hold-out form, track weighting, stability threshold, minimum evidence, publication band, rounding and cadence. Website readiness (this code) and scientific publication readiness (all gates open) are separate decisions.

## Copyable prompt for Codex

```text
Read AGENTS.md, CLAUDE.md and docs/COORDINATION.md in yinyangeqlab/yinyang-eq-lab. Review, read-only, Claude's third revision of the research methodology work.

Worktree work/research-methodology, branch work/research-methodology, base c33cdeceef0d3e97793a6a935b81ed4f703b0a05 (recorded live update256), HEAD = base, uncommitted. Patch r1+r2+r3: artifacts/research-methodology/r3/research-methodology-r3.patch, sha256 18961f5c9c7ff22fa70d11ba4f7328269ed7e23fee18061f20ad35290b3e72b7 (47 paths). Read docs/reviews/2026-12-11-research-methodology-r3-implementation.md and docs/reviews/2026-12-11-research-methodology-r3-codex-review-handoff.md, and your R2 review docs/reviews/2026-12-11-codex-research-methodology-r2-review.md.

Verify each of your R2 findings against current source and say resolved, partial or not resolved, with file:line evidence. Highest priority: the rebuilt simulation (scripts/research/simulate_validation_power.mjs; results docs/research/COMMUNITY_VALIDATION_POWER_SIMULATION_2026-12-11.json, sha256 8ec494613b4706295d6d38a856a4edba36144b55ccf6602a84a575f84fbb728d; reproduce with node scripts/research/simulate_validation_power.mjs --workers 6 --out <file> on Node 26.12.0, seed 20261211, confirmation seed 4041) and study draft revision 3 (missingness tipping-point gate, joint gate, calibration development/confirmation split, measurement requirement, repeated-fit block, options A/B/C). Then the private report, activity and interval fixes.

Review two fixtures for the narrow target-seed exception in scripts/check-release.py: scripts/checks/research/check_community_v2_report.mjs sha256 40f056cbd5fa7476c0fff1c07007b372b7ab4c9c0501c818c69788d11f481e95 (changed from your approved cdb58e12...2537) and scripts/checks/research/check_community_v2_coverage.mjs sha256 121b869fef059ff59d47ce1430092c680122e102d65c3ad6abb4af4c2b75fb8d (new). Do not pin, broaden the exception or weaken the scanner.

Keep website implementation readiness and scientific publication readiness as separate decisions. Do not edit the reviewed branch, commit, push, deploy, access production data, recruit participants or enable Community numerical results. Write findings, with file:line references and severity, to docs/reviews/2026-12-11-codex-research-methodology-r3-review.md.
```
