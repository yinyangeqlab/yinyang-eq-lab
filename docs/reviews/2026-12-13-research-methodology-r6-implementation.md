# Research methodology R6: activity monitoring fixes from Codex's R5 review

December 13, 2026 · Claude · answers [Codex's R5 review](../../../../docs/reviews/2026-12-12-codex-research-methodology-r5-review.md) (canonical `workspace/docs/reviews/`)

**Scope.** Website only: the owner activity panel, the tab-return heartbeat and the scanner pins that Codex approved. Nothing else changed:

- The Community report code and the four Community fixtures are byte-identical to R5.
- The study draft, simulators, saved results and protocol files are byte-identical to R4 (`sha256sum -c artifacts/research-methodology/r5/study-r4-hashes.txt`, 11 files OK).
- Study findings 1–8 remain open. Community numerical results stay disabled (`publicReady: false`).

## State

| Item | Value |
|---|---|
| Repository | `yinyangeqlab/yinyang-eq-lab` |
| Worktree / branch | `work/research-methodology` / `work/research-methodology` |
| Base and HEAD | `c33cdeceef0d3e97793a6a935b81ed4f703b0a05` (recorded update256); everything uncommitted, nothing staged |
| Cumulative patch R1–R6 | `artifacts/research-methodology/r6/research-methodology-r6.patch`, SHA-256 `7235cf99c1459681b10ab18ffdc9d0660deec9a97f9c24ad74ad77a6fc0524d9`, 53 paths (the same paths as R5). Applied to a `git archive c33cdec` export, it reproduces every file byte for byte. |
| Patch convention | Same as R4 and R5: `site/`, `scripts/`, `docs/research/` and the R1 and R2 review notes; excludes `artifacts/` and the R3–R6 review notes |
| R5 → R6 diff | `artifacts/research-methodology/r6/r5-to-r6.diff` (9 files). The R5 copies of the changed source are in `artifacts/research-methodology/r6/r5-code/`. |

## R5 → R6 change inventory

| File | Change |
|---|---|
| `site/lib/activity-history.ts` | Each loaded row records when the server last returned it (`seenAt`, device time). `clearUnconfirmed` (70) clears the first row not returned again within `CONFIRM_MS` (41, two minutes) and everything below it, then points the older cursor just below what is kept. `refreshActivity` (83) takes a clock and returns `receivedAt` (85), the moment the first page arrived. Retention uses the server's time (86). `loadOlderActivity` (121) records the time. New `serverClock` (131) and `rowStatus` (141). |
| `site/components/use-activity-history.ts` | The summary is aged from `result.receivedAt` (72). Every page has `PAGE_TIMEOUT_MS` (7, 20 s) to arrive and is cancelled if it doesn't (`timedLoad`, 39). Unmounting cancels the request in flight (91). The hook returns `serverNow` (97) and `historyCleared`. The clock is injectable for checks. |
| `site/components/activity-monitoring-panel.tsx` | Row status uses `rowStatus` with the server clock (12). The reset notice now describes the scan limit (19). A new notice appears when older activity is cleared (20). A sentence says status comes from loaded events (21). |
| `site/lib/activity-contract.ts` | `registerComparisonReporter`, `comparisonReporters` and `onComparisonReport` (95–106). Every `reportComparison` call notifies listeners (111). No new event type, field or identifier. |
| `site/components/use-running-test.ts` | The Listen screen registers as a reporter while mounted (21). |
| `site/components/privacy-events.tsx` | When the tab becomes visible, a page with a Listen comparison waits for the screen's next report before sending the heartbeat. If the phase did not change, it sends after 1 s instead (`RESUME_FALLBACK_MS`, 8). A page without a comparison sends at once. Hiding the tab or leaving the page cancels the waiting heartbeat (51–65). |
| `scripts/check-release.py` | Codex's four approved hashes: eligibility, report and coverage replaced, scope added (80–84). Nothing else changed. |
| `scripts/checks/application/check_activity_history.mjs` | Existing calls use the new signatures. Sections 9–12 are new (303–479), and the heartbeat source-text assertions are replaced by a mounted test. |
| `scripts/checks/application/check_main_workflows.mjs` | The mounted-panel harness's fake `window` gains no-op `setTimeout` and `clearTimeout` (40), as its globals already had. Its assertions are unchanged. |

The owner activity route is unchanged from R5 (see the cost section).

## Resolution of the R5 findings

| R5 finding | Resolution | Evidence |
|---|---|---|
| Medium · rows deleted outside the re-read range stay on screen | **Fixed by clearing on a fixed schedule.** A loaded row the server has not returned again for more than two minutes is cleared, with everything below it. The kept part stays contiguous, the older cursor continues right below it, and "Load older activity" fetches the current server rows. Refreshes re-read the newest rows every 30 s, so only older pages are ever cleared. A removed entry leaves the screen within two and a half minutes. Protected-profile rows follow the server: an opt-out keeps them, erasure removes them, and retention spares them, judged on the server's clock. | `activity-history.ts:41,70–76,83–107`; `check_activity_history.mjs:303–365` |
| Low · the summary aged from the end of the refresh | **Fixed.** `receivedAt` is taken right after the first page arrives. | `activity-history.ts:84–86`, `use-activity-history.ts:72`; check §10 |
| Low · row status used the device clock | **Fixed.** Status and count share `serverClock`. | `activity-history.ts:131–144`, panel `:12`; check §10 |
| Low · a stalled page blocked later refreshes | **Fixed.** Pages time out after 20 s, and unmounting cancels the one in flight. | `use-activity-history.ts:39–47,91`; check §11 |
| Low · reset notice wording and row-status evidence | **Fixed.** The reset notice describes the scan limit, and a sentence says status comes from loaded events. | panel `:19,21`; check §8 |
| Low · tab-return heartbeat was best-effort and left a pending callback | **Fixed.** The heartbeat is tied to the screen's report, with a 1 s fallback; cleanup cancels it. | `privacy-events.tsx:51–65`, `activity-contract.ts:95–111`; check §12 |
| Server summary cost | **Measured; route unchanged.** See below. | `artifacts/research-methodology/r6/route-measurement.json` |
| Fixture decision | **Pinned exactly as approved.** Each file was checked against its approved hash before pinning. | `check-release.py:80–84` |

### Why clearing rather than revalidating

A bounded revalidation would re-read loaded pages on every refresh, and every page request repeats the cleanup and list queries, which are the route's largest cost (below). Clearing on a fixed schedule adds no requests and puts a hard limit on how long a removed row stays visible. Its cost is that older pages an owner loaded clear after about two minutes and must be loaded again. The panel says when this happens.

## Before and after

The "before" values come from the R5 code (`artifacts/research-methodology/r6/probe-before.mjs` run against `r6/r5-code/`, output `probe-before-r5-code.json`). The "after" values come from the R6 check (`activity-probe-after.json`). All data is synthetic.

| Case | R5 | R6 |
|---|---|---|
| Codex's case: 2000 recent events; rows from an opted-out account, an erased account and a protected profile sit 5 s below the newest event, past the 600 rows a re-read may read | Opted-out row still shown after refresh, with no older-page button | Inside two minutes: shown. After: opted-out and erased rows gone, "Load older activity" offered, and reloading older pages gives exactly the server history (the protected row returns) |
| Row an hour older than the newest, deleted | Shown after 20 refreshes | Gone at the first refresh more than two minutes after it was last returned (`[true, true, true, true, false, false]` at 30 s steps) |
| Session 80 s old in the first page, then 30 s reading three catch-up pages | Counted (1) | Not counted (0); its row says "Last seen" |
| Device clock 3 minutes ahead, session 45 s old | Count 1, row "Last seen" | Count 1, row "Active in test" |
| Page that never arrives | Refresh never finishes; later refreshes wait behind it | Fails after the timeout with "Activity records took too long to load."; the next refresh succeeds; unmounting aborts |

**Heartbeat.** The mounted test (§12) runs the real `PrivacyEvents` and `use-running-test` in React:

- Resume while running: one heartbeat, reporting the test as active.
- Screen reports late: nothing is sent at the next task, then the heartbeat follows the report.
- Phase unchanged: the 1 s fallback sends once.
- Hidden again, or navigated away, before the report: nothing is sent.
- A page without a comparison: the heartbeat goes at once.

Swapping in the R5 component makes the test fail at its first step (`artifacts/research-methodology/r6/mutation-heartbeat-r5-component.txt`; the R6 file was put back and compared byte for byte). That failure is in this test's fake timers: R5's zero-delay timer had not run yet. It does not show R5 failing in a real browser.

## Server summary cost (Codex: measure before integration)

`artifacts/research-methodology/r6/measure-activity-route.mjs` runs the real route on node:sqlite with every migration. The data is 100 opted-in accounts over 30 days. The table gives the median time per request:

| Retained rows | Cleanup `DELETE` | List page (newest or older) | Active summary |
|---|---|---|---|
| 100,000 | 9.7 ms | 38.4 ms | 4.3 ms |
| 500,000 | 50.9 ms | 283.2 ms | 23.7 ms |

- **Query plan.** The summary scans `activity_events` through `activity_events_subject_created_idx` and sorts in temporary B-trees, as Codex observed.
- **Where the cost is.** The summary is under 10% of a first-page request. The list query, which predates this work, dominates.
- **Worst case.** A refresh with every page cap reached makes 7 requests: about 2.4 s of local query time at 500,000 rows.
- **No route change.** A time-leading index needs a migration and a backup decision. Skipping the cleanup on older-page requests would let rows of accounts whose monitoring agreement has lapsed show until the next newest-page request. Both are left as owner decisions.
- **Not measured.** D1 itself.

## Verification

Run on pinned Node 26.12.0 with synthetic data only.

| Check | Result |
|---|---|
| Focused suites | All pass: activity history (twice), activity monitoring, main workflows, community v2 scope, report, coverage, analyses, eligibility, reference; `check_release_fixtures.py` |
| `verify --profile public` | **143/144** (`run-jaJ9BL`). Only `live-source` fails, because changed files differ from `docs/rebuild-manifest.json`, which is refreshed at release. |
| `tsc --noEmit` (site) | 0 errors (`r6/tsc.log`) |
| ESLint | Clean on all 23 changed or new site TS/TSX files and the activity history check (`r6/eslint.log`) |
| `git diff --check` | Clean; no trailing whitespace in untracked source files |
| Release scanner | Scratch `GIT_INDEX_FILE` with the 53 patch paths: **passes**. The four fixtures are accepted by their exact pins, and `check_release_fixtures.py` confirms that mutated and new fixtures are still refused. Real index: 0 staged. |
| Study isolation | 11 files byte-identical to R4 |

**Not covered:**

- No browser check: the owner page needs an admin session, which needs an owner exception.
- No real D1.
- The heartbeat's timing against a real browser's React scheduling is covered only by the mounted test with fake timers.

## Remaining risks

- A row removed on the server can stay visible for up to two minutes plus one refresh.
- Older pages an owner loaded clear after about two minutes unless the refresh re-reads them.
- An event stored late and deeper than the re-read limit stays unloaded until its page is cleared or reloaded. The count is unaffected, and the panel now says status comes from loaded events.
- The list query cost grows with retained history. A `created_at`-leading index would need a migration.
- The tab-return heartbeat can be up to 1 s late when the screen's phase does not change.

## Readiness

**Website implementation.** All R5 findings are addressed, and the four fixtures are pinned as approved. What remains before release integration:

- Codex's review of R6.
- The owner's decisions on the index and the cleanup.
- The release-manifest refresh.

No commit, push or deploy has happened.

**Scientific publication: hold, unchanged.**
