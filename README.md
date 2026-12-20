# YinYang EQ

YinYang EQ is a free, noncommercial browser lab for headphone equalization (EQ). Compare sounds on your own headphones, find targets you prefer, or shape a curve and export an EQ preset. You can also contribute to exploratory research on listening preferences and consistency.

**[Try YinYang EQ](https://yinyangeq.com) · [Help & hotkeys](https://yinyangeq.com/shortcuts) · [Glossary & guides](https://yinyangeq.com/glossary)**

[Website version history](https://yinyangeq.com/version) · [GitHub releases](https://github.com/yinyangeqlab/yinyang-eq-lab/releases)

## Start listening

Try Sound A and Sound B on the [homepage](https://yinyangeq.com), then open [Listen](https://yinyangeq.com/listen) and choose **Personal**, **Blind** or **Open**. Select a measurement for your headphones or in-ear monitors (IEMs) and a track. YinYang EQ fits each target to that measurement. Compare the same passage on both sides, then pick the one you prefer or choose **Unsure / Tie**.

| Listen mode | What you can do |
| --- | --- |
| [Personal](https://yinyangeq.com/listen?mode=personal) | Narrow a field of hidden targets to your favorites, then recheck finalists with different music. Save your progress and return later. |
| [Blind](https://yinyangeq.com/listen?mode=blind) | Compare hidden targets using the Listening Pool or a stereo file from your device. Eligible votes contribute to target rankings. |
| [Open](https://yinyangeq.com/listen?mode=open) | Choose two named targets, including your own curves, and listen freely. |

Open **Library** for the [music library](https://yinyangeq.com/music-library), [leaderboards](https://yinyangeq.com/shootout?tab=rankings) and [target credits](https://yinyangeq.com/curve-credits). Find your results, headphone measurements, targets and saved EQs under [You](https://yinyangeq.com/you).

## Tune and compare EQs

- **[Personal EQ tuning](https://yinyangeq.com/preference-tuning)** lets you start from a reference, adjust the curve while listening and export a target curve or EQ preset.
- **[Guided tuning](https://yinyangeq.com/preference-tuning/guided)** walks you through listening adjustments for your headphones. This tool is experimental.
- **[Compare EQs](https://yinyangeq.com/eq-compare)** lets you compare two presets you supply across a playlist, with randomized A/B assignments for each song. You can start without a headphone measurement. [How it works](docs/guides/BLIND_EQ_COMPARISON.md)
- **[Peak & dip finder](https://yinyangeq.com/ear-tuning)** lets you practice identifying frequency changes by ear.
- **[Shareable shootouts](https://yinyangeq.com/share-shootout)** let you create a blind comparison with two to four eligible targets and share it by link or embed. [How sharing works](docs/guides/SHAREABLE_SHOOTOUTS.md)

YinYang EQ offers fixed-band and movable-band fitters and integrates the open-source PEQdB AutoEQ optimizer. The benchmark compares curve-fit error and peak boost across headphone measurements and filter budgets. [EQ fitter benchmark](https://yinyangeq.com/glossary/eq-fitting) · [Dated per-case scores (CSV)](public/eq-fitting/eq-fitter-web-scores.csv) · [Original scores (CSV)](public/eq-fitting/eq-fitter-scores.csv)

## Android apps

**YYEQ 5K** is the Companion app for the Qudelix 5K and 5K Plus. **YYEQ PhoneEQ** applies parametric EQ to media on Android. Use **YYEQ App Manager** to install and update both apps. [Downloads and setup](https://yinyangeq.com/android) · [Companion trailer](https://yinyangeq.com/android/trailer/portrait) · [Android source and releases](https://github.com/yinyangeqlab/yinyang-android)

## Research and rankings

Controlled Blind tests hide target names and randomize A/B order. Voting unlocks after at least five seconds of the same passage on each side. Eligible ties count as half a preference for each target. The app normalizes source audio and uses shared playback gain and headroom. Applying EQ can still change perceived loudness.

Target rankings use a participant-balanced, regularized Bradley–Terry model. They describe preferences in a self-selected sample under varied listening conditions. Rapid Blind comparisons have no playback minimum and are eligible for the separate Free Listening ranking. [Community Preferences](https://yinyangeq.com/community-preferences) is a separate pilot using eligible shared Personal choices and randomized reference checks. [Research protocol](docs/research/RESEARCH_PROTOCOL.md) · [Research questions and analysis plans](docs/research/README.md) · [Community validation protocol](docs/research/COMMUNITY_VALIDATION_PROTOCOL_2026-10-19.md)

## Participation and privacy

Personal, Blind and Open use a participation agreement. Eligible Blind votes can affect public rankings. Open results with approved targets are available for private research, and Open comparisons involving private targets stay in your browser. Personal results are saved in your browser and can also be shared under the Personal sharing permission. A new agreement includes that permission, which you can turn off in **My data**. Sync, activity monitoring and sharing extra song details have separate controls.

Audio files you select stay on your device during ordinary listening and Sync. Compare EQs keeps your presets and results in the tab. Recorded tuning exports include the downloaded file, curve and tuning settings for private research. Use **My data** to review your choices, withdraw or delete earlier submissions. [Manage your data](https://yinyangeq.com/my-data) · [Privacy notice](https://yinyangeq.com/privacy)

## Run locally

Use the Node and npm versions pinned in `.nvmrc` and `package.json`.

```sh
npm run recovery:environment
npm ci
node scripts/check-live-source.mjs --source-only
npm run setup:local
npm run dev
```

Open the URL printed by the dev server, usually `http://localhost:5173`. Setup creates a fresh local D1 database from the checked-in migrations. The public clone includes application code, music catalog metadata and credential-free deployment configuration. Supply authorized target records and audio files to use target comparisons and play the hosted catalog locally. Public-only builds are for local previews. [Local setup](docs/LOCAL_SETUP.md) · [Build and verification guide](docs/REBUILD.md) · [Documentation index](docs/README.md)

## License and credits

Copyright © 2026 Yin Yang EQ Lab. The original software is licensed under Apache 2.0. Branding, site copy, screenshots, visual design, music, target curves, measurements and datasets are outside that grant. Third-party components and materials retain their own licenses, including PEQdB AutoEQ under LGPL-3.0-or-later. [Apache 2.0 license](LICENSE) · [License scope](LICENSE_SCOPE.md) · [Notices](docs/legal/NOTICE) · [Third-party credits](THIRD_PARTY.md)

Track cards credit the artists and link to available sources and licenses. The library includes Creative Commons recordings and recordings used with the artist’s permission. [Target credits](docs/research/TARGET_INVENTORY.md) · [Permission for Jason J. Chevallier recordings](docs/media/JASON_MUSIC_IMPORT_2026-10-23.md) · [Media credits](docs/media/VIDEOS.md)

Development assisted by OpenAI Codex and Anthropic Claude.

## Feedback

For a bug report, include your browser and device, the page or mode, and the steps that reproduced the issue. Keep private links, access codes and personal files out of public reports. [Open an issue](https://github.com/yinyangeqlab/yinyang-eq-lab/issues/new) · [Email Yin Yang EQ Lab](mailto:yinyangeqlab@gmail.com)
