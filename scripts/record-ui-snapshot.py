#!/usr/bin/env python3
"""Record a manually selected screenshot in an offline, content-addressed visual history."""
import argparse
import fcntl
import hashlib
import html
import json
import os
import subprocess
import tempfile
from datetime import date
from pathlib import Path

KEY = ("page", "state", "viewport", "theme")
EVIDENCE = ("date", "release", "source", "note")
SRGB_PROFILE = Path(__file__).resolve().parent / "color" / "sRGB.icc"


def pixels(path):
    data = path.read_bytes()
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        kind = "PNG"
    elif data.startswith(b"\xff\xd8"):
        kind = "JPEG"
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        kind = "WEBP"
    else:
        raise ValueError("Expected a PNG, JPEG or WebP screenshot")
    pam = subprocess.run(
        ["magick", f"{kind}:-[0]", "-auto-orient", "-regard-warnings", "-profile", str(SRGB_PROFILE),
         "-colorspace", "sRGB", "-alpha", "on",
         "-depth", "8", "-strip", "pam:-"], input=data, stdout=subprocess.PIPE, check=True
    ).stdout
    header, separator, raster = pam.partition(b"ENDHDR\n")
    fields = dict(line.split(b" ", 1) for line in header.splitlines()[1:])
    width, height = int(fields[b"WIDTH"]), int(fields[b"HEIGHT"])
    if not separator or fields[b"DEPTH"] != b"4" or len(raster) != width * height * 4:
        raise ValueError("Unexpected RGBA image data")
    digest = hashlib.sha256(f"{width}x{height}/RGBA8\n".encode() + raster).hexdigest()
    return digest, width, height, pam


def replace_bytes(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            out.write(data)
            out.flush()
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)


def view(rows, side, selected):
    options = []
    for i, row in enumerate(rows):
        title = f"{row['date']} · {row['release']}"
        details = f"{row['source']} · {row['width']} × {row['height']}. {row['note']}"
        if row.get("also_observed"):
            confirmations = ", ".join(f"{e['date']} ({e['release']})" for e in row["also_observed"])
            details += f" Also observed on {confirmations}."
        image = f"images/{row['image']}.webp"
        options.append(f'<option value="{image}" data-caption="{html.escape(details, quote=True)}"'
                       f'{" selected" if i == selected else ""}>{html.escape(title)}</option>')
        if i == selected:
            initial_image, initial_details = image, details
    return (f'<figure><label>{side}<select>{"".join(options)}</select></label>'
            f'<a href="{initial_image}" aria-label="Open full-size {side.lower()} screenshot">'
            f'<img src="{initial_image}" alt="{side} screenshot" loading="lazy"></a>'
            f'<figcaption>{html.escape(initial_details)}</figcaption></figure>')


def index_html(rows):
    by_screen = {}
    for row in sorted(rows, key=lambda r: r["date"]):
        by_screen.setdefault(tuple(row[k] for k in KEY), []).append(row)
    sections = []
    for key, group in sorted(by_screen.items()):
        page, state, viewport, theme = map(html.escape, key)
        # Display the latest change on open. The selectors retain the complete history.
        sections.append(f'<section><h2>{page} · {state}</h2><p>{viewport} · {theme}</p><div>'
                        + view(group, "Earlier", max(0, len(group) - 2))
                        + view(group, "Later", len(group) - 1) + '</div></section>')
    return """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>YinYang EQ · Screenshot history</title><style>
:root{color-scheme:light dark;font:100%/1.5 "Source Sans 3",system-ui,sans-serif}
body{margin:0 auto;padding:clamp(1rem,4vw,3.5rem);max-width:96rem}
h1,h2,p,figure{margin:0}h1{font-size:clamp(1.8rem,4vw,3rem);line-height:1.15}
section{border-top:1px solid GrayText;margin-top:2rem;padding-top:1rem}
section>div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.4rem;margin-top:1rem}
figure{min-width:0}label,select,a,img{display:block}select{max-width:100%;min-height:2.5rem;margin:.2rem 0 .6rem;font:inherit}
img{width:auto;max-width:100%;max-height:76vh;object-fit:contain;object-position:top left}
a{width:fit-content;max-width:100%}figcaption{margin-top:.5rem;max-width:70ch}a:focus-visible,select:focus-visible{outline:3px solid Highlight;outline-offset:3px}
@media(max-width:42rem){section>div{grid-template-columns:1fr}}
</style><main><h1>YinYang EQ screenshot history</h1><p>Choose two captures to compare. Open an image to see it at full size.</p>""" + "".join(sections) + """</main>
<script>
for (const select of document.querySelectorAll('select')) {
  select.addEventListener('change', () => {
    const figure = select.closest('figure');
    const option = select.selectedOptions[0];
    figure.querySelector('a').href = option.value;
    figure.querySelector('img').src = option.value;
    figure.querySelector('figcaption').textContent = option.dataset.caption;
  });
}
</script></html>
"""


