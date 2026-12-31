# Local PEQdB AutoEQ experiment

The subsequent app integration is documented in [PEQDB_AUTOEQ.md](../../../docs/PEQDB_AUTOEQ.md). The October experiment uses a free overall gain. The website now offers both free-level and fixed-reference methods. References to “current” below describe the software at the date of each experiment.

Local prototype prepared October 27, 2026. No deployment, publication, participant-data access, migration or change to the production fitter. The experiment has a separate Vite entry point; ordinary application pages do not import it.

Baseline: `origin/main`, `a0dad354fc62a5ac2f702b8a6fc8ee71348cc73a`, containing update124 implementation `8c36be0aa4352f668f6cfbb351bc187713042191`. Its immutable live snapshot passed all 2,771 file checks before work began.

## Run locally

Use the project’s pinned Node 26.12.0 / npm 12.2.1 toolchain and existing locked dependencies. Install Emscripten **4.0.14** in a directory outside Git. Keep downloaded engine source and curves outside Git as well.

```sh
python3 scripts/experiments/autoeq/prepare.py \
  --inputs /tmp/peqdb-wasm-inputs/data \
  --emsdk /tmp/peqdb-wasm-inputs/emsdk \
  --gpl /path/to/complete/GPLv3-license.txt
node node_modules/vite/bin/vite.js --config scripts/experiments/autoeq/vite.config.ts
```

Open http://127.0.0.1:5199/. This loopback-only lab needs no account and does not use the application's gate or database. Downloaded fixtures and compiled artifacts are ignored under `artifacts/autoeq-lab/`; do not copy them into the production asset directory. No dependency or production bundle change was needed.

The page calculates four presets on demand: current shootout, current precise/close export, unsmoothed PEQdB and adaptive PEQdB. Each uses ten bands. It offers response plots, JSON results, APO-style preset exports and randomized A/B playback of one local music passage. Playback uses our existing IIR coefficient and offline RMS/headroom code, including shelf Q. Music stays in memory. Playback stops when the tab is hidden or the comparison is replaced.

The engine initializes in a dedicated worker only after Calculate. Each request has a 20-second timeout. The worker is terminated after 30 seconds idle and recreated on the next request, releasing its WASM heap. No fitting occurs during continuous playback. The expensive four-way scoring and cross-rate headroom work belongs to this comparison lab, not to a single production fit.

## Pinned inputs and modifications

- PEQdB `autoeq-c`: `fdc0db772164387c2df8739742594197c6851fc3`. Every downloaded source file is verified against its Git blob SHA.
- Six public oratory1990 measurements from our existing AutoEq catalog: HD 600, HD 650, AKG K371, Blessing 2, Salnotes Zero and Chu. GRAS over-ear measurements use Harman over-ear 2018; GRAS in-ear measurements use Harman in-ear 2019. Exact measurement and target blob SHAs are recorded by `prepare.py` and in the ignored build receipt. These six examples are not a representative validation of every headphone or rig.
- The source helper `exp10` is renamed to avoid a libc symbol collision. Optimizer debug printing is disabled. The fitting algorithm is otherwise unchanged.
- Separate ES module and SIMD WASM, with Emscripten `-O3 -ffast-math`, 1 MiB stack and growing linear memory. Generated JS: 8,352 bytes; WASM: 26,548 bytes. License/source downloads are additional optional downloads, not startup assets.

## Measurement results

At 48 kHz, response-shape RMS error against the original unsmoothed correction:

| Headphone | Current shootout, 20 Hz–8 kHz | PEQdB unsmoothed, 20 Hz–8 kHz |
| --- | ---: | ---: |
| Sennheiser HD 600 | 0.455 dB | 0.239 dB |
| Sennheiser HD 650 | 0.403 dB | 0.195 dB |
| AKG K371 | 0.360 dB | 0.166 dB |
| Moondrop Blessing 2 | 0.419 dB | 0.187 dB |
| 7Hz Salnotes Zero | 0.330 dB | 0.066 dB |
| Moondrop Chu | 0.365 dB | 0.079 dB |

