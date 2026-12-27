# Community Preferences reference checks — version 2 analysis plan

Implementation: `uniform-reference-fixed10-v2`, catalog period suffix `unrestricted-targets-v2`. This plan supplements [version 1](COMMUNITY_VALIDATION_PROTOCOL_2026-10-19.md), which says "version changes require a fresh analysis plan". It covers what version 2 changed. Everything else in version 1 still applies (see the last section).

Owner decision, December 4, 2026: keep version 2's unrestricted catalogs, and report curves that match the listener's headphone type separately from curves that don't.

Registration: committed before any version 2 reference block. On December 7, 2026, at 09:31 UTC, the owner reported that "Load pilot catalogs" on the owner research page showed no catalogs. A catalog is created when the first block starts, so no block existed. The commit date is the only timestamp; this plan was not pushed when committed.

No collection, analysis of participant data or numerical release is authorized by this document.

## Basis

Source: live update248, `92e6ef2`. `site/lib/community-reference.ts`, `site/lib/target-type.ts`, `site/lib/target-context-version.ts` and `site/lib/community-pilot.ts` are unchanged from update247 `3c62731`, where they were first read. This plan is stale for those files if they change.

Review of a8908e9 against 87b3f81 (December 25, 2026): the server checks that the frozen targets are still available before starting or accepting a block. It also rejects answers from a closed month. The catalog, assignment method and analysis in this protocol still apply.

## What version 2 changed

