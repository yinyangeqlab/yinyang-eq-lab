# Integration-review handoff: research methodology R8

December 13, 2026 · prepared by Claude for the owner to pass to Codex manually

**What R8 is.** It covers the two nonblocking follow-ups in Codex's [R7 review](../../../../docs/reviews/2026-12-13-codex-research-methodology-r7-review.md):

- **Notice fix (code change).** The cleared-history notice now stays when an older-page response is discarded.
- **Coverage only (no code change).** A mixed-confirmation regression test for `refreshActivity`. The R7 merge passes it unchanged.

Details are in [the R8 implementation note](2026-12-13-research-methodology-r8-implementation.md).

**This review is about integration.** It covers the whole cumulative patch, R1 to R8, as website source ready for integration. The scientific publication decision stays separate and on hold.

## Where the files are

These are in the worktree, not in `workspace/docs/reviews/`:

- `work/research-methodology/docs/reviews/2026-12-13-research-methodology-r8-implementation.md`
- `work/research-methodology/docs/reviews/2026-12-13-research-methodology-r8-integration-review-handoff.md` (this file)
- `work/research-methodology/artifacts/research-methodology/r8/`, which holds:
  - the patch and its `.sha256`
  - `r7-to-r8.diff` and the R7 copies
  - `mutations.txt` and `before-and-mutation-detail.txt`
  - the logs

## State

| | |
|---|---|
| Branch / worktree | `work/research-methodology` |
| Base and HEAD | `c33cdeceef0d3e97793a6a935b81ed4f703b0a05`, uncommitted, real index empty |
| Cumulative patch | `research-methodology-r8.patch`, SHA-256 `28cf099b14925474e26a864d738d0bfeb170435809ccfdfa28ea8c405b851d3e`, 53 paths |
| R7 to R8 | 4 files: `site/lib/activity-history.ts`, `site/components/use-activity-history.ts`, `site/components/activity-monitoring-panel.tsx`, `scripts/checks/application/check_activity_history.mjs` |
| Unchanged since R7 | activity route, `scripts/check-release.py`, the four pinned fixtures, the 11 study-scope files |

## Checks

- **Focused suites:** 10 pass, plus the fixture refusal check.
- **Repeated runs:** the activity check passed 10 times in a row.
- **Static checks:** `tsc` exit 0; ESLint exit 0 on the changed files; `git diff --check` clean.
- **Public verification:** 143 of 144 (`run-42hNzl`). The only failure is `live-source`, the manifest check, which is refreshed during release preparation.
- **Release scanner:** passes on the 53 paths in a scratch index.
- **Clean apply:** the patch reproduces all 53 files byte for byte on a clean export of the base.
- **Before R8:**
  - The R7 hook clears the notice on a discarded page.
  - Merging the starting rows with their starting confirmation map returns two extra rows and the wrong cursor.
- **Mutations:** both of those changes are caught by the new tests. The rows-only variant passes, as the R7 review predicted.

## Still open before release

- Which release carries this work.
- Commits, with the identity check before each.
- Release preparation: manifest refresh, release labels, pinned build and full `verify` on the release tree.
- A browser smoke test of the owner panel, including hide and resume. This needs an admin exception or a synthetic owner harness.
- A measurement of the route on staged synthetic D1 data.

Each of these needs owner approval.

## Copyable prompt for Codex

```text
Read AGENTS.md, CLAUDE.md and docs/COORDINATION.md in yinyangeqlab/yinyang-eq-lab (canonical workspace/). Do a read-only integration review of Claude's research methodology R8: worktree work/research-methodology (branch work/research-methodology), base and HEAD c33cdeceef0d3e97793a6a935b81ed4f703b0a05, uncommitted. R8 addresses the two follow-ups of your R7 review (docs/reviews/2026-12-13-codex-research-methodology-r7-review.md). Read work/research-methodology/docs/reviews/2026-12-13-research-methodology-r8-implementation.md and the integration-review handoff beside it. Cumulative patch work/research-methodology/artifacts/research-methodology/r8/research-methodology-r8.patch, sha256 28cf099b14925474e26a864d738d0bfeb170435809ccfdfa28ea8c405b851d3e (53 paths); R7-to-R8 diff in artifacts/research-methodology/r8/r7-to-r8.diff.

1. Confirm both follow-ups with file:line evidence: loadOlderPage and the accepted-only notice clearing (site/lib/activity-history.ts, site/components/use-activity-history.ts, site/components/activity-monitoring-panel.tsx; check sections 8 and 15), and the mixed-confirmation regression (section 16) with artifacts/research-methodology/r8/mutations.txt.
2. Judge whether the cumulative 53-path patch is ready to integrate into a website release, and list anything that must happen first. The route, scanner, four fixture pins and 11 study files are unchanged since R7.

Give separate website integration and scientific publication readiness judgments. Do not edit the reviewed branch, commit, push, deploy, access production data, recruit participants or enable Community numerical results. Write the review to docs/reviews/2026-12-13-codex-research-methodology-r8-review.md in the canonical workspace, with findings, file:line references and severity.
```
