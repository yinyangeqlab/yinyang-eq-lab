"""Render the homepage A/B preview from an owner-approved song excerpt.

usage: first-listen-excerpt.py OUTPUT_DIR

The preview plays 4 bars of "EDM Detection Mode" by Kevin MacLeod (CC BY 4.0) from 3:07.584,
exactly 7.5 s at 128 BPM, starting on the kick. The song repeats these bars, so the clip loops
seamlessly. Sound A tilts toward bass and Sound B toward treble, by up to 3.5 dB, and both are
matched to -21 LUFS. The owner approved this excerpt for release on December 3, 2026.

The source is the listening-pool recording, verified against its recorded SHA-256. Owner builds
read the pool's packaged chunks; public clones without the pool download the licensor's published
file instead. package-static-assets.mjs checks the decoded result against the reviewed digests.
"""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import urllib.request
import wave
from pathlib import Path

import numpy as np

KEY = 'kevin-USUAN1500026'
START = 187.584          # seconds into the recording: the loop's first kick, 4 ms early
LENGTH = 7.5             # 4 bars at 128 BPM
RATE = 32000
FADE = .02               # the loop point crossfades into the song's own continuation
PAD = 1.5                # decoded on either side so the cut never lands on a seek boundary

root = Path(__file__).resolve().parents[2]
output = Path(sys.argv[1])
output.mkdir(parents=True, exist_ok=True)
evidence = next(row for row in json.loads((root / 'site/data/listening-pool-license-evidence.json').read_text())
                if row['key'] == KEY)
manifest = json.loads((root / 'site/data/listening-pool-audio-manifest.json').read_text())[KEY]
assert evidence['license_label'] == 'CC BY 4.0' and evidence['sha256'] == manifest['sha256']

scratch = tempfile.TemporaryDirectory()
work = Path(scratch.name)
recording = work / 'source.mp3'
parts = [root / 'public' / part['path'].lstrip('/') for part in manifest['parts']]
if all(part.is_file() for part in parts):
    recording.write_bytes(b''.join(part.read_bytes() for part in parts))
else:
    with urllib.request.urlopen(evidence['file_url'], timeout=60) as response:
        recording.write_bytes(response.read())
if hashlib.sha256(recording.read_bytes()).hexdigest() != evidence['sha256']:
    sys.exit('The homepage excerpt source does not match its recorded SHA-256.')

decoded = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{START + .004 - PAD:.3f}', '-t', f'{LENGTH + 2 * PAD + .2:.1f}',
                          '-i', str(recording), '-ac', '2', '-ar', str(RATE), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
x = np.frombuffer(decoded, '<f4').reshape(-1, 2).astype(float)
first = int(PAD * RATE) - int(.004 * RATE)
n, fade = int(round(LENGTH * RATE)), int(FADE * RATE)
clip = x[first:first + n + fade].copy()
ramp = np.linspace(0, 1, fade)[:, None]
clip[:fade] = clip[:fade] * ramp + clip[n:n + fade] * (1 - ramp)
clip = clip[:n]
freq = np.fft.rfftfreq(n, 1 / RATE)
spectrum = np.fft.rfft(clip, axis=0)
tilt = 3.5 / (1 + (freq / 270) ** 3) - 3.5 / (1 + (2600 / np.maximum(freq, 1)) ** 3)


def write(path, samples):
    with wave.open(str(path), 'wb') as handle:
        handle.setparams((2, 2, RATE, len(samples), 'NONE', 'not compressed'))
        handle.writeframes((samples.clip(-1, 1) * 32767).round().astype('<i2').tobytes())


def loudness(path):
    report = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(path), '-af', 'ebur128', '-f', 'null', '-'],
                            capture_output=True, text=True, check=True)
    return float(re.findall(r'I:\s+(-?\d+\.\d) LUFS', report.stderr)[-1])


for name, sign in (('a', 1), ('b', -1)):
    audio = np.fft.irfft(spectrum * (10 ** (sign * tilt / 20))[:, None], n=n, axis=0)
    path = work / (name + '.wav')
    write(path, audio * .5)
    audio = audio * .5 * 10 ** ((-21 - loudness(path)) / 20)
    write(path, audio)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(path), '-map_metadata', '-1', '-c:a', 'flac',
                    str(work / (name + '.flac'))], check=True)
    target = output / (name + '.flac')
    # Replace rather than overwrite, so a hard-linked copy elsewhere keeps its own bytes.
    target.unlink(missing_ok=True)
    target.write_bytes((work / (name + '.flac')).read_bytes())