Evaluation uses an independent 2,049-point logarithmic 20 Hz–20 kHz grid, with separate 8 kHz and 16 kHz ceilings. A constant residual offset is removed for every solver, so level/normalization conventions do not decide the result. No private target seeds are used. PEQdB runs 3,000 iterations with its default shelf/peak constraints; our fitters retain their existing constraints and smoothing. This tests the engines as configured, not identical mathematical search spaces. At 44.1 and 96 kHz, our existing filters retain their actual 48 kHz fitting assumption and are evaluated at playback rate; PEQdB fits at the requested rate.

PEQdB unsmoothed improved both reported errors for all six examples at all three rates. At 48 kHz its response differed from our shootout by about 0.32–0.44 dB RMS through 8 kHz after removing constant level. This is a numerical result, not a listening threshold or proof of audible preference. No physical listening trial was performed. Adaptive smoothing changes the objective and often raises error against raw treble measurements; do not select its defaults solely from these RMS scores. Existing precise export is also reported separately.

Desktop Chromium warm WASM fits were approximately 40–46 ms, with an initial fit around 70 ms; our current shootout was about 5–7 ms warm. WASM linear memory was 17.06 MiB, unchanged after 50 repeated fits; this excludes JavaScript, browser and audio-buffer overhead. A six-headphone comparison batch took about 3.4–3.9 seconds including four presets, evaluation and headroom checks. Ordinary desktop batches produced no main-thread long tasks over 50 ms. These are local development timings, not hosted/mobile guarantees.

A six-times CPU-throttled **page** test recorded one 83 ms main-thread task and a maximum timer gap of 154 ms. DevTools page throttling did not comparably slow the dedicated WASM worker; its timings must not be presented as six-times-slower-device performance. Physical mobile, Firefox and Safari/iOS remain unverified.

## Verification

```sh
node scripts/experiments/autoeq/check-engine.mjs
AUTOEQ_PLAYWRIGHT=/absolute/path/to/playwright/index.mjs node scripts/experiments/autoeq/check-browser.mjs
node node_modules/typescript/bin/tsc --project site/tsconfig.json --noEmit --incremental false
node node_modules/eslint/bin/eslint.js --config scripts/eslint.config.mjs scripts/experiments/autoeq --max-warnings 0
node node_modules/vite/bin/vite.js build --config scripts/experiments/autoeq/vite.config.ts
node scripts/checks/application/check_blind_eq.mjs
node scripts/checks/application/check_blind_eq_workflow.mjs
```

The engine checks execute real WASM: invalid-input/configuration rejection, flat curves in all three smoothing modes, deterministic output and stable memory over 50 fits. Browser checks execute all four fitters on six real curves at three rates, lazy loading, finite output/headroom, responsive main thread, actual offline audio rendering/A/B switching, desktop/360px layout, dark native select surfaces and keyboard focus. Native popup pixel rendering is not certified by the headless screenshot. Idle disposal and successful reload are checked. Existing 85 DSP/session tests and 37 actual workflow checks pass. Evidence and raw numerical results remain ignored in `artifacts/autoeq-lab/review/`.

## Licensing and future adoption

The engine is LGPL-3.0-or-later, copyright 2026 PEQdB Inc. Our application remains under its existing license. The local page provides LGPLv3, GPLv3 and a source archive containing the exact engine source, modifications, build recipe and application code needed to rebuild this lab. Generated license/source archives stay outside Git. `createEngine()` takes a module URL, and the engine files are separate and replaceable; the source package supports rebuilding with a compatible replacement.

Before any public release, review the complete delivered package for LGPLv3 section 4, source availability, notices and practical recombination/replacement; separation by itself does not establish compliance. A link to unmodified upstream is insufficient for our modified build. Relevant primary sources: https://www.gnu.org/licenses/lgpl-3.0.html and https://www.gnu.org/licenses/gpl-faq.en.html#LGPLStaticVsDynamic.

Adopt the unsmoothed solver first only after owner review and broader measurement/browser checks. Keep correction limits, normalization, sample-rate handling, headroom, fallback/cancellation and engine-version provenance explicit. Changing official listening filters can affect research comparability even when scoring formulas remain unchanged. Adaptive smoothing is a separate policy decision. A production integration, commit, push and deployment are separate later steps.

