# Homepage frozen art, top bar and Help page — December 15, 2026

Committed on this local branch at the owner's request. Nothing here is pushed, published or deployed. A release number, a push, a deployment and publication each need the owner's separate approval.

- Worktree: `workspace/work/homepage-parallax`, branch `work/homepage-parallax`, from the deployed update264 source `e94ebbb`.
- Claim: Claude, started December 15, 2026. The claim could not be added to `workspace/docs/COORDINATION.md` from this worktree.
- Does not touch `work/activity-reset-copy` or the release worktrees.

## What changed

- Homepage: the artwork fills the width of the window and stays in place while the page scrolls over it. With the system's reduced-motion setting it scrolls away with the page.
- Headline: "Find your sound". The line under it is larger, white, outlined and on a wider dark shade.
- Player: normal proportions. Everything but Play is dimmed and locked until Play is pressed. The buttons say "Prefer A" and "Prefer B" until pressed, then name the EQ: A is "More bass / less treble", B is "Less bass / more treble". "Show what changed" appears after a choice and glows for about two seconds.
- The first screen ends with "What you can do here" and a down arrow. The four panels are below it: two columns everywhere but phones, each one link, with plainer descriptions and unframed art.
- Top bar: centred sections, larger labels, mint hover, a sync icon beside Settings, and "What's new" with the update number in the Settings menu. A dot marks a new release.
- The strip under the bar now appears only when sync needs attention. Its dismiss button is gone.
- Settings menu: "Pause motion" moved here from the Help page.
- Help & hotkeys: the Sidebar/Top bar choice was removed because nothing read it any more; saved values are ignored. "Start with one comparison" and "Shape your preferred sound" were removed. "Report or request" is three borderless buttons in one row at every width, with other contacts under "More help". Text is larger.
- Community preferences: light theme colors, which the page never had (its titles were dark on black). In both themes the page's button style no longer covers the waveform under the selected passage.
- Footer: equal columns that fold to two and one.

## Checks

Chromium only. WebKit could not start on this computer and Firefox is not installed, so Safari and Firefox are untested.

- Homepage at 36 window sizes, from a 320 px phone to 5120 px ultrawide and 4K, at browser zoom from 25% to 400%.
- 24 other pages at 10 window sizes in the dark theme and 3 in the light theme: no sideways scrolling. The Help page was rechecked at 5 widths after its redesign.
- Public test set: 147 of 148 passed; only `live-source` failed, as expected before a release. Type check passed; ESLint had no errors.
- Browser text size at 200%, five widths, three pages.
- Headline contrast over the moving art at eight sizes. The lowest 99th-percentile results were 4.6:1 for the large green word and 10.0:1 for the line under it.
- Community preferences at four widths in both themes, plus a running check with simulated replies: all text at least 4.5:1, disabled controls excepted.
- Sync icon states used simulated replies. No account was signed in.
- `scripts/checks/application/check_homepage.mjs` is new and registered in the public profile.

## Still open

- `live-source` fails until a release refreshes the source manifest. New untracked files need approval then.
- The branch starts from update264. update265 was released during this work; none of its files overlap with these.
- `workspace/skills/yinyang-interface-design/references/homepage-preview.md` still describes Sound A and Sound B.
