# Community Preferences validation study: draft for independent review

**Status: draft revision 3, not registered.** Written December 11, 2026 and revised twice the same day for Codex's independent review: revision 2 answered `docs/reviews/2026-12-11-codex-research-methodology-review.md`, revision 3 answers `docs/reviews/2026-12-11-codex-research-methodology-r2-review.md` (what changed: section 13). It authorizes no recruitment, collection, analysis of participant data or publication. Public Community numerical results stay disabled. Nothing here changes the live method (`uniform-reference-fixed10-v2`) or the [v1 protocol](COMMUNITY_VALIDATION_PROTOCOL_2026-10-19.md) and [v2 plan with Amendment 1](COMMUNITY_VALIDATION_PROTOCOL_V2_2026-12-04.md). It proposes how the v1 protocol's five release requirements could be met. **Synthetic tests can't meet any of these gates.** The checks in this change only show that code computes the registered estimators correctly on synthetic data.

**Two separate decisions.** Whether the website code in this change is ready to ship (it changes only private reports, the private activity panel and checks; public results stay off) is one decision. Whether the science supports publishing Community numbers is a different one, and the answer today is no: every gate in section 10 is open. Shipping the code does not move any gate.

**What the owner has to decide.** This draft recommends but does not choose: the agreement margin δ, the acceptable missingness tipping point θ*, the study option (A, B or C, section 11), publication thresholds and minimum evidence, and the remaining items in section 12. Every number below that depends on one of these is labelled a planning value.

## 1. What the study has to show

The pilot reports, for each frozen catalog (month × listener headphone type × listener rig), each curve's average account preference against a uniform mix of the other curves. It uses complete ten-answer blocks from self-selected, opted-in accounts. Before any public number, we need evidence that:

1. those numbers agree with what an independently recruited, randomized set of listeners prefers under controlled exposure (requirements 1 and 2)
2. the uncertainty we would publish actually covers held-out responses, and the coarse ordering is stable (requirement 3)
3. what we publish can't identify or single out anyone, including by comparing releases (requirement 4)
4. consent, deletion, identity and operational controls hold for the real proposed response (requirement 5)

## 2. Hypotheses (fixed before any data)

- **H1, agreement (primary).** For each of the K = 4 curves, arm R's estimate (the registered pilot estimator) and arm V's estimate (section 3) differ by less than δ. Tested as simultaneous equivalence: the simultaneous 90% max-t interval of R − V lies inside ±δ for every curve (section 6). δ = 0.10 is a planning value; δ is an owner decision (section 12) fixed before enrolment.
- **H2, discrepancy check (descriptive, not a test of calibration).** For every curve, arm R's registered simultaneous 95% Hoeffding interval and arm V's estimate are reported side by side, with the curves where V's point estimate falls outside R's interval. At 550 complete reference blocks the Hoeffding radius is already about 0.136, so whenever H1 passes at δ = 0.10, V's estimate lies inside R's interval in ordinary cases: H2 adds almost no independent safeguard on the passing path. It is reported, never used as evidence that the published intervals are calibrated. Calibration evidence comes only from the held-out confirmation in section 7.
- **H3, stability (secondary).** Coarse tiers (section 8.2) built by the frozen rule are the same on both tracks and in at least the frozen share of listener bootstrap resamples. Stability says nothing about coverage.
- **Removed in revision 2:** r1's H4 (Other-type share of mixed pairs). The study catalog has one listener type, so it has no mixed pairs. Secondary B on live data stays a private descriptive diagnostic.
- **Exploratory, no hypothesis:** near-tie discrimination, intransitive cycles, position and fatigue effects, time effects.

## 3. Design

### Catalog and tracks (frozen)

- **Curves.** K = 4 approved curves of one listener type, frozen before recruitment: two clearly different curves plus a near-duplicate pair (for example the same curve with a ±0.5 dB shelf). Catalog IDs and context hashes recorded as in the pilot. No curve owned by the owner or the test account.
- **Tracks.** Two Listening Pool recordings with fingerprints frozen in the study catalog, differing in genre and dynamic range. Phase 1 recording checks apply: a fingerprint change withholds the affected sessions.

### Measurement and fit

