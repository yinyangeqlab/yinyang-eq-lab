# YinYang EQ

YinYang EQ is a free, noncommercial website for finding the headphone sound you like. Compare equalizer (EQ) settings with real music, then turn your favorite into an EQ preset for your own headphones or in-ear monitors (IEMs).

**[Try it at yinyangeq.com](https://yinyangeq.com)** · [Help & Hotkeys](https://yinyangeq.com/shortcuts) · [Glossary & Guides](https://yinyangeq.com/glossary) · [What's new](https://yinyangeq.com/version) · [Design history](https://yinyangeqlab.github.io/)

[![Advanced Tuning in YinYang EQ, with bass raised, ear gain lowered and treble raised on the frequency graph beside a tone wheel](docs/images/advanced-tuning.jpg)](https://yinyangeq.com/preference-tuning)

## How the design evolved

The [interactive design history](https://yinyangeqlab.github.io/) follows the homepage from an invitation to a playable A/B comparison. It also shows how a screen full of sliders became a tuning wheel, with the exact filters still available. Compare the December 29 [desktop and phone sketches](https://yinyangeqlab.github.io/#concept) with the [homepage](https://yinyangeq.com). The red mountain, blue wave and Sound A and Sound B buttons made it into the player.

| Design question | Implementation | How to check it |
| --- | --- | --- |
| Can I change EQ without losing my place in a song? | [Two synchronized sources and a crossfade](site/components/first-listen/audio.js) | [Repeated presses, slow loading and looping](scripts/checks/application/check_homepage_sample.mjs) |
| What happens when I drag toward “Warm”? | [Wheel position to bass, ear gain and treble](site/lib/tone-map.ts) | [Shared limits in Guided and Advanced](scripts/checks/audio/check_guided_tuning.mjs) |
| What can I hear or see before signing in? | [Public assets](infra/pulumi/public-assets.mjs) | [Signed-out access tests](scripts/checks/access-and-data/check_open_access_identity.mjs) |

## What you can do

A *target* is the overall sound balance an EQ aims for. YinYang EQ fits each target to a measurement of your headphones so you can hear it on them.

**Listen and compare**

- **[Personal](https://yinyangeq.com/listen?mode=personal):** narrow a field of hidden targets down to your favorites.
- **[Blind](https://yinyangeq.com/listen?mode=blind):** choose between two hidden targets. Eligible votes count toward the public rankings.
- **[Open](https://yinyangeq.com/listen?mode=open):** pick any two named targets and listen freely.
- **[A/B EQs](https://yinyangeq.com/eq-compare):** switch between two EQ presets on the same music, with the option to hide which is which.
- **[Shareable shootouts](https://yinyangeq.com/share-shootout):** send friends a blind comparison by link.

**Make your own EQ**

- **[Quick AutoEQ](https://yinyangeq.com/preference-tuning/quick):** generate a preset from a headphone measurement and a target.
- **[Guided Personal EQ](https://yinyangeq.com/preference-tuning/guided):** adjust the sound step by step while you listen.
- **[Advanced Tuning](https://yinyangeq.com/preference-tuning):** shape the full curve and export it.
- **[Graph Viewer](https://yinyangeq.com/graph-viewer):** line up headphone, target and EQ curves on one graph.
- **[Peak & Dip Finder](https://yinyangeq.com/ear-tuning):** practice hearing frequency changes by ear.

**Use it on Android**

- **[YYEQ 5K](https://github.com/yinyangeqlab/yinyang-android/blob/main/FEATURES.md)** controls the original Qudelix 5K over Bluetooth and the 5K Plus over Bluetooth or USB. If a paired export gives you USR and SPK files, load both. On the Plus, SPK can also hold Main EQ bands above ten.
- **[YYEQ PhoneEQ](https://yinyangeq.com/android?tour=phone-eq)** applies EQ to media and games on Android 13 or later. You can create and save presets without a DAC. Playback requires Shizuku.
- **[YYEQ App Manager](https://yinyangeq.com/android#install)** installs and updates both apps on compatible phones. Shizuku is optional for installation.

The three apps share a [separate Android repository](https://github.com/yinyangeqlab/yinyang-android). With Sync enabled, approve each EQ app separately. PhoneEQ can read your saved EQs. YYEQ 5K can also load measurements and save presets with your permission.

## Your privacy

- Music files you choose for listening stay on your device.
- Research participation is optional. The listening and EQ tools work either way. If you agree, eligible Blind votes can affect rankings, and Open results with approved targets can be saved for private research.
- Recorded tuning downloads include the exported file, curve and settings. Only exports for public targets or the flat reference are eligible.
- Completed Guided sessions and EQs saved from Quick AutoEQ or Advanced Tuning can be copied for private research when your agreement covers them. If you agreed before those uses were added, the site asks separately.
- Sharing Personal results, activity monitoring, extra song details and Sync have separate controls. "Enable all" switches on the options shown in the agreement. You can switch off any you don't want, and nothing is saved until you press Confirm.
- [My Data](https://yinyangeq.com/my-data) lets you review your choices, stop taking part and delete earlier submissions.
- Participant data isn't sold or used for advertising.

The [privacy notice](https://yinyangeq.com/privacy) covers what is stored, for how long, and what remains after deletion.

## How the rankings work

Blind tests hide the target names and randomize which one is A or B. In standard tests, voting unlocks after you've heard at least five seconds of the same passage on both sides. Each listener's repeat votes are averaged so that frequent voters don't dominate.

The [rankings](https://yinyangeq.com/shootout?tab=rankings) are exploratory. Places apply only within groups of targets connected by comparisons. They describe the preferences of people who chose to take part, on different headphones and in different conditions. EQ can also change how loud a track seems, even with matched playback gain. [Research protocol](docs/research/RESEARCH_PROTOCOL.md) · [Research questions and analysis plans](docs/research/README.md) · [Participant protections](docs/research/PARTICIPANT_PROTECTIONS.md)

## How it's built

- **App:** TypeScript, React 19 and Next.js 16, built with Vite through vinext. It runs on Cloudflare Workers.
- **Audio:** playback and EQ run in the browser with the Web Audio API. Curve fitting runs in Web Workers. The site offers All-Band Fit and its louder variant in TypeScript, plus PEQdB Standard and PEQdB Precise in WebAssembly. [Fitter benchmark](https://yinyangeq.com/glossary/eq-fitting)
- **Data:** Cloudflare D1 (SQLite), with a Drizzle schema and versioned SQL migrations.
- **Rankings:** a regularized Bradley–Terry model that balances votes by participant.
- **Infrastructure:** Pulumi defines the Workers, database and storage. Rate limits protect the site, and a separate Worker can block traffic if usage passes a set limit.
- **Testing:** `npm run verify` runs the public regression suites covering audio, consent, access, sync and rankings. GitHub Actions runs them on pull requests and on every push to `main`. [Engineering guide](docs/ENGINEERING.md)
- **Releases:** published updates are tagged, with notes on [GitHub Releases](https://github.com/yinyangeqlab/yinyang-eq-lab/releases).

[Architecture](docs/ARCHITECTURE.md) explains how these parts work together.

| Folder | Contents |
| --- | --- |
| [`site/`](site) | Application, API routes, database schema and migrations |
| [`infra/`](infra) | Pulumi program, access gate and cost guard |
| [`scripts/`](scripts) | Build, release and recovery tools, and regression checks |
| [`docs/`](docs/README.md) | Setup, engineering, feature and research documentation |

## Run locally

Use the Node and npm versions pinned in `.nvmrc` and `package.json`.

```sh
npm ci
node scripts/prepare-vote-font.mjs --download
npm run setup:local
npm run dev
```

The font command verifies the Public Sans files used by the dev server. Run `setup:local` only once for a fresh database. On later visits, run `npm run dev` and open the URL it prints, usually `http://localhost:5173`.

The repository doesn't include the hosted music files or target data, so listening comparisons need your own authorized copies. [Local setup](docs/LOCAL_SETUP.md)

## Development

The maintainer sets product direction, designs the interactions, tests by ear and on different devices, and reviews consent, infrastructure and releases. OpenAI Codex and Anthropic Claude wrote most of the code under that direction.

## License and credits

Copyright © 2026 Yin Yang EQ Lab. The original software is licensed under [Apache 2.0](LICENSE). Branding, site copy, screenshots, visual design, music, target curves, measurements and datasets are not covered by that license. Third-party components keep their own licenses, including PEQdB AutoEQ under LGPL-3.0-or-later. [License scope](LICENSE_SCOPE.md) · [Notices](docs/legal/NOTICE) · [Third-party credits](THIRD_PARTY.md)

The music library includes Creative Commons recordings and recordings used with the artist's permission. [Target credits](https://yinyangeq.com/curve-credits) · [Media credits](docs/media/README.md)

## Feedback

[Open an issue](https://github.com/yinyangeqlab/yinyang-eq-lab/issues/new) or [email Yin Yang EQ Lab](mailto:yinyangeqlab@gmail.com). For a bug, include your browser, device, the page and the steps that caused it. Please keep private links, access codes and personal files out of public reports.