def add_observation(rows, capture):
    screen = tuple(capture[k] for k in KEY)
    other_screens, observations = [], []
    for row in rows:
        if tuple(row[k] for k in KEY) != screen:
            other_screens.append(row)
            continue
        first = {k: v for k, v in row.items() if k != "also_observed"}
        observations.append(first)
        observations.extend({**first, **e} for e in row.get("also_observed", []))

    # Same-day captures retain insertion order. Replaying an exact dated observation is idempotent.
    if capture in observations:
        return rows

    observations.append(capture)
    observations.sort(key=lambda r: r["date"])
    states = []
    for observation in observations:
        if states and states[-1]["image"] == observation["image"]:
            # Keep the later dated evidence. A future backfill can reveal a change between the two.
            states[-1].setdefault("also_observed", []).append({k: observation[k] for k in EVIDENCE})
        else:
            states.append(dict(observation))
    return sorted(other_screens + states, key=lambda r: r["date"])


def record(args):
    digest, width, height, pam = pixels(args.image)
    capture = {k: getattr(args, k) for k in (*KEY, "release", "source", "note")}
    capture.update(date=args.date.isoformat(), image=digest, width=width, height=height)
    root = args.archive.resolve()
    root.mkdir(parents=True, exist_ok=True)
    (root / "images").mkdir(exist_ok=True)
    with (root / ".record.lock").open("a") as guard:
        fcntl.flock(guard, fcntl.LOCK_EX)
        manifest = root / "history.json"
        rows = json.loads(manifest.read_text()) if manifest.exists() else []
        updated = add_observation(rows, capture)
        if updated is rows:
            if not (root / "images" / f"{digest}.webp").is_file():
                raise ValueError("The archive is missing the matching stored image")
            print("Unchanged pixels; reused the stored image and entry.")
        else:
            target = root / "images" / f"{digest}.webp"
            if not target.exists():
                webp = subprocess.run(
                    ["magick", "pam:-", "-strip", "-define", "webp:lossless=true",
                     "-define", "webp:exact=true", "webp:-"],
                    input=pam, stdout=subprocess.PIPE, check=True
                ).stdout
                replace_bytes(target, webp)
            rows = updated
            replace_bytes(manifest, (json.dumps(rows, indent=2, ensure_ascii=False) + "\n").encode())
            print("Recorded screenshot history.")
        output = index_html(rows).encode()
        index = root / "index.html"
        if not index.exists() or index.read_bytes() != output:
            replace_bytes(index, output)
        print(index)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--archive", type=Path, required=True, help="owner-local output directory")
    for field in KEY:
        parser.add_argument("--" + field, required=True)
    parser.add_argument("--date", required=True, type=date.fromisoformat, help="capture date, YYYY-MM-DD")
    for field in ("release", "source", "note"):
        parser.add_argument("--" + field, required=True)
    try:
        record(parser.parse_args())
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"{parser.prog}: {exc}\n")
