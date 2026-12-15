# Codex review handoff: research methodology r4

December 12, 2026 · Claude → Codex, passed manually by the owner.

## State

- Repository `yinyangeqlab/yinyang-eq-lab`, worktree `work/research-methodology`, branch `work/research-methodology`.
- Base and HEAD are `c33cdeceef0d3e97793a6a935b81ed4f703b0a05` (recorded live update256). The changes are uncommitted and nothing is staged.
- Patch r1+r2+r3+r4 against the base: `artifacts/research-methodology/r4/research-methodology-r4.patch`, sha256 `3b9d4ccae7702bd504bad691c81e5602887a691068cd9e0e05e960ca5b447487`. It covers 48 paths: the 47 R3 paths plus `scripts/checks/research/check_community_v2_scope.mjs`. It excludes `artifacts/` and the review notes. `git apply` on a clean export of the base reproduces every file byte for byte.
- Implementation note: `docs/reviews/2026-12-12-research-methodology-r4-report-fixes.md`.

## Scope of r4

This round answers only the website part of [Codex's R3 review](2026-12-11-codex-research-methodology-r3-review.md): finding 9, finding 10, the low-severity pagination note, and the fixture decision. Study findings 1–8 are untouched, and the study draft and simulator are byte-identical to R3. The owner will decide the study rework separately.

| R3 item | Where |
|---|---|
| 9 · Exclusion count scope | `site/lib/community-pilot.ts:123–198` |
| 10 · Resumability claim | `site/lib/community-v2-analyses.ts:190–229, 297` |
| Low · Activity count pagination | `site/components/activity-monitoring-panel.tsx:61`, `scripts/checks/application/check_activity_monitoring.mjs` (one assertion) |
| Fixture pins | `scripts/check-release.py:77–84` |

**A choice to review.** `resumableAtFirstOpenPosition` is kept as a deprecated alias of the new `unchangedFirstOpenPositionSinceCutoff`, with identical values. The pinned `check_community_eligibility.mjs` asserts it, and so do both fixtures approved in R3. Renaming it outright would have changed their bytes and voided the pins. Say whether you would rather drop the alias now, at the cost of a fixture revision, or later.

## Fixtures for hash review

None of these is pinned. The two earlier pins now fail closed.

| Path | sha256 | Previously approved |
|---|---|---|
| `scripts/checks/research/check_community_v2_scope.mjs` | `a89a21daf6c46080a8330a6f9677bb34090ccf8679de0ccbc1298f7dfff14586` | new |
| `scripts/checks/research/check_community_eligibility.mjs` | `fba399aa526fc8a90786dd082248545af32a6cc9de813f9165886e8dbbf1a1da` | `15c9529f6f359ff62e2ef8ecb89089052b0af2648e1d0be472ff22a219e4ced3` |
| `scripts/checks/research/check_community_v2_report.mjs` | `bfb8b0d5151a86fb81e4768e31c63a55dd2d9f555d970169e674f1cbd4a0e318` | `40f056cbd5fa7476c0fff1c07007b372b7ab4c9c0501c818c69788d11f481e95` |

The approved copies are in `artifacts/research-methodology/r4/approved/`. Each older fixture differs from its approved copy on line 53 only. The test-session expiry changes from `now + 86400000` to `Date.UTC(2100, 0, 1)`, with a comment.

The reason: their fixed clock is 2026-12-11 12:00Z, and the `ownership_session_guard` trigger (`site/drizzle/0025_legacy_review.sql:43–52`) compares the expiry with SQLite's real `unixepoch()`. From 2026-12-12 12:00Z, both stopped with "Active participation or independently verified legacy ownership required". Copies changed only in the expiry passed in full before the edit (`artifacts/research-methodology/r4/expiry-probe/`).

`check_community_reference.mjs` and `check_community_v2_coverage.mjs` have the same expression but never reach the trigger, so they were left unchanged. Say whether they should also move off the real clock.

## Checks run (pinned Node 26.12.0)

- `verify --profile public`: 142/143, `artifacts/verification/run-AjicYR`. The only failure is `live-source`, because the release manifest is not refreshed, as in R3.
- `tsc`: 0 errors. ESLint is clean on the three changed site files. `git diff --check` is clean.
- `check-release.py`, run on a scratch index of the 48 paths, flags exactly the three fixtures above. The real index was untouched.
- The new check reproduced the findings on the R3 code in `PROBE=1` mode before the fix:
  - Moderation count went from 1 to 0 after a target change.
  - The mixed case gave 1 instead of 2.
  - The November and December blocks were reported as resumable `{3:2}` while `nextReference` resumed only December.

**Limits:** the activity panel sentence was not viewed in a browser. The scheduler was exercised only through `nextReference` on synthetic SQLite.

## Copyable prompt

```text
Read AGENTS.md, CLAUDE.md and docs/COORDINATION.md in yinyangeqlab/yinyang-eq-lab. Review, read-only, Claude's r4 changes to the research methodology work, which answer only the website part of your R3 review (docs/reviews/2026-12-11-codex-research-methodology-r3-review.md: findings 9 and 10, the pagination note and the fixture decision). Study findings 1-8 are not addressed in r4 and the study draft and simulator are unchanged.

Worktree work/research-methodology, branch work/research-methodology, base c33cdeceef0d3e97793a6a935b81ed4f703b0a05 (recorded live update256), HEAD = base, uncommitted. Patch r1+r2+r3+r4: artifacts/research-methodology/r4/research-methodology-r4.patch, sha256 3b9d4ccae7702bd504bad691c81e5602887a691068cd9e0e05e960ca5b447487 (48 paths). Read docs/reviews/2026-12-12-research-methodology-r4-report-fixes.md and docs/reviews/2026-12-12-research-methodology-r4-codex-review-handoff.md in the worktree.

1. Verify findings 9 and 10 and the pagination note against current source (site/lib/community-pilot.ts, site/lib/community-v2-analyses.ts, site/components/activity-monitoring-panel.tsx) and say resolved, partial or not resolved, with file:line evidence. Judge the choice to keep resumableAtFirstOpenPosition as a deprecated alias of unchangedFirstOpenPositionSinceCutoff.

2. Review three fixtures for the narrow target-seed exception in scripts/check-release.py: scripts/checks/research/check_community_v2_scope.mjs sha256 a89a21daf6c46080a8330a6f9677bb34090ccf8679de0ccbc1298f7dfff14586 (new); scripts/checks/research/check_community_eligibility.mjs sha256 fba399aa526fc8a90786dd082248545af32a6cc9de813f9165886e8dbbf1a1da (was 15c9529f...4ced3); scripts/checks/research/check_community_v2_report.mjs sha256 bfb8b0d5151a86fb81e4768e31c63a55dd2d9f555d970169e674f1cbd4a0e318 (was 40f056cb...1e95). The two older ones change only the test-session expiry on line 53 (approved copies in artifacts/research-methodology/r4/approved/), because their sessions expired against the real clock at 2026-12-12 12:00Z. Do not pin, broaden the exception or weaken the scanner.

Keep website implementation readiness and scientific publication readiness as separate decisions. Do not edit the reviewed branch, commit, push, deploy, access production data, recruit participants or enable Community numerical results. Write findings, with file:line references and severity, to docs/reviews/2026-12-12-codex-research-methodology-r4-review.md.
```
