# Engineering guidelines

Read [AGENTS.md](../AGENTS.md) for permanent project constraints and [LIVE_STATE.md](deployment/LIVE_STATE.md) for the recorded deployment. Verify review findings against the source and existing authorization.

## Work from an identified source

1. Define the observable outcome, affected workflows, and data, consent, audio or protocol impact.
2. Read the handoff, fetch the lab origin, and inspect status and divergence. Record the actual HEAD and unrelated changes. Report a failed fetch rather than claiming current remote state.
3. Use an assigned worktree from the current development branch on the public `main` history. Preserve existing drafts, recorded releases and hooks. Never reset, clean, stash or rebase someone else's work for convenience.
4. Choose checks from `scripts/verification-registry.json`; name any missing evidence before implementation. Make a focused change, with regression coverage for plausible failures. Avoid mixing a feature with broad formatting, dependency replacement or a protocol redesign.
5. Verify with the pinned environment. Review the actual diff and reconcile each independent finding as accepted, rejected with evidence, narrowed or deferred. Rerun affected checks after a fix.
6. Finish with changed behavior, exact-source results, gaps and next actions. Commit, publication, merge and deployment each require their own existing authorization. A successful test or source-manifest refresh grants none of them.

## Repository layout

Keep running npm commands from the repository root. The Node version is pinned in `.nvmrc`, and the project notice is under `docs/legal/`. The application source and framework config are in `site/`. The schema and ordered migrations are in `site/db/` and `site/drizzle/`. Public URLs still come from root `public/`, and the packaged Worker and client still go to root `dist/`. Local D1 uses the repository's ignored `.wrangler/state`.

## Boundaries to preserve

- Consent: distinguish dismissing an unsaved draft from saving an opt-out. Cancellation must not overwrite previously saved choices. Saving opt-out persists that choice without contributing research/activity data. Use synthetic fixtures to verify persisted state, reload behavior and the actual gate/route contract.
- Audio and experiments: retain passage/timing, randomization, eligibility, provenance and exclusion rules unless explicitly assigned a change. Common master gain does not establish equal post-EQ loudness. Browser evidence cannot certify actual listening, attention or physical device output. Declare numeric tolerances and source/protocol versions; avoid unseeded statistical pass/fail tests.
- Blinding: inspect unintended pre-reveal cues and equal interaction treatment. Browser-side processing does not promise secrecy against deliberate inspection. Changes to the intended study or threat model need owner requirements and methodological review.
- Interface: extend existing styles/components first. Preserve the owner's visual distinctions. Review desktop/narrow layout, keyboard/focus, reduced motion, and closed **and expanded** native selects with selected/disabled contrast. Distinguish CSS inspection from native popup pixels actually observed.
- Data and access: synthetic fixtures stay out of research, public rankings, song votes and participant Sync. Production records and credentials are never test fixtures. `/api/feedback` handles comparison feedback; it is not the GitHub bug-report link.
- Architecture: keep UI orchestration, signal processing, persistence and policy boundaries explicit. Extract a component/module when it reduces an observed maintenance problem; do not impose a replacement framework or dependency purge as housekeeping.

## Verification and ownership

The implementation owner selects and runs checks. The named domain in each registry entry owns its assertions and prerequisite description; a reviewer verifies coverage for the changed boundary. Checks in `scripts/checks/` and top-level `scripts/check*` files need explicit registry entries, including manual exclusions. New checks without an entry fail registry validation. Enumeration validates inventory; execution uses only literal registered commands, never a filename glob or shell evaluation.

| Profile | Evidence | Inputs / limits |
| --- | --- | --- |
| `public` (default) | Source/receipt consistency and existing synthetic regressions | Pinned Node/npm, locked dependencies, Python 3 + NumPy; no production account or data |
| `worker` | Native Worker behavior with disposable synthetic fixtures | Locked Miniflare/workerd dependencies, local process/socket capability |
| `prepared` | PEQdB engine regressions | Separately prepared ignored WASM inputs; no automatic download/preparation |
| `built` | Client imports and source/binary/license package binding | Own matching prepared package and build; tests can temporarily alter generated fixtures |
| `manual` | Browser, staged publication scanner, owner snapshots | Explicit runbook/identity review; runner records these as outside its coverage |

```sh
npm ci
npm run verify:list
npm run verify
npm run verify -- --jobs 8
npm run verify -- --profile worker
npm run verify -- --suite consent-choices --suite browser-pairing
npm run release:check
```

Each run creates a unique ignored `artifacts/verification/` directory with a JSON report and per-suite logs. It records HEAD, tracked and nonignored untracked file hashes, dirty status, registry hash, actual tool versions, commands, timings and exit status. Missing prerequisites, timeouts, failures or source changes fail the selected run; excluded/unselected checks are never counted as passed. Do not publish raw reports/logs without privacy review. The runner is orchestration, not a sandbox for arbitrary test code. It does not run browsers, refresh manifests, install inputs, stage files, commit or deploy.

`--jobs 8` runs up to eight suites at once. `--list` is read-only. Select profiles or suite IDs explicitly; no `all` shortcut includes owner actions. A `passed` report applies only to the selected suites and recorded source. Full release readiness additionally requires the checks below; do not extrapolate a public-profile pass into release approval.