## November 25, 2026 web fitter benchmark

The ranked snapshot compares 14 browser-based tools on seven identical measurement–target pairs at 48 kHz. The four requested budgets are 10, 15, 20 and 30 filters. Each ranked median uses all seven pairs for that budget, and each tool uses the supported budgets below. Several websites share CrinGraph/Squiglink code. They are distinct hosted tools with some identical defaults and outputs. Equal scores share a rank. The per-case CSV records active filters so an unused slot never appears as a fitted band. The original two-budget scores are retained as a historical record. [Ranked snapshot CSV](../../../public/eq-fitting/eq-fitter-web-scores.csv) · [Original CSV](../../../public/eq-fitting/eq-fitter-scores.csv)

On November 27 we ran the shipped Joint Fit 20 implementation (`yinyang-joint-fit-v1`, added in update226) on all seven pairs using the same evaluation grid and level offset. The seven additional rows have their own date in the CSV. The original captured scores reproduce byte for byte when the Joint Fit flag is omitted.

We then scored the 10-, 15- and 30-band versions (`yinyang-joint-fit-band-limits-v1`) on the same seven pairs. The 10-band optimizer gives 5–10 kHz more weight when placing its limited filters. The 15- and 30-band optimizers refine all filters together, starting from smaller fits and separate layouts. The added options share the display name All-Band Fit. The scorer retains the original CSV names and results, including the existing 20-band rows.

The six oratory1990 measurements and Harman targets use the Git blobs in `prepare.py` and the catalog. For the Samsung EO-IA500 with stock tips, the measurement and Harman IE 2019 are the Studio exports. Their SHA-256 hashes are `415599898d3bab4449ed6f1520a6db823e3b3ecc1ce3ab5d825933112741d58a` and `a9d9663666159620c4ae4a921f31471b1a0d687d93c025b0e9ea6e3bb2ea9044`. The similarly named AutoEq Harman 2019 target is a distinct input file.

