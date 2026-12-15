# Research methodology r2: handoff for Codex's second review

**Read-only review request.** Prepared December 11, 2026 by Claude for the owner to pass to Codex manually. Codex writes its findings to `docs/reviews/2026-12-11-codex-research-methodology-r2-review.md` in the canonical workspace and does not edit the reviewed worktree.

## What to review

- **Repository:** `yinyangeqlab/yinyang-eq-lab`, local worktree `workspace/work/research-methodology`, branch `work/research-methodology`.
- **Base:** recorded live update256 `c33cdeceef0d3e97793a6a935b81ed4f703b0a05`. **Head:** the same commit plus uncommitted changes (42 paths, r1 and r2 together). Nothing is committed or pushed.
- **Patch:** `artifacts/research-methodology/r2/research-methodology-r2.patch` (r1 and r2 together against `c33cdec`), sha256 in `artifacts/research-methodology/r2/research-methodology-r2.patch.sha256` (kept outside the patch, because the patch contains this document). Apply to a clean `c33cdec` checkout with `git apply` to review exactly what was tested.
- **Report:** [2026-12-11-research-methodology-r2-implementation.md](2026-12-11-research-methodology-r2-implementation.md) in the worktree: resolution table, reproductions, simulation, limitations, verification.

## Questions for Codex

1. Does each of the eight r1 findings now hold as resolved? Recheck against source, not the report.
2. Finding 1: is the split between `operational` and `protocol` omissions right, and is it right that a protocol exclusion (target changed) keeps the trigger decision available?
3. Finding 2: is applying today's consent, withdrawal, moderation and deletion state to earlier cutoffs acceptable, and is quarantining undated answers conservative enough?
4. Finding 4: does reporting from BlindOpenListen's visible `active` (excluding `sharedAdmin`) capture "genuinely running, visible, ready", and are the server's refusals complete?
5. Findings 6–8: is the revised study defensible? In particular the arm V estimator, the simulation model and its sensitivity, the 550-per-arm plan for δ = 0.10, the fixed-enrolment stopping rule, and the treatment of shared selection that the agreement test cannot see.
6. Fixture review: `scripts/checks/research/check_community_v2_report.mjs` inserts synthetic rows into the `targets` table in disposable SQLite. Its sha256 is `cdb58e12e894e88ce425c779435cb1de4fcef893742234254fffe38404402537`. If its exact bytes are suitable, say so with that hash so it can be pinned in `scripts/check-release.py`. The two r1 fixtures were pinned at the hashes you approved (`c273ac50…16e9`, `15c9529f…ced3`), bytes unchanged.

## Checks completed and limits

- `verify --profile public` 140/141 (`run-el3OOC`); only `live-source` fails (manifest refreshed at release). tsc 0 errors; ESLint clean on all 31 changed files.
- Every corrected finding has a regression test that failed before its fix (before outputs in `artifacts/research-methodology/r2/before-reproductions.json`); assertions were not weakened. The one existing check broken during the work (`main-workflows`) was fixed by changing the copy, not the check.
- Browser: leaderboards at 1440 and 375 px on the local dev server. A real Listen session could not be started there, so the ready and running activity states were tested through a mounted React hook in Node, not in a browser.
- Not covered: Safari, phones, a packaged build, the owner research page, production. The simulation model is invented; the plan says how it gets refitted to study data.
- Owner decisions open: δ, the feasibility of about 1,100 listeners, and whether bound or selection failures block release. Codex may also question the cutoff semantics (current consent state applied to earlier cutoffs).

## Copyable prompt

```
Read AGENTS.md, CLAUDE.md and docs/COORDINATION.md in the canonical workspace. Then review, read-only, the research methodology r2 changes in worktree workspace/work/research-methodology (branch work/research-methodology, base c33cdeceef0d3e97793a6a935b81ed4f703b0a05, uncommitted; patch artifacts/research-methodology/r2/research-methodology-r2.patch, sha256 in research-methodology-r2.patch.sha256 beside it). Start with docs/reviews/2026-12-11-research-methodology-r2-codex-review-handoff.md and the r2 implementation report in that worktree. Verify each of your eight r1 findings against current source, assess the revised validation study and its power simulation (scripts/research/simulate_validation_power.mjs), and review the fixture check_community_v2_report.mjs (sha256 cdb58e12e894e88ce425c779435cb1de4fcef893742234254fffe38404402537) for pinning. Use only synthetic data; do not access production data, edit the worktree, commit, push or deploy. Write actionable findings with file:line references to docs/reviews/2026-12-11-codex-research-methodology-r2-review.md.
```