| Change / decision | Additional evidence |
| --- | --- |
| Foundation docs/tooling | Negative tests for drift/failure handling, source check, preserved history and unrelated-work hashes |
| UI/workflow | App typecheck/lint, relevant regression suites, isolated desktop/narrow/browser checks |
| Audio/protocol/ranking | Relevant engine/Worker suites, numeric/behavioral invariants, explicit hardware/methodology limitations |
| Gate/API/consent | Actual gate and route contracts, denial/opt-out/erasure cases, synthetic storage tests |
| Release candidate | App + infra typechecks/lint, own pinned build/full package, exact-source and asset alignment, authorized browser review, resource plan and recovery decision |
| Publication | Reviewed staged scanner, verified commit identity, history based on public `main`, separate approval |

Run app types with `node node_modules/typescript/bin/tsc --project site/tsconfig.json --noEmit` and lint with `npm run lint`. The separate infra project uses its own lock and `npm run check`. These are not silently claimed by the regression runner. Optional browser fixture branches within individual tests remain optional; read their output and record the gap.

### Browser checks

The checks that open pages in a real browser have the profile `manual`. They use a muted Chromium on a local preview, with made-up songs, curves and server answers, so they need no account and send nothing. Playwright is not a project dependency: point to a copy that is already installed. Build and serve the site, or start the development server, then run a check by its path:

```sh
BROWSER_CHECK_ORIGIN=http://127.0.0.1:5173 \
BROWSER_CHECK_PLAYWRIGHT=/path/to/playwright/index.mjs \
BROWSER_CHECK_CHROMIUM=/usr/bin/chromium \
node scripts/checks/application/check_browser_smoke.mjs
```

`BROWSER_CHECK_WAIT` sets how many seconds a step may take, 20 by default. Most checks accept words after the command and then run only the pages or cases that contain them. A check fails and says that nothing was tested when Playwright, Chromium or the preview is missing. They cover Chromium only; Safari, Firefox, a phone and listening by ear need a person.

## Release state and manifests

Use the [release versioning skill](skills/yinyangeq-release-versioning/SKILL.md) for every review build and handoff. Keep the build ID visible in the app, group changes by update on the version page, and verify GitHub links against the published source. Record the exact build ID and deployment baseline separately.

`docs/deployment/LIVE_RELEASE.json` and its exact `evidence` receipt record the deployment captured by the source snapshot. `npm run release:check` validates the current fields and the generated `docs/deployment/LIVE_STATE.md` plus handoff blocks. `npm run release:refresh` regenerates those views only after deliberately updating and verifying authoritative records. It never changes receipts, snapshots or recovery state. A pending recovery handover stays pending until that separate process supplies evidence. The public README links to the live version page independently of these records.

`docs/rebuild-manifest.json` describes **candidate source inputs**, independently of production. After reviewing an intentional source change, run `npm run source:refresh`, then `node scripts/check-live-source.mjs --source-only`. Refreshing hashes is bookkeeping, not regression or deployment verification. The checker also rejects unlisted/deleted nonignored source files. Recovery bundles bind the exact manifest hash; existing bundles must be verified in their matching source checkout, never relabeled to match this candidate. Old manifests and handoffs remain under `docs/history/foundation-20261031`; their commands are historical. Full owner snapshot verification must run in the owner root with its original private paths.

Keep project guidance in these references and the versioning skill, with deterministic checks in scripts.

## Manifest approval and snapshot drift

`source:refresh` stops when it finds new files that Git doesn't track. Look at each one, then approve it by its exact path with `npm run source:refresh -- --include-untracked path`, or pass a JSON list with `--include-untracked-from /absolute/path/to/reviewed-paths.json`. An approval only adds the file to the source list. It doesn't commit or publish anything, and the check needs a Git checkout.

After changing release records, review them, refresh the source list and run the checks, in that order. The list describes the source you are working on, so it differs from the live release until that source is released.

## Screenshot history

When a release visibly changes a website page or a screen shown in the Android gallery, capture that state with the same theme, viewport, scroll position and sample data as before. Check the old and new views side by side. Ignore the clock, animation frames and fixture differences when deciding whether to replace the published image. A version bump or an internal change alone can reuse the existing asset and URL. Include shared navigation or theme changes when they affect a pictured screen. Use sample content suitable for sharing.

Record a selected change in an owner-local directory with Python 3 and ImageMagick 7 with LittleCMS support. Keep the page, state, viewport and theme labels consistent. The source can identify a production capture, local preview or a device build with sample data.

```sh
python3 scripts/record-ui-snapshot.py homepage.png \
  --archive "/path/to/owner-local/website-snapshot-history" \
  --page "Homepage" --state "Landing" --viewport "Desktop" --theme "Dark" \
  --date 2026-11-29 --release update242 --source "Live website" \
  --note "The audio preview and its Sound A and Sound B controls appear together."
```

Open the archive’s `index.html` in a browser and choose two captures for a screen. Recording the same appearance on another date reuses the image and keeps the date, so an older capture added later can still show when the UI changed and changed back. Repeating the exact observation leaves the history intact. To share a curated archive, include its `index.html` and `images/` folder together.

The recorder converts embedded color profiles to sRGB before comparing pixels and storing lossless WebPs. Its bundled sRGB profile was generated with LittleCMS’s `cmsCreate_sRGBProfile()`. Run `python3 scripts/checks/release/check_ui_snapshot_history.py` to exercise the recorder with disposable screenshots.
