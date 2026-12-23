"""Write the small RMS and clipping overview that ships with the player.

The detailed peak files (scripts/prepare-waveform-peaks.py) are fetched when a waveform is
on screen. This overview shows RMS and clipping at once, and still does when that request fails.
Each recording holds 128 steps: left RMS, right RMS (0 to 255) and clipping (bit 1 left, bit 2 right).
"""
import base64, json, math, struct
from pathlib import Path

root = Path(__file__).resolve().parent.parent
peaks = root / "artifacts/waveform-peaks/public/__waveform-peaks"
manifest = json.loads((root / "site/data/listening-pool-audio-manifest.json").read_text())
STEPS = 128
rows = {}
for name, asset in sorted(manifest.items()):
    data = (peaks / f"{asset['sha256']}.bin").read_bytes()
    header = json.loads(data[:1024].rstrip(b"\0 "))
    assert header["version"] == 2 and header["sourceSha256"] == asset["sha256"], name
    level = next(row for row in header["levels"] if row["count"] >= 900 or row is header["levels"][-1])
    bins = list(struct.iter_unpack("<7f", data[level["offset"]:level["offset"] + level["bytes"]]))
    out = bytearray()
    for step in range(STEPS):
        first = min(len(bins) - 1, step * len(bins) // STEPS)
        part = bins[first:max(first + 1, (step + 1) * len(bins) // STEPS)]
        out += bytes(min(255, round(255 * math.sqrt(sum(row[i] ** 2 for row in part) / len(part)))) for i in (4, 5))
        flags = 0
        for row in part:
            flags |= int(row[6])
        out.append(flags)
    rows[name] = base64.b64encode(out).decode()
(root / "site/data/waveform-levels.json").write_text(json.dumps(rows, separators=(",", ":")) + "\n")
print(len(rows), "recordings")
