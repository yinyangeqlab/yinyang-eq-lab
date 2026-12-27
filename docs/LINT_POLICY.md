# Lint policy

Run `npm run lint` on the reviewed source checkout. Application checks remain enabled, including React hook dependencies, render purity, refs and accessibility. Generated evidence, archived local worktrees and emulator output are excluded, as are the existing generated/framework directories. This does not exclude tracked application or regression source.

## Intentional boundaries

- Browser-only storage/media-query restoration and external loading/access checks occur after SSR. Guarded reconciliation also resets evidence when the active comparison/setup changes. These finite effects use local `set-state-in-effect` exceptions with their reason next to the code; they are not permission to add unbounded render loops.
- Playback effect lifetimes follow the selected pair, mode and explicit audio/setup inputs. Re-running them for a helper function's incidental identity would discard listening evidence, clear a source or duplicate an animation loop. Local dependency exceptions cover helpers that read current refs and those explicit lifecycle inputs.
- The compiler can report a timestamp or random choice in an action handler as render impurity. A local exception names the user action it runs in. Real render-time clocks and displayed player snapshots were moved into React state.
- Full-document anchors preserve access checks and unsaved-session `beforeunload` guards. Local navigation exceptions retain that behavior. Fixed brand images, guide figures and prepared artwork retain the existing static-asset/CSS pipeline instead of introducing image optimization for a lint-only change.
- The listening views clear refs that their session hook owns. File-level immutability exceptions cover those views.
- The saved theme is applied by one small script before first paint. A local exception keeps it synchronous, so a light page does not flash dark.
- The CommonJS synthetic test harnesses use CommonJS imports. Only `scripts/**/*.cjs` permits that import syntax. VM module bindings use the distinct `fixtureModule` name.
- Unused underscore-prefixed compatibility arguments and destructuring used to omit metadata are deliberate API shapes. Ordinary unused bindings still warn.
- Three independently hash-pinned recovery modules preserve their original bytes. The legacy unused `rmSync` and `relative` imports and caught `e` binding are named explicitly in their narrow lint override. Removing them is deferred to a separately reviewed recovery baseline rotation; this release does not weaken recovery verification or trigger a redundant data export.

GitHub Actions runs the same command on pull requests and on every push to `main`. Local exceptions are reviewed design choices, not proof that every workflow is bug-free. Keep the global React rules enabled and reassess a local exception when its lifecycle changes.

## Synthetic release fixtures

The public release scanner originally flagged SQL setup in two already-public, disposable in-memory tests as target seed data. The reviewed exact blobs are now keyed by path and SHA-256 for that one scanner rule. Credential/path checks still run, and a changed blob or new path is refused. `scripts/check_release_fixtures.py` exercises the real scanner in a disposable index to verify all three outcomes. No numerical production target seed is included.