- **Version 1:** "Reference-system labels must match the selected measurement; Unknown targets are excluded from this reference stream."
- **Version 2** does neither. Every approved curve not owned by the owner or the test account enters every catalog, whatever its headphone-type label, its rig label, or Unknown. `site/lib/target-type.ts` keeps those labels as provenance only.
- The change was decided on October 29, 2026 ([decision record](https://github.com/yinyangeqlab/yinyang-eq-lab/blob/a599f7fb9062fdfb62a611127998ecc605565b61/docs/reviews/2026-10-29-walkthrough-fixes.md)): "Target eligibility no longer depends on target headphone category or source rig." It is in every published source since update132 (November 7, 2026).
- Catalogs are still frozen per month, per listener headphone type and per declared listener rig.

## Definitions

- **Listener type:** the catalog's headphone type, `ie` or `oe`, from the listener's setup.
- **Listener rig:** the block's declared reference-system label, normalized as `referenceSystem()` does (trimmed, single spaces, lowercase). It is part of the catalog period.
- **Curve type label:** `targetHeadphoneType()` for the curve, which tries the explicit headphone type, then the attached measurement's type, then the curve name. It can return no label.
- **Curve rig label:** `targets.reference_system`, normalized the same way. It is `Unknown` when not given.
- **Labels are frozen.** Both labels are inputs to `targetContextVersion()`, which the catalog stores. A label change stops the block ("A reference target changed or became unavailable"), so any usable evidence was answered under the labels that are current at analysis. Use the pilot summary's validity rules in `site/lib/community-pilot.ts`.

Each curve in a block falls into one class for type and one class for rig:

| Class | Type | Rig |
|---|---|---|
| Matching | label equals the listener type | label equals the listener rig |
| Unlabelled | no label | `Unknown` |
| Other | the other headphone type | a different declared rig |

Pair classes:

- **Matched pair:** neither curve is Other.
- **Mixed pair:** exactly one curve is Other.
- **Both-other pair:** both curves are Other.

Type is the main split. Rig is secondary, because rig labels are free text and matching labels does not verify calibration (a limit version 1 already states).

## Analyses

Use complete blocks only, as in version 1, for every analysis below. A skip or missing answer removes the whole block, never just the pair.

### Primary: unchanged

The version 2 full-catalog estimand: each curve's average account preference against a uniform mix of all other curves in the catalog. Every curve stays in. Each curve's row shows its type class and rig class.

### Secondary A: matched curves only (type)

Use only matched pairs. Each of a block's 10 pairs is drawn independently and uniformly from all pairs (`randomIndex(pairs.length)` in `startReference`). So the matched pairs in a block are a uniform sample of the matched sub-catalog's pairs, and how many land there depends only on the randomization, not on answers.

- **Estimand:** each Matching or Unlabelled curve's average account preference against a uniform mix of the other Matching or Unlabelled curves in the catalog.
- **Estimator:** let `K_m` be the number of Matching or Unlabelled curves in the catalog. In a block with `m ≥ 1` matched pairs, a matched trial involving curve i contributes `(K_m/2)·s/m`, with s = 1, 0 or 0.5. Blocks with `m = 0` contribute nothing here; report how many there were.
- **Averaging and intervals:** average equally across contributing accounts. Use the version 1 bounded-vector Hoeffding union bound over the `K_m` curves; each account's component lies in `[0, K_m/2]`.
- **Assumption:** answers to matched pairs aren't affected by mismatched pairs earlier in the same block. This is the stationary-response assumption version 1 already makes.

### Secondary B: mixed pairs (type)

For each listener type, report the share of mixed pairs won by the Other curve. Ties count as half and are also reported separately.

- Compute each account's share over its own mixed pairs, then average equally across accounts with at least one mixed pair.
- Report a one-sided 95% Hoeffding upper bound over accounts: mean + `sqrt(ln(20)/(2n))`.
- For this share only, pool months within version 2. The share is a property of the type mismatch, not of one month's catalog.
- Report the number of both-other pairs. No preference summary is needed for them.

### Secondary C: rig

Repeat A and B with rig classes. Also report how many curves are `Unknown`, and show their results in the primary table.

### Private diagnostics added

Skip and stop counts by pair class (matched, mixed, both-other), alongside version 1's diagnostics. If listeners skip mixed pairs more often, complete-case selection removes more of those blocks.

## Declared trigger for a future filter

For listener type T, filtering out curves made for the other type becomes a **candidate** for a new method version only when both of these hold:

1. there are at least 50 complete blocks for T in version 2
2. Secondary B's one-sided 95% upper bound on the Other curves' share is below 0.30

With 50 accounts the bound is the mean plus about 0.17, so this means the Other curve wins about 13% of mixed pairs or fewer.

Meeting the trigger changes nothing by itself. The owner decides. Any change starts at a month boundary as a new method version with its own catalogs, and its results are never pooled with version 2. Not meeting the trigger means keeping version 2.

The same trigger applies to rig. A rig filter also needs a check of how consistently the free-text rig labels are used.

## Carried over from version 1 unchanged

- Consent eligibility and exclusions as in `site/lib/community-pilot.ts`.
- Complete-block primary analysis; skips and stops never counted as losses; ties scored as 0.5 and reported.
- Equal weight per linked account; Hoeffding intervals as conditional, conservative diagnostics.
- No forced winner; cycles and overlapping bands are reported as such.
- Private diagnostics.
- All five requirements before any public numerical release, including measurement/reference compatibility in the independent listening study.

## Amendment 1: rig labels and picks at the end of a block

Owner decisions, December 7, 2026 ("Accept all three"; the rig name table, "Approve the list"): accept listeners whose rig isn't known, map spellings of the same rig to one name, and show listeners their picks when a block is finished.

Registration: committed before any version 2 reference block. On December 7, 2026, at 11:41 UTC, with the owner's approval, Claude read the community pilot panel on the owner research page after "Load pilot catalogs" had been pressed: it listed no catalogs and no reference blocks. A catalog is created when the first block starts, so no block existed. The commit date is the only timestamp; this amendment was not pushed when committed.

Implementation: `site/lib/reference-rig.ts` and `referenceSystem()` and `nextReference()` in `site/lib/community-reference.ts`, built on branch `work/community-participation` and not yet committed when this amendment was written. The rules above this section apply until the first release that contains them.

### Listener rig

- Normalize the label as before (trimmed, single spaces, lowercase), then look it up in the rig name table below. A label in the table becomes the table's name. Any other label keeps its normalized form.
- A label that names no rig becomes `unknown`. Listeners with an `unknown` rig get their own catalog per headphone type and month. This replaces "declared" in the Definitions.
- A label that isn't text, is longer than 120 characters or contains control characters is refused.

### Analyses

- `unknown` catalogs are analysed like any other catalog in the Primary analysis and Secondaries A and B.
- They are left out of Secondary C (rig) and reported with their own count.
- Curve rig labels use the same table for the Secondary C classes. Curve labels that name no rig remain Unlabelled.

### Changing the table

The table is part of the method. Changing it needs a new amendment, and the change takes effect at a month boundary.

### When this takes effect

From the release that ships it. If a block already exists by then in a catalog this amendment would rename (a rig in the table under another spelling, or "rig not listed by source"), release it at the start of a month instead, so one month's catalogs are never split.

### Picks at the end of a block

- Listeners see the curve names and their own answers only after every pair in the block has an answer, skips included. Answers can't change after that.
- Names are the curves' current names. Curves that are no longer approved aren't named.
- No group numbers are shown.

### Recruitment changes to record

Record the date each of these goes live, and report completion, skip and stop rates before and after it:

- picks at the end of a block
- the "Turn on Community sharing" button on the Community page
- the invite after Blind and Personal results
- the rewritten Community page copy
- every outside recruitment post, with where it was posted

### Rig name table

| Name | Spellings |
|---|---|
| `711` | 711, iec 711, iec-711, iec711, iec 60318-4, iec60318-4, 60318-4 |
| `5128` | 5128, b&k 5128, bk 5128, bruel & kjaer 5128, brüel & kjær 5128, bruel and kjaer 5128 |
| `gras 43ac` | gras 43ac, gras gras 43ac |
| `unknown` | an empty label, unknown, unspecified, none, rig not listed by source |

Every other label keeps its own catalog. That includes different hardware that might later be grouped into families: the KEMAR pinna variants (KB501x + 711, KB006x + 711, KB500x + 711, plain KEMAR), GRAS 45BC and 45BC-10, GRAS 43ACB and 43AG, GRAS RA0045, HMS II.3, EarEqual BCR and clone couplers.
