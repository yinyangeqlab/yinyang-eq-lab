# A/B EQs

[A/B EQs](https://yinyangeq.com/eq-compare) plays the same recording through two EQ presets so you can switch between them. You don't need a headphone measurement.

## Compare two presets

1. Choose the headphones you're using.
2. Load a saved EQ or a parametric EQ text file on each side. **Original sound** plays without a preset.
3. Pick a song from the library or open one from your device.
4. Press **A** or **B** to switch while the song plays.

You can also select two presets under **Saved EQs** and choose **Compare blind**.

## Listen blind

A blind session hides the preset names and shuffles A and B for each trial. Listen to both sides to unlock voting, then choose A, B or a tie. The results appear after the last trial. They're personal preference counts, not a test of statistical significance.

## Loudness

**Settings → Loudness** matches the estimated loudness after each EQ. It measures the loop when one is active and the whole song otherwise. The default, **Loudest**, uses the highest shared level the song’s peaks allow. You can also choose −14, −16 or −18 LUFS, or Off. With matching off, the presets keep their relative levels. Matched loudness estimates don't guarantee that two presets sound equally loud.

If your headphones have a channel correction available, **Channel Balance** applies it to both sides by default. You can turn it off before starting a blind session. The player warns you when a preset is tagged for a different headphone.

## Preset files

- Equalizer APO and Peace parametric text: `Preamp:` with peak (PK/PEQ), low-shelf (LS/LSC) and high-shelf (HS/HSC) filters.
- Two-channel text with `CH: 0` and `CH: 1` sections. Both are required.
- Up to 40 enabled filters per channel, from 10 to 24,000 Hz, with −30 to +30 dB gain and Q from 0.01 to 20.

Specify Q for every shelf. When it's missing, the importer assumes about 0.707. Files that use unsupported commands are rejected with an explanation.