| Tool or mode | Budgets tested | Build and settings |
| --- | --- | --- |
| YinYang EQ | 10, 15, 20, 30 | Export runner at `8dd52f8`, verified identical to the deployed update218 fitter files. Fixed Bands, Movable Bands, PEQdB Unsmoothed and Smoothed. PEQdB runs 3,000 steps with a fixed 1 kHz export reference. |
| [PEQdB Studio](https://peqdb.com/studio/) | 10, 15, 20 | Captured `index-CmzEZqn4.js` Standard and Precise solver at 100 steps with free overall gain. The menu in that build offers 5, 10, 15 and 20. The snapshot scores solver output on all seven fixtures. |
| [Super* Review Squiglink](https://squig.link/) | 10, 15, 20 | Automatic preset with 20–6,000 Hz filter centers, plus its 20–20,000 Hz configuration. Bell filters, ±40 dB gain, Q 0.1–10 and 60-phon graph normalization. |
| [Hangout Audio](https://eq.hangout.audio/) | 10, 15, 20 | Advanced Auto EQ defaults. 20–15,000 Hz centers, ±12 dB gain, Q 0.5–2 and 0-phon graph normalization. |
| [AutoEq.app](https://autoeq.app/) | 10, 15, 20, 30 | Custom Parametric EQ sent to the live /equalize endpoint. Fixed shelves at 105 Hz and 10 kHz with Q 0.7, additional bells to reach each budget, 10 kHz optimization ceiling and 0.5 s optimizer limit. Imported targets used zero added bass and treble boost and zero tilt. The timed endpoint may return different fits on repeat calls. |
| [modernGraphTool](https://potatosalad775.github.io/modernGraphTool/docs/features/autoeq-benchmarks/) | 10, 15, 20, 30 | v2.3.6, source `c47101a861d4969c30306732f5faa41e38a47f76`, turboEQ 0.3.1 verified against its lockfile. Exact match and Treble-safe, two movable shelves included in each budget, 20–15,000 Hz requested centers, gain ±12 dB, bell Q 0.5–2, 1/48-octave preprocessing and 500 Hz normalization. Treble-safe applies its internal 10 kHz center ceiling. |
| [Tryptify](https://tryptify.com/autoeq) | 10, 20 | November 25 browser engine, Peaking and Shelf ends, smoothing Off and 16 kHz fitting limit. The live page offers 5, 8, 10, 16, 20 and 31 bands. The captured engine accepts the shared custom targets and its native matched-Z coefficients are evaluated at 48 kHz. |
| [CurveLab](https://curvelab.fit/generator/) | 10 | November 25 generator, its maximum 10 bands, default ±6 dB per band and 1/12-octave measurement smoothing. Both curves use the app’s 1 kHz alignment. |
| [Audio Discourse](https://iems.audiodiscourse.com/), [Bedrock Reviews](https://bedrock.squig.link/), [HiFiEndgame](https://graphs.hifiendgame.com/), [Boizoff](https://boizoff.squig.link/headphones/) | 10, 15, 20 each | November 25 graph tools. Same 20–15,000 Hz center range, ±12 dB gain, Q 0.5–2 and 60-phon normalization. |
| [Unheard Lab](https://sai.squig.link/) | 10, 15, 20 | November 25 graph tool, 20–15,000 Hz centers, ±12 dB gain, Q 0.5–3 and 85-phon normalization. |
| [CSI-Zone](https://csi-zone.squig.link/) | 10, 15, 20 | November 25 graph tool, automatic preset and the same settings as Super* Review’s 6 kHz configuration. |

RootlessJamesDSP and Quve are Android DSP applications. Poweramp Equalizer’s AutoEq feature installs or imports presets. Loundess PEQ, a RootlessJamesDSP fork, adds the Squig AutoEQ optimizer. We replayed that fork’s Kotlin fitter at `a89c5a6f37536613febe9e04873617235e205109` with the shared curves, 500 Hz normalization, its default 30 Hz–6 kHz matching range and all four filter caps. It returned the same fits at every cap, with a median of three active filters. Its 28 Android results are in the CSV and are ranked with the other tools. The replay covered the JVM fitter and its response calculator. [RootlessJamesDSP](https://github.com/timschneeb/RootlessJamesDSP) · [Loundess PEQ fork](https://github.com/evoeram/Loundess-PEQ-RootlessJamesDSP/tree/a89c5a6f37536613febe9e04873617235e205109) · [Quve](https://github.com/nanbeimerco/Quve) · [Poweramp Equalizer](https://forum.powerampapp.com/files/file/84-powerampequalizer-build-963-uniapk/?changelog=27)

The captured graph engines ran locally on each site’s 1/48-octave input grid with site normalization. The benchmark uses the original 384-point logarithmic evaluation grid from 20 Hz to 20 kHz. At each sample the error is post-EQ measurement minus target. A single mean residual is removed over the full grid for the original RMS ranges. For the separate 30 Hz–6 kHz RMS score, only samples within that range contribute to the mean residual and RMS. Peak boost is the largest positive combined response on the full grid before preamp attenuation. P95 error is the nearest-rank 95th percentile of the absolute residual. Worst error is its maximum. The no-EQ reference reproduces all five original RMS ranges for all seven measurements to CSV precision.

| Captured asset | SHA-256 |
| --- | --- |
| YinYang `autoeq-wasm.wasm` | `5e241beb0f382b80ca868f8e932bdff8033ea326878d34812add6f53eab461a8` |
| Studio `index-CmzEZqn4.js` | `93dcaf1d0e79e0c948c51d4bc4aaa62eefd2e929755b7b6299d4fbaea3c199c3` |
| Super* Review and CSI-Zone `equalizer.js` | `a8e630acee49b02355bfc794d7cb306ce47d7bdd6f9bf0c70042f9aef1fac124` |
| Hangout Audio, Audio Discourse, Bedrock Reviews and HiFiEndgame `equalizer.js` | `c261f39fb31c34af5f270bf3080c7529194b709ed5ef3763a01b2261d36cd4ce` |
| Boizoff `equalizer.js` | `a896360bbaae292303c4d1b6581e73df9b396c5e11ebd92935a8bcc5b4131aae` |
| Unheard Lab `equalizer.js` | `798025ba9d377ed95642e2f28233cc37017b156e60310c891d1428f349c1767d` |
| AutoEq.app `main.3996d468.js` | `449a15ea71fd30c0e78bca463db3ddc9bde185712704f2169256cdda08c09a3f` |
| modernGraphTool’s turboEQ package 0.3.1 | `5bb99341def0f011868efea293e24e89b0040a530d267cb60c54dc313abf6317` |
| Tryptify `autoeq-engine.js` | `b4a71270b9a16df7dc797b39c444bfb5ad661e88c445c6705b2df49ef16902d6` |
| CurveLab `219-8a82911d4218dd8f.js` | `857c3e9dfa7f6b29f9059298f481df93f7c8156bdd71705f446d777ca6c39d17` |

To rescore the snapshot, keep curves and preset captures outside Git. The input directory contains `fixtures.json` for the six oratory1990 fixture objects and `studio-fixture.json` for the one Studio fixture. Each uses `name`, `points` and `target`. Capture filenames, including `loundess-peq-fits.json`, are listed in `score-web-fitters.ts`. Each capture row contains `name`, `bands` and `filters`, with each filter specifying `type` (`PK`, `LSQ`, `HSQ`), `hz`, `gain` and `q`. For the Tryptify rows, `nativeCoefficients` contains `[b0, b1, b2, a1, a2]` for each filter.

```sh
node_modules/.bin/esbuild scripts/experiments/autoeq/score-web-fitters.ts \
  --bundle --platform=node --format=esm --outfile=/tmp/score-web-fitters.mjs
node /tmp/score-web-fitters.mjs /path/to/captures /tmp/eq-fitter-web-scores.csv /tmp/eq-fitter-rankings.json --five-band-date 2026-12-22 --joint-fit-date 2026-12-23
cmp /tmp/eq-fitter-web-scores.csv public/eq-fitting/eq-fitter-web-scores.csv
cmp /tmp/eq-fitter-rankings.json site/data/eq-fitter-rankings.json
```

Leave out both dates to reproduce the November rows of the other fitters alone. With `--five-band-date`, the input directory also needs `loundess-meow-fits.json` and a `-five-fits.json` file for each capture. `--joint-fit-date` adds All-Band Fit and its louder version, fitted with the current code.

## December 23, 2026 loudness column

`loudness_below_clipping_db` is how much quieter typical music gets with the EQ set as loud as its boosts allow without clipping: the loudness change of the filters over `site/lib/music-spectrum.ts`, minus the highest point of their combined response from 0.1 Hz to 24 kHz. Boost outside 20 Hz to 20 kHz counts because it still clips. An overall gain cancels out, so tools that save different preamps compare fairly. It never ranks a fit. It was added from the saved captures without fitting any other tool again, and every earlier column of their rows stayed the same byte for byte. The 600-measurement sample has the same figure from its saved fits. The full headphone catalog keeps scores only, so it has no loudness figure.

`site/lib/music-spectrum.ts` is the average spectrum of the site’s recordings after each is brought to the same loudness, weighted as in ITU-R BS.1770. `scripts/prepare-music-spectrum.mjs` makes it from the packaged recordings.

## December 23, 2026 Louder

`YinYang All-Band Fit (louder)` (`yinyang-louder-fit-v1`, `site/lib/louder-fit.ts`) starts from the finished All-Band Fit. It lowers the highest point the target may reach until the weighted distance given up is 0.6 dB, then refines the same filters against that target, with every frequency from 0.1 Hz to just under half the sample rate held to that ceiling. A boost is never held below 0 dB, because that would win nothing at that fit's level. When the ceiling would fall below 0 dB, Louder also fits the pair again from new starting filters at a higher overall level. Each step has to be at least 0.5 dB louder than the one before it, or Louder keeps the earlier one, starting from the All-Band Fit itself. The refit may also cost no more than 0.3 dB of RMS for each dB it adds.

The budget and the refit's limit were chosen on 240 pairs. These are 1,200 separate ones at 48 kHz: the 600 Studio measurements in full mode, and 600 catalog pairs with headroom mode wherever the site uses it. Loudness is `loudness_below_clipping_db`. RMS is from 20 Hz to 20 kHz.

| Pairs | Bands | Loudness, All-Band | Loudness, Louder | Median gain | RMS, All-Band | RMS, Louder | Unchanged | Quieter |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 600 Studio | 5 | −7.5 dB | −4.5 dB | 2.7 dB | 0.76 dB | 1.01 dB | 6 | 0 |
| 600 Studio | 10 | −8.1 dB | −4.3 dB | 3.4 dB | 0.32 dB | 0.78 dB | 3 | 0 |
| 600 Studio | 20 | −8.6 dB | −4.2 dB | 3.8 dB | 0.04 dB | 0.70 dB | 0 | 0 |
| 600 catalog | 5 | −7.2 dB | −4.4 dB | 2.5 dB | 0.91 dB | 1.13 dB | 9 | 0 |
| 600 catalog | 10 | −7.3 dB | −4.3 dB | 3.0 dB | 0.42 dB | 0.81 dB | 3 | 0 |
| 600 catalog | 20 | −7.7 dB | −4.2 dB | 3.4 dB | 0.08 dB | 0.71 dB | 6 | 0 |

- **Seven ranked pairs.** Louder was added at all five band limits, where it has the highest median loudness of every setup. All 750 earlier rows stayed the same byte for byte.
- **600 Studio measurements.** Louder was added at 5 and 10 bands, where it's also the loudest. At 10 bands the next is Tryptify Shelf ends at −5.9 dB.
- **Full catalog.** Louder hasn't been run on it.

## December 23, 2026 All-Band Fit, version 2

The fitter scores 20 Hz to 20 kHz. Outside that range nothing held it back, so a wide shelf could keep climbing below 20 Hz. One Sennheiser HD 600 measurement fitted to Harman over-ear 2018 with 20 bands reached 6 dB at 20 Hz and 16 dB at 1 Hz, so its export needed an 18 dB preamp. Version 2 needs 8.2 dB for the same pair, and both follow the target within 0.03 dB.

Version 2 (`yinyang-joint-fit-v2`, `-five-band-v2`, `-band-limits-v2`) starts from the version 1 fit and wins back volume in two ways. Every other fit has the same filters as version 1. Installed phone apps keep version 1.

1. **Shelves that both cut.** Version 1 leaves the overall level free, so a low shelf and a high shelf could both cut and leave the whole EQ below 0 dB. One fit sat 14 dB down at every frequency. Exports never use a preamp above 0 dB, so that volume was lost. A high shelf that cuts has exactly the shape of a low shelf that boosts, with the same frequency, Q and gain, at another overall level. Version 2 rewrites one shelf that way, which raises the EQ and changes nothing else. Headroom mode does this too. Its sound and its version name are unchanged.
2. **Boost outside 20 Hz to 20 kHz.** If the EQ reaches more than 1 dB higher outside that range than inside it, version 2 refines the fit once more with everything outside held to the audible peak. It keeps the result if it saves at least 1 dB of preamp and costs no more than 0.02 dB of RMS for each dB saved. If that costs too much, it tries holding the boost a quarter, half and three quarters of the way back up, and keeps the first that passes. The refined fit also has to win volume in the download, which leaves room for the highest boost at 44.1, 48 and 96 kHz.

The rules were chosen on the same 240 pairs. This compares version 2 with version 1 on the 1,200 separate ones, at 48 kHz, with headroom mode wherever the site uses it. The first results on these pairs led to two changes: the partial trims, and the check at every sample rate. RMS is from 20 Hz to 20 kHz. Louder is the loudness change in the file the site exports.

| Pairs | Bands | Fits that change | RMS, median change | RMS, largest increase | Louder, median | Louder, most |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 600 Studio | 5 | 34 | +0.004 dB | +0.123 dB | 1.3 dB | 10.9 dB |
| 600 Studio | 10 | 105 | +0.008 dB | +0.100 dB | 2.8 dB | 14.8 dB |
| 600 Studio | 20 | 153 | +0.003 dB | +0.123 dB | 2.7 dB | 13.3 dB |
| 600 catalog | 5 | 33 | +0.001 dB | +0.132 dB | 1.2 dB | 10.7 dB |
| 600 catalog | 10 | 82 | +0.001 dB | +0.121 dB | 2.9 dB | 11.8 dB |
| 240 catalog | 15 | 31 | 0.000 dB | +0.037 dB | 2.4 dB | 8.5 dB |
| 600 catalog | 20 | 91 | 0.000 dB | +0.034 dB | 2.8 dB | 11.0 dB |
| 240 catalog | 30 | 35 | 0.000 dB | +0.010 dB | 2.8 dB | 6.4 dB |

No download comes out more than 0.1 dB quieter.

- **Seven ranked pairs.** All 35 All-Band Fit rows were fitted again. Two changed. The median errors moved by 0.003 dB or less, and no rank moved.
- **600 Studio measurements.** All-Band Fit was fitted again at 5 and 10 bands. The other tools keep their saved fits.
- **Full catalog and the check on 600 separate pairs.** Their published All-Band Fit scores are version 1. The table above shows the size of the difference.

## December 22, 2026 five-band benchmark

All 24 configurations from the 15 tools ran at 5 bands on the same seven pairs, with the same evaluation grid and level offset. No tool had to be left out. The added CSV rows carry their own date, and the November rows are unchanged byte for byte.

- **Web tools** ran from the November captures listed above. Their existing budgets were rerun first and reproduced, except one CurveLab fit, whose optimizer uses unseeded random numbers. AutoEq.app fits on its own server, so its 5-band fits came from the live endpoint, which still served the same application file.
- **MEOW** is the Measurement, Equalization & Optimization Wizard in the same Loundess PEQ source. It records a sweep through a microphone and then fits an EQ. Only the fitting step was replayed, at its default 20 Hz–20 kHz range and all five caps. It is ranked as its own configuration.
- **All-Band Fit, Sequential Fit and Preset Frequencies** use separate 5-band algorithms (`yinyang-joint-fit-five-band-v1` at the time, `yinyang-precise-five-band-v1`, `yinyang-standard-five-band-v1`). Their weights were chosen on 240 catalog pairs that exclude the seven ranked pairs. Preset Frequencies keeps its centers at 40, 159, 632, 2,518 and 10,024 Hz.
- **PEQdB Unsmoothed and Smoothed** use the unchanged engine at 5 bands.

The website has since stopped offering Sequential Fit and Preset Frequencies. The CSV and JSON files keep their scores as YinYang Movable Bands and YinYang Fixed Bands, and the page leaves them out of its tables.

A low shelf boost and a high shelf cut with the same center and Q have the same shape once the overall level is free. The 5-band search places low shelves below 1 kHz and high shelves above it, so rounding can't pick between the two and the reported peak boost keeps the conventional level.

### Headphone catalog

Our five catalog fitters ran at 5 bands on all 7,605 catalog pairs. The original inputs were not kept, so they were rebuilt from the checksum-verified source curves. Refitting the saved 10-band Preset Frequencies case for every pair reproduced its score within 0.002 dB, with a median difference of 0.00001 dB. The AKG K52 replay uses a +0.3 dB peak at 2.5 kHz with Q 0.9 for its mids adjustment, because that reproduces its saved scores. PEQdB fell back on 15 of the 15,210 added PEQdB fits. Each is marked in its case file.

Squig Live and MEOW ran at a 5-filter cap on the same 7,560 pairs as their earlier caps.

### PEQdB Studio measurements

The catalog also covers 12,760 measurements from PEQdB Studio, for 20,365 pairs in total. The November and 5-band scores for the original 7,605 pairs are unchanged.

- **Selection.** The saved Studio snapshot holds 13,994 measurements. We left out 1,215 already in the catalog (within 0.3 dB RMS of the same reviewer's curve from 30 Hz to 10 kHz, after removing the average level), 18 repeats within Studio and one flat curve. That leaves 9,253 in-ear and 3,507 over-ear.
- **Targets.** Studio lists the reviewer but not the measurement rig. In-ear pairs use Harman in-ear 2019 and over-ear pairs use Harman over-ear 2018. Every fitter gets the same curve and target, so the comparison is fair, but these scores don't show whether that target suits the rig.
- **Fitters.** All five catalog fitters ran at 5, 10, 15, 20 and 30 bands and 48 kHz: 319,000 fits, with no failures. PEQdB fell back on 233 fits across 106 measurements. Each is marked in its case file.
- **Squig Live and MEOW** ran at the same five caps. Their rows follow the original rows in `squig-live-vs-meow-scores.csv`, and the page shows the combined 20,320 pairs. At every cap, neither returned any filters for 1,997 pairs, and Squig Live returned none for 2,979 in all. These rows count with the error before EQ. Whether the app does the same was not tested.
- **Mixed versions.** The original pairs keep their saved 10–30 band scores. Refitting 96 of them with the current code gave a median RMS difference of 0.0001 dB at 10 bands and 0.002 dB at 20 bands for All-Band Fit. Single 10-band pairs moved by up to 0.63 dB in either direction, because a faster search can settle on a different solution.
- **Not rerun.** The adaptive low-boost prototype stays on its original 7,560 pairs, because its code wasn't kept.

Only names, reviewers, targets and scores are published. The curves are not.

#### Other tools on 600 Studio measurements

The same eleven web configurations as the check below ran on 600 randomly chosen Studio measurements (seed 20261222; 426 in-ear, 174 over-ear) at 5 and 10 bands. Every configuration returned a fit for all 600. Our five catalog fitters ran on the same inputs, with the same scoring. Scores are medians in dB. "Best other" takes the lowest of the eleven separately for each measure. All-Band Fit is version 2. All medians are in `site/data/eq-fitter-studio-sample.json`.

| Measure | All-Band, 5 bands | Best other, 5 bands | All-Band, 10 bands | Best other, 10 bands |
| --- | ---: | ---: | ---: | ---: |
| RMS to 10 kHz | 0.503 | 0.783 | 0.228 | 0.257 |
| RMS to 20 kHz | 0.756 | 1.284 | 0.321 | 0.757 |
| RMS 10–20 kHz | 1.638 | 2.163 | 0.577 | 1.296 |
| RMS 5–10 kHz | 0.928 | 1.619 | 0.255 | 0.391 |
| RMS 20–200 Hz | 0.165 | 0.171 | 0.104 | 0.079 |
| RMS 30 Hz–6 kHz | 0.427 | 0.473 | 0.212 | 0.141 |
| 95th percentile | 1.608 | 2.557 | 0.662 | 0.834 |
| Worst error | 3.977 | 5.773 | 1.643 | 3.809 |
| Peak boost | 6.125 | 5.406 | 6.138 | 3.785 |

At 10 bands, modernGraphTool Treble-safe had the lowest bass and 30 Hz–6 kHz error. The seven-pair ranking of all 15 tools is unchanged.

### Check on 600 separate pairs

These catalog pairs were not used for tuning or ranking. Eleven web configurations ran locally on all of them: both PEQdB Studio modes, both modernGraphTool modes, both Tryptify modes, Squiglink to 20 kHz, Hangout Audio, Unheard Lab, Audio Discourse and CurveLab. AutoEq.app was left out to avoid sending 600 requests to its server. The remaining graph tools use the same or closely related code. Scores are medians in dB. "Best other" takes the lowest of the eleven separately for each measure.

| Measure | All-Band | Sequential | Preset | Best other |
| --- | ---: | ---: | ---: | ---: |
| RMS to 10 kHz | 0.555 | 0.622 | 1.261 | 0.831 |
| RMS to 20 kHz | 0.873 | 0.942 | 1.875 | 1.325 |
| RMS 10–20 kHz | 1.984 | 2.180 | 4.259 | 2.524 |
| RMS 5–10 kHz | 1.022 | 1.245 | 2.554 | 1.745 |
| RMS 20–200 Hz | 0.171 | 0.216 | 0.243 | 0.207 |
| RMS 30 Hz–6 kHz | 0.464 | 0.505 | 1.004 | 0.528 |
| 95th percentile | 1.842 | 2.007 | 4.257 | 2.690 |
| Worst error | 4.711 | 4.988 | 9.105 | 6.171 |
| Peak boost | 5.831 | 6.416 | 5.875 | 5.552 |
