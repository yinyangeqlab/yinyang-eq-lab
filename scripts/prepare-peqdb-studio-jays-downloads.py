#!/usr/bin/env python3
"""Verify links to Jay's Audio's public file pages using pinned metadata only."""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import re


SOURCE = "Jay's Audio"
REPOSITORY = "JaysAudio/JaysAudio.github.io"


def download_index(studio, phone_book_bytes, tree, existing, commit):
    revision = commit["sha"]
    if (not re.fullmatch(r"[0-9a-f]{40}", revision) or tree.get("truncated") is not False
            or commit["tree"]["sha"] != tree["sha"]):
        raise ValueError("Use a pinned revision and its complete public Git tree")
    blobs = {row["path"]: row["sha"] for row in tree["tree"] if row["type"] == "blob"}
    header = f"blob {len(phone_book_bytes)}\0".encode()
    if hashlib.sha1(header + phone_book_bytes).hexdigest() != blobs.get("data/phone_book.json"):
        raise ValueError("Phone book bytes do not match the supplied Git tree")

    labels = defaultdict(list)
    for brand in json.loads(phone_book_bytes):
        for device in brand["phones"]:
            files, suffixes = device["file"], device["suffix"]
            if not isinstance(files, list) or len(files) != len(suffixes) or device.get("prefix"):
                continue
            model = f'{brand["name"]} {device["name"]}'.casefold()
            for stem, suffix in zip(files, suffixes):
                if isinstance(stem, str) and stem and isinstance(suffix, str) and suffix:
                    labels[(model, suffix.casefold())].append(stem)

    historical = {
        (row["leftPath"], row["rightPath"]): (row["sha"], row["rightSha"])
        for row in existing["entries"]
        if row["repository"] == REPOSITORY and row["source"] == SOURCE and row["type"] == "ie"
    }
    matches = []
    for row in studio["entries"]:
        if row["source"] != SOURCE or row["type"] != "ie" or row["recordCount"] != 2:
            continue
        model, variant = row["model"], row["variant"]
        candidates = labels.get((model.casefold(), variant.casefold()), [])
        if len(candidates) != 1:
            continue
        stem = candidates[0]
        if "/" in stem or "\\" in stem:
            continue
        paths = tuple(f"data/audio_db/{stem} {side}.txt" for side in ("L", "R"))
        digests = tuple(blobs.get(path) for path in paths)
        # Require both blobs from Jay's current tree and the older catalog to agree.
        if all(digests) and historical.get(paths) == digests:
            matches.append([model, variant, stem])
    return {"graphVersion": studio["graphVersion"], "revision": revision, "entries": matches}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--studio", type=Path, required=True)
    parser.add_argument("--phone-book", type=Path, required=True)
    parser.add_argument("--tree", type=Path, required=True)
    parser.add_argument("--existing", type=Path, default=Path("site/data/jaysaudio-catalog.json"))
    parser.add_argument("--commit", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = download_index(json.loads(args.studio.read_text()), args.phone_book.read_bytes(),
                            json.loads(args.tree.read_text()), json.loads(args.existing.read_text()),
                            json.loads(args.commit.read_text()))
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(result, output, ensure_ascii=False, indent=2)
        output.write("\n")
    print(f'{len(result["entries"])} verified source file pairs')


if __name__ == "__main__":
    main()
