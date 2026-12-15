# Research methodology R9: an older page accepted and pruned in the same call

December 13, 2026 · Claude · worktree `work/research-methodology`, base and HEAD `c33cdeceef0d3e97793a6a935b81ed4f703b0a05`, uncommitted, real index empty

R9 fixes the one new low-severity finding in Codex's [R8 review](../../../../docs/reviews/2026-12-13-codex-research-methodology-r8-review.md). The owner asked for it on December 13 ("Yes, fix it as R9"). That review approved R8 as the source candidate for a forward port. The owner has since assigned the port to **update264, after update263** (see the claim in `docs/COORDINATION.md`). R9 changes the R8 source before that port. It does not port anything.

## The finding

`loadOlderPage` checked the requested cursor against the current history, then ran expiry on the merged result. If the page arrived after the rows above the cursor had expired, but before the next one-second display tick, the cursor still matched. Expiry then removed those rows, and the new page with them, because the cut runs from the first expired row downwards. The function still reported `accepted: true`, and the hook cleared the notice. The result was an empty table with no explanation. Rows and cursors were never wrong.

**Reproduced on R8 first** (`artifacts/research-methodology/r9/before-library.txt`, `before-mounted.txt`):

- **Library, Codex's exact case:** one cached row last returned at t=0 and a valid older page at `CONFIRM_MS + 1`. R8 returned no rows, a null cursor and `accepted: true`.
- **Mounted hook, with the real route on in-memory SQLite:** the newest page, then an older page arriving 1 ms past expiry. R8 left `{ loaded: 0, hasMore: false, notice: false }`.

## The fix

- `site/lib/activity-history.ts:147–155`: `loadOlderPage` now also returns `cleared`, the result of expiry when the page arrives. `accepted` is true only when expiry removed nothing (line 154). The page's own rows were just returned, so any cut lies above them and takes the page with it. The discard path (line 151) reports its expiry too.
- `site/components/use-activity-history.ts:92–100`: when expiry is reported, the hook sets the cleared-history notice, exactly as the display tick would (line 99). That takes priority over clearing the notices, which happens only when a page is actually added (line 100).
- `loadOlderActivity` keeps its signature. The panel's wording is unchanged.

## The regression (section 17)

`scripts/checks/application/check_activity_history.mjs:656–694`:

1. **Library:** Codex's case returns `{ ids: [], older: null, hasMore: false, accepted: false, cleared: true }`.
2. **Mounted:** the empty table keeps its notice.
3. **Notice already shown:** an older page expires on a tick, then a late page is pruned with the rows above it. The notice stays.
4. **Recovery:** a refresh plus older pages give the server's history again, and the notice goes once a page is actually added.

The synthetic rows are one second apart, so the newest page spans more than the 90-second re-read margin.

## Mutations

All mutation runs were in an isolated copy outside the worktree (`artifacts/research-methodology/r9/mutations.txt`, `mutation-detail.txt`).

| Mutation | Result |
|---|---|
| R8 library and hook | FAIL: section 17, `accepted: true` |
| R9 hook, library reports every page as accepted (R8's rule) | FAIL: section 17, `accepted: true` |
| R9 library, hook ignores `cleared` (R8's rule) | FAIL: section 17, `notice: false` |
| Hook also clears the reset notice on expiry | PASS (not covered) |
| Discard path reports no expiry | PASS (equivalent) |
| Control (R9 as written) | PASS |

The two mutations that pass are intentional gaps:

- **Discard path:** the cursor only changes when something else has already changed the current history. That is a display tick, which has already set the notice, or a refresh, which sets it itself. So reporting expiry there is redundant, and kept only for consistency.
- **Reset notice:** no test reaches it while an older page is loading. Building one needs more than 1,000 new events between pages. If it cleared, the panel would show the cleared-history notice instead of the reset notice. Both explain how to reload.

## Checks

On pinned Node 26.12.0:

- **Repeated runs:** the activity check passed 10 times in a row.
- **Focused suites:** all 10 pass (activity history, activity monitoring, main workflows and 7 Community suites), plus the fixture refusal check.
- **Static checks:** `tsc` exit 0; ESLint exit 0 on the 3 changed files; `git diff --check` clean.
- **Public verification:** `verify --profile public` passed 143 of 144 (`run-RooXYx`). The only failure is `live-source`, the manifest check, as in R5 to R8; the manifest is refreshed during release preparation.
- **Unchanged since R8:** exactly 3 of the 53 patch files changed. The route, `scripts/check-release.py`, the four pinned fixtures, the panel and `privacy-events.tsx` are byte-identical. The 11 study files match their checksums. `site/app/api/community-preferences/route.ts:3` still returns `publicReady: false`.

## Patch

- **Patch:** `artifacts/research-methodology/r9/research-methodology-r9.patch`, cumulative against `c33cdec`. Its SHA-256 is in `research-methodology-r9.patch.sha256` beside it. The scanner result, clean-apply check and hash are in the [R9 review handoff](2026-12-13-research-methodology-r9-codex-review-handoff.md), since this note is inside the patch.
- **R8 to R9:** `r8-to-r9.diff`, covering the 3 code and test files.
- **Review notes now included:** R8's patch carried only the R1 and R2 notes. R9 adds the R3 to R8 implementation notes and handoffs (12 files) and this note. The code paths are the same 53 as R8. The R9 handoff stays outside the patch because it records the patch's hash.

## Not covered

- A browser check of the owner panel. This needs an admin exception or a synthetic owner harness.
- Real D1, and real browser timers or OS suspend.
- The release steps for update264: manifest refresh, labels, pinned build and full verification.
- No commit, push, integration or deployment.