The live reference screen will not start without a selected measurement (`site/app/community-preferences/page.tsx:64–65,115–117`: `runStart` returns when none is chosen, and the setup fingerprint is computed from the measurement's points). Revision 2 said listeners without a measurement are kept, which the screen does not allow. Revision 3:

- **Eligibility requires a measurement**: either the listener's own uploaded measurement, or a **database measurement** of their headphone model chosen from the site's index. Both go through the same screen, the same standard fit and the same setup fingerprint. The study records which kind it was (`individual` or `database`) before the first trial.
- **Listeners with no usable measurement** (headphone not in the index and no upload) are not eligible. They are counted at screening by headphone type, never randomized, and the limits text says the result does not cover them. A separate stimulus for them (for example an unfitted, level-matched version) would be a different estimand with its own design; it is not part of this study.
- **One estimand.** Both arms use the same standard fit, so they differ only in sampling design. Measurement kind is a pre-randomization stratum, reported separately and used in a pre-declared sensitivity analysis; it is never a reason to drop listeners.

### Repeated fits (registered requirement 1)

The v1 protocol requires "repeated fits". Revision 3 defines it concretely, separate from H1:

- **What.** After the main block, listeners who agree are offered one **fit-repeat block**: 12 presentations, each pairing one study curve fitted twice for that listener (the standard fit, and a refit from the same measurement with the alternative fitter setting recorded in the catalog), 3 per curve, on random tracks and sides. The quantity, per curve, is the share of answers that prefer the standard fit; 0.5 means the two fits are indistinguishable to that listener.
- **Minimum evidence.** It is reported only if at least 150 listeners complete it, with a listener-level 95% interval; with fewer, the study reports "repeated-fit sensitivity not established" and G1 stays open on that requirement. With 150 listeners the half-width is at most about ±0.08 (listener sd at most 0.5), enough to separate an audible fit effect (|share − 0.5| ≥ 0.15) from none.
- **Never used for H1–H3**, never scored, separately consented; listeners who skip it lose nothing.

### Arms (randomized, held out)

Listeners are randomized 1:1 by the server at enrolment, in permuted blocks of four within measurement kind.

- **Arm R (reference protocol).** Exactly the live Community reference block: 10 pairs drawn uniformly with replacement from the 6, random sides, tracks drawn uniformly from the two study tracks. Scored with the registered estimator: each answer involving curve i adds (K/2)·s/10, s = 1, 0.5 or 0; blocks averaged equally over accounts; scoreable blocks only (all ten answered with a/b/tie).
- **Arm V (complete design).** All 6 pairs × 2 tracks × 2 sides = **24 scored presentations** in a random order per listener, then **4 repeats**: 4 of the 24 drawn **without replacement, uniformly per listener**, shown again in random order after all 24 with their original side and track. Curve i's score per listener is the mean over its 3 opponents of the mean of s over that pair's 4 presentations. **Repeats are never scored.** A V block is scoreable when all 24 scored presentations are answered; a missing repeat leaves it scoreable and is reported as missing in the repeat analysis.
- **Same estimand, checked in code.** `scripts/checks/research/check_validation_power_simulation.mjs` recomputes arm R with the registered `communityEstimate`, shows both arms match the analytic truth on 20,000 synthetic listeners per arm, and checks that repeats cover every pair, both tracks and both sides with probability 1/6 per presentation. Revision 2's simulator always repeated the first four pairs on track 0 with the first curve on A, which also left out the near-duplicate pair.

Neither arm's data enters the public Blind rankings, the live pilot catalogs or Personal evidence. The study uses its own consent purpose and notice ID. Study accounts that are also pilot participants are allowed but flagged.

### Recruitment

- Channels named and dated before launch (Amendment 1's recruitment record). At least two channels with different audiences.
- Eligibility: adult, headphones of the study's type with a usable measurement, a quiet room, the site's first-play audio check passed.
- No incentive that depends on answers; if incentives are used, the same for completing and for stopping.
- A **facilitated sub-study** (8–12 people, moderated, recorded only with separate consent) measures first-listen friction. Descriptive and separate.

## 4. Enrolment window, follow-up and stopping

- **Enrolment deadline.** A fixed calendar window registered before launch (planning value: 12 weeks), closing at the target enrolment or the deadline, whichever comes first. Never extended or shortened on the basis of answers, H1 status or completer counts by arm.
- **Follow-up window.** Each listener has 14 days from randomization to finish; an assignment still open then is closed as not finished and enters the missingness analyses. Analysis starts after the last follow-up window closes, at one registered cutoff.
- **Stopping.** No interim looks at H1–H3. Early stopping only for a safety, consent or data-integrity problem, decided without looking at outcomes and reported.
- **Shortfall.** If the deadline arrives below target, the study is analysed as registered with the achieved enrolment and reports the simulated power at that enrolment (section 5). A shortfall cannot be topped up later under the same registration; a new registration is a new, separate study.

## 5. Sample size: simulation

The sample size comes from a seeded offline simulation of the whole primary analysis. Script: `scripts/research/simulate_validation_power.mjs` (revision 3); results: [COMMUNITY_VALIDATION_POWER_SIMULATION_2026-12-11.json](COMMUNITY_VALIDATION_POWER_SIMULATION_2026-12-11.json). Reproduce with:

```bash
node scripts/research/simulate_validation_power.mjs --workers 6 --out docs/research/COMMUNITY_VALIDATION_POWER_SIMULATION_2026-12-11.json
```

### Model (assumptions, not knowledge)

- **Preferences.** Four curves on a logit utility scale (base 0.6, 0, −0.3, −0.35; the last two near-duplicates); listener tastes with sd 0.8, half the variance in one common factor; curve × track effects; a personal fit error (sd 0.15 with an individual measurement, 0.35 with a database one; 60% individual); a side bias (mean 0.1, sd 0.2); ties more likely near equal utility (P = 0.25·exp(−|Δ|/0.3)).
- **One survival model.** A presentation is reached only if the listener did not stop before it (stop hazard q·w(position)·m, where m = exp(βz − β²/2) is the selection multiplier and z the listener's taste for curve 1), and once reached it is skipped with probability s. A block is scoreable when every scored presentation is answered: for arm R at flat hazard, P = ((1 − q)(1 − s))¹⁰; for arm V, survival to the last scored presentation times (1 − s)²⁴. Revision 2 used 1 − q − s in its truth and (1 − q)(1 − s) in its sampler, and stated nominal rather than achieved rates. The check now tests both formulas against the sampler.
- **Calibrated marginal completion.** Each scenario states the **intended scoreable rate after selection** for each arm; the hazard is solved so the population scoreable rate equals it, and the rate achieved in sampled studies is reported next to it (Table A). Reference: 75% scoreable in R, 60% in V.
- **Scenarios.** Primary: reference; shared selection (β = 0.5 in both arms; 70% / 55%); strong shared selection (β = 1.0 in both; 65% / 45%); differential selection (β = 0 in R, 1.0 in V; 70% / 50%). Sensitivity: near ties, stronger taste correlation with more ties, bimodal and heavy-tailed tastes, large track and fit effects, large side bias, fatigue with late dropout, early dropout, selection into enrolment (the enrolled over-represent listeners who like curve 1), and outcome-related skips (more skips near a tie and when curve 1 is losing, with shared selection).
- **Differences and boundaries.** A true protocol difference is added to arm R on curve 1 in logits, solved so that the enrolled-population difference R − V is exactly the target: ±0.03 and ±0.05 (inside the margin: power), ±0.10, ±0.12 and ±0.15 at δ = 0.10, and ±0.075 at δ = 0.075 (at and beyond the margin: false equivalence).
- **Seeds and replication.** Every stream is seeded by hashing (FNV-1a with a SplitMix32 finaliser) the master seed with the scenario, enrolment and batch, so no two cells share a stream (revision 2 derived seeds from the length of the scenario name, so equal-length names collided). Master seed 20261211. Each cell runs batches of 400 studies until the 95% Wilson interval of its criterion excludes the target (power 0.90, or false equivalence 0.05) or 3,200 studies are reached; the verdict is computed on unrounded counts. Every cell that decides a recommendation (primary scenarios at 550 per arm and above, every boundary cell) is rerun with 1,600 studies on an independent confirmation seed (4041).

### Results

The block below is generated from the saved JSON by `scripts/research/simulation_tables.mjs`; the check fails if it differs.

<!-- simulation-tables:start -->
Seed 20261211, confirmation seed 4041. Percentages are Monte Carlo estimates with 95% Wilson intervals; "vs 90%" compares the interval with the criterion (above, below, or not settled at the replication cap). Unrounded values are in the JSON.

**Table A. H1 power (δ = 0.10) by scenario and enrolment per arm**

| Scenario | Per arm | Studies | H1 passes (δ = 0.10) | vs 90% | Confirmation (independent seed) | H1 passes (δ = 0.075) | Scoreable R / V: intended → achieved |
|---|---:|---:|---|---|---|---|---|
| reference | 400 | 400 | 86.0% (82.3%–89.1%) | below | – | 27.3% (23.1%–31.8%) | 75.0% / 60.0% → 74.9% / 59.9% |
| reference | 550 | 400 | 98.0% (96.1%–99.0%) | above | 97.5% (96.6%–98.2%), above | 67.0% (62.3%–71.4%) | 75.0% / 60.0% → 74.9% / 59.9% |
| reference | 700 | 400 | 99.8% (98.6%–100.0%) | above | 99.4% (98.9%–99.7%), above | 86.0% (82.3%–89.1%) | 75.0% / 60.0% → 75.1% / 59.9% |
| reference | 850 | 400 | 99.8% (98.6%–100.0%) | above | 100.0% (99.8%–100.0%), above | 91.8% (88.6%–94.1%) | 75.0% / 60.0% → 74.9% / 59.9% |
| reference | 1000 | 400 | 100.0% (99.1%–100.0%) | above | 99.9% (99.6%–100.0%), above | 98.0% (96.1%–99.0%) | 75.0% / 60.0% → 74.9% / 59.9% |
| shared-selection | 400 | 400 | 74.0% (69.5%–78.1%) | below | – | 20.5% (16.8%–24.7%) | 70.0% / 55.0% → 70.0% / 54.9% |
| shared-selection | 550 | 400 | 93.3% (90.4%–95.3%) | above | 93.6% (92.3%–94.7%), above | 49.0% (44.1%–53.9%) | 70.0% / 55.0% → 70.0% / 55.0% |
| shared-selection | 700 | 400 | 97.5% (95.5%–98.6%) | above | 98.2% (97.4%–98.7%), above | 75.3% (70.8%–79.2%) | 70.0% / 55.0% → 69.8% / 55.0% |
| shared-selection | 850 | 400 | 99.8% (98.6%–100.0%) | above | 99.6% (99.1%–99.8%), above | 84.3% (80.4%–87.5%) | 70.0% / 55.0% → 69.9% / 54.9% |
| shared-selection | 1000 | 400 | 100.0% (99.1%–100.0%) | above | 99.8% (99.5%–99.9%), above | 85.5% (81.7%–88.6%) | 70.0% / 55.0% → 70.0% / 54.9% |
| strong-shared-selection | 400 | 400 | 48.0% (43.1%–52.9%) | below | – | 5.3% (3.5%–7.9%) | 65.0% / 45.0% → 65.0% / 44.8% |
| strong-shared-selection | 550 | 400 | 68.8% (64.0%–73.1%) | below | 65.4% (63.1%–67.7%), below | 18.8% (15.2%–22.9%) | 65.0% / 45.0% → 64.8% / 44.6% |
| strong-shared-selection | 700 | 400 | 81.8% (77.7%–85.2%) | below | 81.7% (79.7%–83.5%), below | 33.3% (28.8%–38.0%) | 65.0% / 45.0% → 64.9% / 44.8% |
| strong-shared-selection | 850 | 3200 | 89.2% (88.1%–90.2%) | not settled | 90.1% (88.6%–91.5%), not settled | 39.8% (38.1%–41.5%) | 65.0% / 45.0% → 64.8% / 44.9% |
| strong-shared-selection | 1000 | 400 | 95.0% (92.4%–96.7%) | above | 94.6% (93.3%–95.6%), above | 51.0% (46.1%–55.9%) | 65.0% / 45.0% → 64.8% / 44.8% |
| differential-selection | 400 | 400 | 7.0% (4.9%–9.9%) | below | – | 0.3% (0.0%–1.4%) | 70.0% / 50.0% → 69.9% / 49.8% |
| differential-selection | 550 | 400 | 8.5% (6.2%–11.6%) | below | 10.6% (9.2%–12.2%), below | 1.0% (0.4%–2.5%) | 70.0% / 50.0% → 70.0% / 49.9% |
| differential-selection | 700 | 400 | 14.2% (11.2%–18.0%) | below | 13.8% (12.2%–15.6%), below | 1.0% (0.4%–2.5%) | 70.0% / 50.0% → 70.0% / 50.0% |
| differential-selection | 850 | 400 | 23.8% (19.8%–28.2%) | below | 19.8% (17.9%–21.8%), below | 0.0% (0.0%–0.9%) | 70.0% / 50.0% → 69.9% / 49.9% |
| differential-selection | 1000 | 400 | 25.3% (21.2%–29.7%) | below | 24.5% (22.5%–26.7%), below | 1.5% (0.7%–3.2%) | 70.0% / 50.0% → 70.0% / 49.9% |

**Table B. Sensitivity scenarios**

| Scenario | Per arm | Studies | H1 passes (δ = 0.10) | vs 90% | True R − V on curve 1 (scoreable) | Scoreable R / V achieved |
|---|---:|---:|---|---|---:|---|
| near-ties | 550 | 400 | 96.5% (94.2%–97.9%) | above | 0.000 | 74.9% / 59.8% |
| near-ties | 850 | 400 | 100.0% (99.1%–100.0%) | above | 0.000 | 74.9% / 59.9% |
| correlated-more-ties | 550 | 400 | 99.0% (97.5%–99.6%) | above | 0.000 | 75.0% / 60.0% |
| correlated-more-ties | 850 | 400 | 100.0% (99.1%–100.0%) | above | 0.000 | 75.0% / 59.8% |
| bimodal-tastes | 550 | 400 | 94.5% (91.8%–96.3%) | above | 0.000 | 75.2% / 60.0% |
| bimodal-tastes | 850 | 400 | 99.5% (98.2%–99.9%) | above | 0.000 | 75.0% / 60.1% |
| heavy-tailed-tastes | 550 | 400 | 98.0% (96.1%–99.0%) | above | 0.000 | 75.2% / 60.1% |
| heavy-tailed-tastes | 850 | 400 | 100.0% (99.1%–100.0%) | above | 0.000 | 74.9% / 59.8% |
| large-track-and-fit | 550 | 400 | 96.8% (94.5%–98.1%) | above | 0.000 | 74.9% / 59.9% |
| large-track-and-fit | 850 | 400 | 100.0% (99.1%–100.0%) | above | 0.000 | 75.0% / 59.9% |
| large-side-bias | 550 | 400 | 98.0% (96.1%–99.0%) | above | 0.000 | 74.9% / 59.9% |
| large-side-bias | 850 | 400 | 99.8% (98.6%–100.0%) | above | 0.000 | 75.0% / 59.8% |
| fatigue-late-dropout | 550 | 400 | 96.5% (94.2%–97.9%) | above | 0.015 | 75.1% / 59.8% |
| fatigue-late-dropout | 850 | 400 | 100.0% (99.1%–100.0%) | above | 0.015 | 74.8% / 60.0% |
| early-dropout | 550 | 400 | 96.8% (94.5%–98.1%) | above | 0.000 | 75.0% / 60.0% |
| early-dropout | 850 | 400 | 100.0% (99.1%–100.0%) | above | 0.000 | 75.1% / 59.9% |
| outcome-related-skips | 550 | 400 | 95.0% (92.4%–96.7%) | above | -0.004 | 69.8% / 49.9% |
| outcome-related-skips | 850 | 400 | 100.0% (99.1%–100.0%) | above | -0.004 | 69.9% / 50.1% |
| enrolment-selection | 550 | 400 | 99.0% (97.5%–99.6%) | above | 0.000 | 74.9% / 59.9% |
| enrolment-selection | 850 | 400 | 100.0% (99.1%–100.0%) | above | 0.000 | 75.0% / 60.0% |

**Table C. True protocol differences on curve 1 (within the margin), both directions**

| True R − V | Per arm | Studies | H1 passes (δ = 0.10) | vs 90% |
|---|---:|---:|---|---|
| -0.05 | 550 | 400 | 57.5% (52.6%–62.3%) | below |
| -0.05 | 700 | 400 | 69.5% (64.8%–73.8%) | below |
| -0.05 | 850 | 400 | 80.8% (76.6%–84.3%) | below |
| -0.03 | 550 | 1200 | 87.8% (85.8%–89.5%) | below |
| -0.03 | 700 | 400 | 94.3% (91.5%–96.1%) | above |
| -0.03 | 850 | 400 | 98.8% (97.1%–99.5%) | above |
| +0.03 | 550 | 400 | 84.5% (80.6%–87.7%) | below |
| +0.03 | 700 | 400 | 94.5% (91.8%–96.3%) | above |
| +0.03 | 850 | 400 | 97.3% (95.1%–98.5%) | above |
| +0.05 | 550 | 400 | 60.3% (55.4%–64.9%) | below |
| +0.05 | 700 | 400 | 72.3% (67.7%–76.4%) | below |
| +0.05 | 850 | 400 | 83.0% (79.0%–86.4%) | below |

**Table D. False equivalence at and beyond the margin** (criterion: at most 5%)

| True R − V | δ | Per arm | Studies | Equivalence declared | vs 5% | Confirmation (independent seed) |
|---|---:|---:|---:|---|---|---|
| -0.15 | 0.1 | 550 | 400 | 0.0% (0.0%–0.9%) | below | 0.0% (0.0%–0.2%) |
| -0.15 | 0.1 | 700 | 400 | 0.0% (0.0%–0.9%) | below | 0.0% (0.0%–0.2%) |
| -0.15 | 0.1 | 850 | 400 | 0.0% (0.0%–0.9%) | below | 0.0% (0.0%–0.2%) |
| -0.12 | 0.1 | 550 | 400 | 0.0% (0.0%–0.9%) | below | 0.1% (0.0%–0.4%) |
| -0.12 | 0.1 | 700 | 400 | 0.0% (0.0%–0.9%) | below | 0.1% (0.0%–0.4%) |
| -0.12 | 0.1 | 850 | 400 | 0.3% (0.0%–1.4%) | below | 0.1% (0.0%–0.4%) |
| -0.1 | 0.1 | 550 | 400 | 1.0% (0.4%–2.5%) | below | 1.4% (1.0%–2.1%) |
| -0.1 | 0.1 | 700 | 400 | 0.8% (0.3%–2.2%) | below | 1.3% (0.9%–2.0%) |
| -0.1 | 0.1 | 850 | 400 | 1.0% (0.4%–2.5%) | below | 1.5% (1.0%–2.2%) |
| +0.1 | 0.1 | 550 | 400 | 1.0% (0.4%–2.5%) | below | 1.6% (1.1%–2.3%) |
| +0.1 | 0.1 | 700 | 400 | 0.8% (0.3%–2.2%) | below | 1.2% (0.8%–1.8%) |
| +0.1 | 0.1 | 850 | 400 | 1.8% (0.9%–3.6%) | below | 0.9% (0.6%–1.5%) |
| +0.12 | 0.1 | 550 | 400 | 0.0% (0.0%–0.9%) | below | 0.0% (0.0%–0.2%) |
| +0.12 | 0.1 | 700 | 400 | 0.0% (0.0%–0.9%) | below | 0.2% (0.1%–0.5%) |
| +0.12 | 0.1 | 850 | 400 | 0.0% (0.0%–0.9%) | below | 0.1% (0.0%–0.4%) |
| +0.15 | 0.1 | 550 | 400 | 0.0% (0.0%–0.9%) | below | 0.0% (0.0%–0.2%) |
| +0.15 | 0.1 | 700 | 400 | 0.0% (0.0%–0.9%) | below | 0.0% (0.0%–0.2%) |
| +0.15 | 0.1 | 850 | 400 | 0.0% (0.0%–0.9%) | below | 0.0% (0.0%–0.2%) |
| -0.075 | 0.075 | 550 | 400 | 1.0% (0.4%–2.5%) | below | 0.4% (0.2%–0.9%) |
| -0.075 | 0.075 | 700 | 400 | 1.5% (0.7%–3.2%) | below | 1.0% (0.6%–1.6%) |
| -0.075 | 0.075 | 850 | 400 | 1.3% (0.5%–2.9%) | below | 0.9% (0.5%–1.5%) |
| +0.075 | 0.075 | 550 | 400 | 1.8% (0.9%–3.6%) | below | 0.9% (0.6%–1.5%) |
| +0.075 | 0.075 | 700 | 400 | 1.0% (0.4%–2.5%) | below | 1.1% (0.7%–1.7%) |
| +0.075 | 0.075 | 850 | 400 | 1.0% (0.4%–2.5%) | below | 1.6% (1.1%–2.3%) |

**Table E. Missingness analyses and the joint gate (δ = 0.10)**

| Scenario | Per arm | Worst-case bounds pass | Width of worst-case R − V bounds, curve 1 | Tipping θ ≥ 0.05 | θ ≥ 0.10 | θ ≥ 0.20 | Joint: H1 and θ ≥ 0.05 | Joint: H1 and θ ≥ 0.10 | Available − complete case, curve 1 (mean ± sd) |
|---|---:|---|---:|---|---|---|---|---|---|
| reference | 400 | 0.0% | 0.311 | 88.5% | 54.3% | 0.0% | 82.5% (78.5%–85.9%) | 54.0% (49.1%–58.8%) | 0.001 ± 0.015 |
| reference | 550 | 0.0% | 0.313 | 98.0% | 83.8% | 1.0% | 97.0% (94.8%–98.3%) | 83.5% (79.5%–86.8%) | 0.001 ± 0.012 |
| reference | 700 | 0.0% | 0.310 | 99.8% | 95.0% | 6.3% | 99.8% (98.6%–100.0%) | 95.0% (92.4%–96.7%) | 0.000 ± 0.011 |
| reference | 850 | 0.0% | 0.311 | 99.8% | 97.5% | 14.8% | 99.8% (98.6%–100.0%) | 97.5% (95.5%–98.6%) | 0.000 ± 0.010 |
| reference | 1000 | 0.0% | 0.312 | 100.0% | 99.0% | 27.3% | 100.0% (99.1%–100.0%) | 99.0% (97.5%–99.6%) | -0.000 ± 0.009 |
| shared-selection | 400 | 0.0% | 0.381 | 84.0% | 40.5% | 0.0% | 70.8% (66.1%–75.0%) | 39.0% (34.4%–43.9%) | -0.008 ± 0.016 |
| shared-selection | 550 | 0.0% | 0.380 | 96.8% | 69.5% | 0.0% | 91.3% (88.1%–93.6%) | 68.3% (63.5%–72.6%) | -0.009 ± 0.013 |
| shared-selection | 700 | 0.0% | 0.380 | 99.3% | 87.0% | 0.0% | 97.5% (95.5%–98.6%) | 87.0% (83.4%–90.0%) | -0.007 ± 0.012 |
| shared-selection | 850 | 0.0% | 0.381 | 100.0% | 93.5% | 0.0% | 99.8% (98.6%–100.0%) | 93.5% (90.6%–95.5%) | -0.008 ± 0.011 |
| shared-selection | 1000 | 0.0% | 0.380 | 99.8% | 95.8% | 0.3% | 99.8% (98.6%–100.0%) | 95.8% (93.3%–97.3%) | -0.008 ± 0.011 |
| strong-shared-selection | 400 | 0.0% | 0.517 | 70.0% | 3.5% | 0.0% | 43.8% (39.0%–48.6%) | 3.5% (2.1%–5.8%) | -0.017 ± 0.016 |
| strong-shared-selection | 550 | 0.0% | 0.519 | 85.3% | 16.5% | 0.0% | 66.5% (61.7%–71.0%) | 16.0% (12.7%–19.9%) | -0.016 ± 0.014 |
| strong-shared-selection | 700 | 0.0% | 0.517 | 94.3% | 35.0% | 0.0% | 81.3% (77.1%–84.8%) | 34.8% (30.3%–39.5%) | -0.018 ± 0.013 |
| strong-shared-selection | 850 | 0.0% | 0.517 | 97.3% | 47.2% | 0.0% | 88.8% (87.7%–89.9%) | 47.2% (45.4%–48.9%) | -0.017 ± 0.011 |
| strong-shared-selection | 1000 | 0.0% | 0.518 | 99.3% | 56.3% | 0.0% | 94.8% (92.1%–96.5%) | 56.3% (51.3%–61.0%) | -0.016 ± 0.010 |
| differential-selection | 400 | 0.0% | 0.432 | 34.5% | 5.8% | 0.0% | 6.8% (4.7%–9.6%) | 2.8% (1.5%–4.9%) | -0.032 ± 0.016 |
| differential-selection | 550 | 0.0% | 0.429 | 51.0% | 9.5% | 0.0% | 8.5% (6.2%–11.6%) | 6.0% (4.1%–8.8%) | -0.032 ± 0.013 |
| differential-selection | 700 | 0.0% | 0.429 | 64.8% | 12.5% | 0.0% | 14.2% (11.2%–18.0%) | 9.0% (6.6%–12.2%) | -0.031 ± 0.012 |
| differential-selection | 850 | 0.0% | 0.430 | 76.8% | 20.5% | 0.0% | 23.8% (19.8%–28.2%) | 15.5% (12.3%–19.4%) | -0.030 ± 0.011 |
| differential-selection | 1000 | 0.0% | 0.431 | 80.3% | 24.5% | 0.0% | 25.3% (21.2%–29.7%) | 18.5% (15.0%–22.6%) | -0.032 ± 0.010 |
| fatigue-late-dropout | 550 | 0.0% | 0.219 | 97.8% | 94.0% | 38.0% | 96.3% (93.9%–97.7%) | 93.3% (90.4%–95.3%) | -0.001 ± 0.012 |
| fatigue-late-dropout | 850 | 0.0% | 0.220 | 100.0% | 99.8% | 75.0% | 100.0% (99.1%–100.0%) | 99.8% (98.6%–100.0%) | -0.002 ± 0.011 |
| early-dropout | 550 | 0.0% | 0.395 | 97.0% | 65.8% | 0.0% | 95.5% (93.0%–97.1%) | 65.8% (61.0%–70.2%) | -0.001 ± 0.012 |
| early-dropout | 850 | 0.0% | 0.394 | 100.0% | 94.3% | 0.0% | 100.0% (99.1%–100.0%) | 94.3% (91.5%–96.1%) | -0.000 ± 0.009 |
| outcome-related-skips | 550 | 0.0% | 0.290 | 98.5% | 87.8% | 2.3% | 94.8% (92.1%–96.5%) | 86.5% (82.8%–89.5%) | 0.005 ± 0.015 |
| outcome-related-skips | 850 | 0.0% | 0.290 | 100.0% | 98.0% | 31.8% | 100.0% (99.1%–100.0%) | 98.0% (96.1%–99.0%) | 0.005 ± 0.012 |

**Table F. Coverage of R by the registered Hoeffding interval and the exploratory 95% max-t interval** (H2 stays descriptive)

| Scenario | Per arm | Hoeffding: scoreable truth | Hoeffding: all enrolled | Hoeffding: pilot population | max-t: scoreable truth | max-t: all enrolled | max-t: pilot population |
|---|---:|---|---|---|---|---|---|
| reference | 550 | 100.0% | 100.0% | 100.0% | 94.5% | 94.5% | 94.5% |
| reference | 850 | 100.0% | 100.0% | 100.0% | 93.5% | 93.5% | 93.5% |
| shared-selection | 550 | 100.0% | 100.0% | 100.0% | 96.3% | 85.0% | 85.0% |
| shared-selection | 850 | 100.0% | 100.0% | 100.0% | 95.8% | 73.0% | 73.0% |
| strong-shared-selection | 550 | 100.0% | 100.0% | 100.0% | 97.5% | 31.0% | 31.0% |
| strong-shared-selection | 850 | 100.0% | 100.0% | 100.0% | 96.1% | 10.6% | 10.6% |
| differential-selection | 550 | 100.0% | 100.0% | 100.0% | 96.0% | 96.0% | 96.0% |
| differential-selection | 850 | 100.0% | 100.0% | 100.0% | 95.3% | 95.3% | 95.3% |
| enrolment-selection | 550 | 100.0% | 100.0% | 100.0% | 96.3% | 96.3% | 0.0% |
| enrolment-selection | 850 | 100.0% | 100.0% | 98.0% | 95.5% | 95.5% | 0.0% |
<!-- simulation-tables:end -->

### What the results say

Cells are named by scenario and enrolled listeners per arm. "Scoreable truth" differences are the complete-case R − V on curve 1 that selection creates even with no protocol difference.

1. **The draft's revision 2 plan (550 per arm) does not meet 90% under strong shared selection.** With the corrected survival model and calibrated completion (65% R, 45% V scoreable), H1 passes in 68.8% of studies at 550 (confirmation seed 65.4%), 81.8% at 700, **89.2% at 850 after 3,200 studies (95% interval 88.1–90.2%; confirmation 90.1%, 88.6–91.5%), which cannot be called above or below 90%**, and 95.0% at 1,000 (confirmation 94.6%). This reproduces the direction of Codex's calibrated example (71.25% at 550, 90% at 850 on 400 studies). 850 is therefore not adopted: it sits on the threshold.
2. **Without strong selection, 550 per arm is enough for δ = 0.10**: reference 98.0% (confirmation 97.5%), moderate shared selection 93.3% (93.6%). 400 per arm is below 90% in every scenario.
3. **True differences inside the margin need more.** With a real R − V difference of ±0.03 on curve 1, power is 84.5–87.8% at 550 and 94.3–94.5% at 700, symmetric in sign. At ±0.05 it is 57.5–60.3% at 550 and 80.8–83.0% at 850: below 90% everywhere on the grid. Equivalence studies lose power quickly as the true difference approaches δ; how large a protocol difference the study must still call equivalent is part of choosing δ.
4. **False equivalence is controlled in both directions.** At a true difference exactly at the margin (±0.10 for δ = 0.10, ±0.075 for δ = 0.075), equivalence was declared in at most 1.8% of studies (confirmation at most 1.6%); beyond the margin (±0.12, ±0.15) at most 0.3%. The simultaneous test is conservative (nominal 5%).
5. **δ = 0.075 roughly needs 850 per arm without selection** (91.8%) and is not reached even at 1,000 under shared selection (85.5%) or strong shared selection (51.0%).
6. **Differential selection makes H1 fail, correctly, for the wrong reason.** When only arm V's dropout depends on taste, the complete-case truths differ by 0.065 on curve 1 although the enrolled truths are equal; H1 passes in only 8.5–25.3% of studies at 550–1,000. A failed H1 therefore does not by itself show that the reference protocol is biased: the missingness analyses must be read alongside it.
7. **The worst-case bound never passes.** In 0 of the studies in any scenario: the bound on curve 1's R − V is 0.22–0.52 wide, more than the 0.20-wide equivalence band, at every enrolment. It is reported, not used as a gate (section 8.1).
8. **The tipping-point gate is achievable but costs power.** At 550 per arm the joint probability of H1 and a tipping point of at least 0.05 is 97.0% (reference), 91.3% (moderate shared selection) and 66.5% (strong); with θ* = 0.10 it is 83.5%, 68.3% and 16.0%. At 700 per arm and θ* = 0.10: 95.0%, 87.0% and 34.8%. A tipping point of 0.20 is almost never reached.
9. **Shared selection is invisible to H1, and only weakly visible to the available-case comparison.** Under strong shared selection H1 passes as above while the exploratory max-t interval for R covers the enrolled-population truth in only 31.0% of studies at 550 and 10.6% at 850 (it narrows around a biased value); the available − complete case difference on curve 1 averages −0.017 with a study-to-study sd of 0.014, so a single study usually cannot distinguish it from zero. Outcome-related skips (more skips when curve 1 is losing) moved the available-case comparison by +0.005 and left H1 at 95.0%: invisible to both.
10. **Selection into enrolment is invisible to everything in the study.** When enrolled listeners over-represent those who like curve 1, H1 passes in 99% of studies and both arms agree, but the exploratory interval covers the pilot-population truth in 0% of studies. Only the registered Hoeffding interval, because it is so wide, still covered it (100% at 550, 98.0% at 850).
11. **The registered Hoeffding interval is very conservative.** It covered the scoreable and enrolled truths in 100% of studies in every primary scenario. Its radius at the expected completers is 0.167 at 550 per arm and 0.148 at 700 (reference), so most curves will share a tier; that is the price of the registered method, and a narrower interval is a new method version.
12. **Completion is as intended.** Achieved scoreable rates are within 0.4 percentage points of the intended ones in every cell (Table A), with the 5th percentile of scoreable blocks 395 R / 309 V at 550 per arm (reference) and 336 / 226 under strong shared selection. Repeat agreement is about 0.55–0.57 in the model: single answers are noisy.
13. **Precision of the difference.** The sd of the estimated R − V on curve 1 across studies is 0.021 at 550 and 0.017 at 700 per arm (reference); these are the expected uncertainties behind the power figures, not intervals for a single study.

These are properties of an invented model. They show what the design can and cannot detect under stated assumptions, not what real listeners will do.

## 6. Analyses

All analysis code runs offline on an export reviewed under section 9. The pilot's estimators (`site/lib/community-estimator.ts`, `site/lib/community-v2-analyses.ts`) are reused for arm R unchanged.

1. **Primary (H1).** Per curve: R̂ − V̂. Covariance of the difference = S_R/n_R + S_V/n_V (listener-level sample covariances, so the reference estimate's own uncertainty is included). Simultaneous 90% interval with the max-t critical value for the estimated correlation. Equivalence if every interval lies inside ±δ. A listener-cluster bootstrap is a sensitivity analysis only.
2. **H2** as in section 2: descriptive only.
3. **Stability and ordering (H3).** Section 8.2.
4. **Near ties, cycles, repeat consistency, position and fatigue.** Near-duplicate pair tie share; per-listener intransitive triples in arm V; agreement on the 4 repeats as a distribution, never used for weighting or exclusion; arm V's first 10 scored presentations against its full estimate. Arm R only sees positions 1–10, so a fatigue effect in V looks like an R − V difference; if H1 fails, read this first.
5. **Repeated fits.** Section 3.

## 7. Calibration: development, rule freezing and held-out confirmation

Codex's R2 review: a model fitted to arm V and used to choose release rules cannot also confirm them. Revision 3 separates three steps and keeps the registered and exploratory intervals apart everywhere.

### Which interval is which

| Interval | Status | Used for |
|---|---|---|
| Simultaneous 95% **Hoeffding** interval of the registered estimator, radius (K/2)·√(ln(2K/α)/(2n)) | **Registered** (the live method's interval) | Anything that could be published under the current method version; H2 |
| Simultaneous 95% **max-t** interval from listener-level covariance | **Exploratory** | Simulation comparisons and the H1 test of R − V; never published as a curve's interval under this method version |

The simulation reports coverage for each separately (Table F). A narrower published interval would be a new method version with its own registration.

### Populations and estimands

Each interval targets one population, stated with it:

- **Scoreable truth**: the expected score among listeners who would finish a block under that protocol (what the complete-case estimator estimates).
- **Enrolled truth**: the expected score among everyone randomized to that arm, finished or not.
- **Pilot population truth**: the expected score among the opted-in pilot population, which differs from the enrolled population if recruitment selects on taste (the enrolment-selection scenario).

The study estimates the first directly, can only bound the second (section 8.1), and cannot test the third: selection into the study and into the pilot are different processes. The public limits text must say the results describe listeners who complete a block, recruited as described.

### Three steps

1. **Development (arm V, development half).** At enrolment the server splits the listeners randomized to arm V at random into a development half and a confirmation half (permuted within measurement kind). The development half alone is used to refit the listener model (taste spread and correlation, tie rate, side bias, track effects, completion and its relation to observed answers) and to choose:
   - the **track weighting** for published estimates: equal weight to the two study tracks (planning value), or weights proportional to their use in the pilot catalog;
   - the **tier rule** (section 8.2) and its **bootstrap stability threshold** (planning value 90%);
   - the **minimum evidence rule**: the smallest number of complete blocks at which the frozen interval reaches its nominal simultaneous coverage in the refitted model, including under the fitted selection.
2. **Freezing.** These choices, the refitted model and the code go into a dated amendment whose hash is recorded before the confirmation half is unblinded. Nothing is tuned after that.
3. **Confirmation (arm R and the V confirmation half).** The frozen rule is applied to arm R's data; the V confirmation half's estimates, **with their own sampling uncertainty**, are the reference. For every curve the frozen R interval and the V confirmation interval (simultaneous 95% max-t, reference uncertainty included) must be compatible, and no pair ordered by R's tiers may be ordered the other way by the V confirmation estimates beyond their interval. This is one realisation, reported as a pass or fail of the frozen rule, not as a coverage estimate.

**Effect on H1.** The split halves the reference sample for calibration but **not for H1**: H1 uses all of arm V, because its analysis is registered in advance and selects nothing. Only the release-rule choices use the development half, so the H1 power in section 5 is unchanged. If the owner prefers a separate confirmation cohort to a split (section 11, option A2), that cohort is planned and powered separately.

**G3 stays open** until the confirmation step has passed.

## 8. Missingness, ordering and minimum evidence

### 8.1 Missingness (pre-declared)

**Principle.** Observed answers are always kept. Only outcomes never observed are bounded or imputed, each with the registered weight of one answer: (K/2)/10 = 0.2 per answer in arm R, (K/2)/24 = 1/12 per presentation in arm V. Revision 2 imputed whole incomplete blocks at the extremes, which discarded their observed answers.

1. **Reconciliation** at the cutoff, by arm: enrolled, randomized, assigned, finished, scoreable, finished with a skip, incomplete (not finished), malformed, withdrawn, deleted, each with its denominator; skips by pair class. Only blocks with an open first position and no later answer count as resumable.
2. **What counts as missing.**
   - A **skip** inside a finished block: that presentation's outcome.
   - An **incomplete block** (stopped, or follow-up closed): every unanswered presentation; answered ones are kept.
   - A **missing repeat** in arm V: only the repeat analysis; repeats never enter scores.
   - **Zero observed comparisons** (randomized, nothing answered): every presentation; the listener stays in the enrolled denominator.
3. **Worst-case bounds.** Every missing outcome set to its extreme for and against each curve, in both arms. Reported, but **not a gate**: the simulation shows it never passes in any scenario (Table E), because about a third of enrolled listeners do not finish. A gate that cannot pass carries no information.
4. **Tipping point (the gate).** Missing outcomes are first imputed at the observed mean of their own pair × track cell in their own arm (missing at random within cells). Then, one curve and direction at a time, they are shifted by θ against agreement in arm R and the opposite way in arm V. The tipping point is the largest θ at which H1 still passes for every curve and direction. **The gate is "tipping point ≥ θ*"; θ* is an owner decision** (planning value 0.05, discussed in section 12).
5. **Joint gate.** Release requires H1 **and** the tipping gate. The simulation reports their joint probability separately from H1 power (Table E).
6. **Available-case vs complete-case.** In arm V presentations come in random order, so an incomplete block's answers are a random subset of its presentations. Comparing V's available-case estimate (all answered presentations) with its complete-case estimate shows whether people who stop gave different answers before stopping. **It can show** stopping that is related to answers already given. **It cannot show** stopping related to answers people would have given later, or selection shared by both arms; the simulation shows both stay invisible to this comparison and to H1 (Tables B and E). A difference beyond its interval limits the claim to "listeners who complete a block"; no difference does not make missingness ignorable.
7. **Covariate-adjusted completion, account re-entry, permission renewal and time effects** as in revision 2: sensitivity only; drift larger than δ/2 blocks the release decision until explained.

### 8.2 Ordering, tiers and what we'd publish

- **No forced winner.** A curve is placed above another only when their frozen simultaneous intervals don't overlap; overlapping curves share a tier; a curve whose interval is empty or indeterminate (`comparison-indeterminate` in the private report) is never placed.
- **Tiers** are the connected groups of the "not distinguishable" relation, ordered only where every member of one tier is separated from every member of the next.
- **Stability.** Tiers are published only if they are the same on both tracks and in at least the frozen share of at least 2,000 listener bootstrap resamples. Otherwise only "not yet distinguishable" is published.
- **Minimum evidence** comes from the development step (section 7), not a fixed vote count. Placeholder until then: no tier for a catalog with fewer than 100 complete blocks, and none for a curve with any unobserved pair.

## 9. Mock public response and privacy (unchanged from revision 2; not implemented)

```json
{
  "method": "uniform-reference-fixed10-v2",
  "publicReady": true,
  "status": "validated-coarse-tiers",
  "catalog": { "month": "2027-03", "listenerType": "ie", "listenerRig": "711" },
  "evidence": "at least 100 complete blocks",
  "tiers": [
    { "tier": 1, "curves": ["Curve name A"] },
    { "tier": 2, "curves": ["Curve name B", "Curve name C"] }
  ],
  "notDistinguishable": ["Curve name D"],
  "intervals": { "Curve name A": [0.55, 0.75] },
  "limits": "Opted-in listeners who completed a block, not a population sample. Intervals are simultaneous and conservative. Rig labels are self-declared.",
  "validation": "docs/research/COMMUNITY_VALIDATION_STUDY_2027-..."
}
```

- **Privacy and small groups.** No counts beyond a fixed band; no account IDs, setup hashes, exact counts, per-pair tables or rows; interval ends rounded to 0.05; a catalog below the band publishes nothing.
- **Differencing.** Releases on a fixed monthly schedule, computed at the month's cutoff, never on demand; reviewers should test worst-case single-account changes.
- **Consent and deletion.** Only blocks eligible under phase 1. Withdrawal removes evidence from the next release.
- **Operations.** Served from a precomputed file. The status endpoint keeps returning `publicReady: false` until an owner-approved release changes it in reviewed source; there is no hidden switch.

## 10. Gates

| Gate | Requirement (v1 protocol) | Evidence needed | Status | Unresolved decisions |
|---|---|---|---|---|
| G1 | Independent held-out study with preregistered hypotheses, recruitment, measurement/reference compatibility, catalog and tracks, repeated fits, tracks, near ties, cycles and attrition | This plan registered before enrolment; study run; repeated-fit block with at least 150 completers; data and code archived | Not met | δ; study option; incentives; channels; sub-study consent; the study's notice ID; the refit setting for the repeated-fit block |
| G2 | Complete-case vs randomized validation; missingness bounds; renewal, re-entry, repeated accounts, setup and time effects | H1 and the tipping gate jointly; section 8.1 analyses in both arms | Not met | θ*; whether a failed tipping gate blocks release (recommended) or only limits the claim; re-entry window |
| G3 | Calibrated simultaneous uncertainty, stability and coarse ordering on held-out responses; exposure criteria from validation | Development, freezing and held-out confirmation (section 7) passed | Not met | Split of arm V or a separate confirmation cohort; track weighting; stability threshold; minimum evidence |
| G4 | Public output privacy, small groups, differencing, repeated releases; no permanent archive | Independent review of the mock response, with worst-case single-account differencing tests | Not met | Band size; rounding; cadence |
| G5 | Consent, deletion/moderation, account/Sync identity, rate/media/cost controls; review an actual proposed response | Review of the implemented response and release path on a staging copy with synthetic data | Not met | Reviewers; storage of the precomputed file |

## 11. Options

Each option keeps the registered release requirements; none of them allows publication without the gates in section 10. Numbers are from Tables A–F and, for option B, from a supplementary seeded run (`scripts/research/simulate_pilot_options.mjs`, results [COMMUNITY_VALIDATION_PILOT_OPTIONS_2026-12-11.json](COMMUNITY_VALIDATION_PILOT_OPTIONS_2026-12-11.json), seed 20261211, 400 studies per cell).

| | A. Full study | B. Smaller pilot | C. Staged roadmap |
|---|---|---|---|
| What | The design above at full size, one registration | The same design at 200–300 per arm, registered as a feasibility pilot with no agreement hypothesis | B as stage 1, then A as stage 2 with its enrolment chosen from stage 1 by a pre-registered rule |
| Enrolment | A1: 700 per arm (1,400). A2: 1,000 per arm (2,000) | 300 per arm (600) | 300 per arm, then 700 or 1,000 per arm (2,000 to 2,600 in all) |
| H1 power at δ = 0.10 | A1: 99.8% reference, 97.5% moderate shared selection, 81.8% strong shared selection, 94.3–94.5% at a true ±0.03. A2: at least 95.0% in all three (true differences were not simulated at 1,000) | 63.3% reference, 29.5% strong selection: an agreement test would be uninformative | Stage 2 as A1 or A2 |
| Joint H1 and tipping ≥ 0.05 | A1: 99.8% / 97.5% / 81.3%. A2: 100% / 99.8% / 94.8% | Not tested | As A1 or A2 |
| Expected uncertainty | Registered Hoeffding radius at expected completers 0.148 (A1) or 0.124 (A2), reference; sd of the estimated difference 0.017 (A1) or 0.015 (A2) | Hoeffding radius 0.21–0.23; scoreable rate known to about ±3 percentage points (sd 0.026 R, 0.029 V); repeat agreement sd 0.02; V's curve-1 score sd 0.016–0.017 | As A after stage 2; stage 1 as B |
| What it can establish | Agreement between protocols (H1) with the joint gate; G1 and G2 evidence; G3 through the held-out step | Completion rates, time per block, skip patterns, repeat agreement, recruitment yield per channel, eligibility (how many lack a usable measurement), whether arm V is tolerable | Both, with the full study sized from real completion instead of guesses |
| What it cannot establish | Agreement for the pilot population (selection into the study is untestable); anything under differential selection beyond "the complete-case estimands differ" | Agreement, calibration, ordering or anything publishable; no gate moves | Stage 1 cannot measure taste-related selection reliably (the available-case diagnostic has sd about 0.02 at 300 per arm against an effect of about 0.017) |
| Permissible claims | "In a randomized study of N listeners who completed a block, the reference protocol agreed with the complete design within ±δ" (if H1 and the gate pass) | "In a feasibility pilot, X% finished the reference block and Y% the complete design" | Stage 1 as B; stage 2 as A |
| Risks | Recruits 1,400–2,000 people for one headphone type on guessed completion; if completion is worse than assumed (strong selection), A1 is underpowered | Delay; pilot data must not be pooled into the full study's H1 (it would be an unplanned interim look) | Longest; two registrations, two recruitment rounds |

**Stage 2 rule for option C (to register with stage 1).** Using stage 1's observed scoreable rates: if arm V's scoreable rate is at least 55% and arm R's at least 70%, enrol 700 per arm; if V is 45–55%, enrol 1,000 per arm; below 45% in V, do not run stage 2 as designed (shorten arm V or redesign). Stage 1 data are reported separately and never pooled into stage 2's H1.

**Recommendation: option C.** Every power figure above depends on completion rates and selection strength that nobody has measured; the difference between needing 700 and 1,000 per arm is entirely in those guesses. A 600-listener feasibility pilot measures them, tests eligibility (how many listeners lack a usable measurement), and costs little time compared with recruiting 2,000 people for a study that may be underpowered. If the owner prefers a single study, A2 (1,000 per arm) is the size that reaches 90% in every primary scenario except differential selection; A1 is adequate only if strong taste-related dropout is judged unlikely.

## 12. Owner decisions (with recommendations)

| Decision | Recommendation | Why |
|---|---|---|
| δ (agreement margin) | 0.10, unless a listener-facing reason supports a smaller one | 0.075 needs about 850 per arm without selection and fails under selection (Table A); δ must be set from what a score difference means to a listener, not from cost |
| θ* (tipping point the gate requires) | 0.05, with 0.10 reported | θ* = 0.10 cuts the joint pass rate to 16–35% under strong shared selection at 550–700 per arm; 0.05 still requires missing answers to differ from observed ones in the same cell by 5 points in opposite directions before the conclusion changes. This is a judgement about plausible missingness, not a statistical fact |
| A failed tipping gate | Blocks release | A claim limited to "completers" is what the pilot already says |
| Study option | C (staged), stage 1 at 300 per arm | Section 11 |
| Enrolment for a single study | A2, 1,000 per arm, if C is declined | Table A; 850 is not adopted (89.2%, not settled at 3,200 studies) |
| Enrolment deadline and follow-up | 12 weeks; 14 days per listener | Section 4; planning values |
| Calibration hold-out | Split arm V at enrolment (development and confirmation halves) | Keeps H1 at full size; a separate cohort adds recruitment |
| Track weighting | Equal, frozen in the development step | The pilot uses both tracks uniformly |
| Bootstrap stability threshold | 90%, at least 2,000 resamples | Placeholder until the development step |
| Minimum evidence | From the development step; placeholder 100 complete blocks | Section 8.2 |
| Listeners without a usable measurement | Not eligible; counted at screening | Section 3 |
| Repeated-fit block | Optional, 150 completers minimum | Section 3 |
| Publication thresholds, band size, rounding, cadence | Unchanged from revision 2 for review | Section 9; G4 |

Nothing in this table is decided by this draft.

## 13. Revision 3: changes and remaining risks

### Changes from revision 2 (Codex R2 study findings)

| Codex R2 finding | Revision 2 | Revision 3 |
|---|---|---|
| High, #7: 550 per arm fails the draft's own rule | 550 per arm "smallest with power ≥ 0.90"; 0.90 shown rounded from 358/400 | Simulator rebuilt: one survival model, calibrated marginal completion with achieved rates reported, Wilson intervals, adaptive replication to 3,200 near the threshold, independent confirmation seed, hashed seeds. 550 fails under strong shared selection (68.8%); 850 is not settled (89.2%, 88.1–90.2%); 1,000 reaches 95.0%. No size adopted automatically; options in section 11 |
| High, #7: survival model and nominal rates | Truth used 1 − q − s, sampler (1 − q)(1 − s); "35% / 55% non-completion" achieved about 30% / 46% | One model, analytic formulas checked against the sampler; scenarios state intended rates after selection; achieved within 0.4 points |
| High, #7: no true differences | Four zero-difference scenarios; boundary only at +δ, 700 per arm | ±0.03 and ±0.05 inside the margin; ±0.10, ±0.12, ±0.15 and ±0.075 at and beyond it; both signs, three enrolments, confirmation seed |
| High, #7: sensitivity | Six scenarios | 4 primary and 10 sensitivity scenarios, including bimodal and heavy-tailed tastes, side bias, fatigue, dropout position, outcome-related skips, shared and differential selection, selection into enrolment |
| High, #7: repeats | First four pairs, track 0, curve on A | 4 of 24 without replacement per listener, random order, checked for coverage; never scored |
| High, #8: impossible missingness gate | Whole incomplete blocks imputed at extremes, as a release gate | Observed answers kept; only missing outcomes bounded with registered weights; worst case reported but not a gate (shown never to pass); tipping-point gate with θ* as an owner decision; skips, incomplete blocks, missing repeats and zero answers defined; joint gate simulated separately from H1 |
| High, #8: calibration evidence and rule selection | Model refitted to arm V and used to choose and confirm rules | Development, freezing and held-out confirmation separated (section 7); reference uncertainty included; populations stated; H2 descriptive; Hoeffding (registered) and max-t (exploratory) kept apart in text and tables |
| Medium, #6: measurement and repeated fits | Listeners without a measurement kept, with the same standard fit | A measurement (individual or database) is required, as the screen requires; no-measurement listeners counted, not randomized; repeated-fit block with a minimum of 150 completers |

### Remaining risks

1. **The simulation model is invented.** Completion rates and selection strength drive the sample size; option C exists to measure them before committing.
2. **Selection shared by both arms and selection into the study are not detectable** by H1, the tipping point or the available-case comparison (findings 9 and 10). The study can only claim agreement among listeners who complete a block, as recruited.
3. **Differential selection makes H1 fail for a reason other than the estimator** (finding 6); a failed H1 needs the missingness and fatigue analyses before any conclusion.
4. **θ* and δ are judgements.** The simulation shows their cost; it cannot choose them.
5. **The registered Hoeffding interval is wide** (radius 0.15–0.17 at the planned sizes), so published tiers will be coarse.
6. **Independence between accounts** (one person with two accounts, households) and **remote listening conditions** remain untested assumptions, as in revision 2.
7. **The calibration confirmation is one realisation**; it can reject a frozen rule, not estimate its coverage.

## Sources

- ITU-R BS.1284-2 (general methods for subjective assessment) and BS.1116-3, cited in the v1 protocol, for paired comparison practice. Neither validates this design.
- Hoeffding's inequality with a union bound, as already used by the registered estimators.
- The Wilson score interval, for the Monte Carlo uncertainty of simulated rates.
- The v1 protocol's sources on sampling, stopping and selection bias, and on not forcing a winner.
