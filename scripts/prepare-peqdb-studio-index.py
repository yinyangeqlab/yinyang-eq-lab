#!/usr/bin/env python3
"""Build a search index and optionally a private, range-readable curve pack from a locally saved, public PEQdB Studio HTML page.

Inputs are local and supplied together by the operator. Never place a curve pack
in Git or static assets. Without --graph only the metadata index is prepared.
"""
import argparse
import hashlib
import json
import math
import struct
import re
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urljoin, urlsplit

STUDIO_URL = "https://peqdb.com/studio/"
ASSIGNMENT = re.compile(r"\bwindow\.__INDEX__\s*=\s*")
MAX_HTML_BYTES = 16_000_000
MAX_RECORDS = 1_000_000


class StudioHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.in_script = False
        self.script = []
        self.index_scripts = []
        self.graph_links = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id") == "graph-data-preload":
            self.graph_links.append(attrs.get("href"))
        if tag == "script" and "src" not in attrs:
            self.in_script = True
            self.script = []

    def handle_data(self, data):
        if self.in_script:
            self.script.append(data)

    def handle_endtag(self, tag):
        if tag == "script" and self.in_script:
            value = "".join(self.script)
            if ASSIGNMENT.search(value):
                self.index_scripts.append(value)
            self.in_script = False
            self.script = []


def unique_object(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError("Duplicate JSON key in catalog")
        obj[key] = value
    return obj


def graph_url(href):
    if not isinstance(href, str):
        raise ValueError("Missing graph-data-preload URL")
    url = urlsplit(urljoin(STUDIO_URL, href))
    version = parse_qs(url.query, strict_parsing=True)
    if (url.scheme != "https" or url.netloc != "peqdb.com"
            or url.path != "/data/graph-data.bin" or url.fragment
            or set(version) != {"v"} or len(version["v"]) != 1
            or not re.fullmatch(r"[0-9]{1,20}", version["v"][0])):
        raise ValueError("Graph blob must be a versioned URL on the original PEQdB host")
    return url.geturl(), version["v"][0]


def extract(html):
    parser = StudioHTML()
    parser.feed(html)
    parser.close()
    if len(parser.graph_links) != 1 or len(parser.index_scripts) != 1:
        raise ValueError("Expected exactly one embedded Studio index and graph preload link")
    graph, version = graph_url(parser.graph_links[0])
    script = parser.index_scripts[0]
    matches = list(ASSIGNMENT.finditer(script))
    if len(matches) != 1:
        raise ValueError("Expected exactly one index assignment")
    raw = script[matches[0].end():]
    index, end = json.JSONDecoder(object_pairs_hook=unique_object).raw_decode(raw)
    if not raw[end:].lstrip().startswith(";"):
        raise ValueError("Index is not a complete JSON assignment")
    return index, graph, version


def label(value, *, allow_empty=False):
    if (not isinstance(value, str) or len(value) > 512
            or (not allow_empty and not value.strip())
            or any(ord(char) < 32 for char in value)):
        raise ValueError("Malformed source, model or variant label")
    return value


def metadata_index(html):
    index, graph, version = extract(html)
    if not isinstance(index, dict) or set(index) != {"IE", "OE"}:
        raise ValueError("Expected separate IE and OE measurement catalogs")
    entries = []
    stats = {}
    intervals = []
    for category in ("IE", "OE"):
        sources = index[category]
        if not isinstance(sources, dict) or not sources:
            raise ValueError("Missing measurement sources")
        variants = models = records = 0
        for source, devices in sources.items():
            label(source)
            if not isinstance(devices, dict) or not devices:
                raise ValueError("Missing source models")
            for model, options in devices.items():
                label(model)
                models += 1
                if not isinstance(options, dict) or not options:
                    raise ValueError("Missing model variants")
                for variant, record in options.items():
                    label(variant, allow_empty=True)
                    if (not isinstance(record, list) or len(record) != 2
                            or any(type(n) is not int for n in record)
                            or record[0] < 0 or record[1] < 1
                            or sum(record) > MAX_RECORDS):
                        raise ValueError("Invalid graph record span")
                    start, count = record
                    stable_key = json.dumps([category, source, model, variant], ensure_ascii=False, separators=(",", ":"))
                    entries.append({
                        "id": "peqdb-" + hashlib.sha256(stable_key.encode("utf-8")).hexdigest(),
                        "type": category.lower(),
                        "model": model,
                        "variant": variant,
                        "source": source,
                        "catalogProvider": "PEQdB",
                        "rig": None,
                        "recordStart": start,
                        "recordCount": count,
                    })
                    intervals.append((start, start + count))
                    variants += 1
                    records += count
        stats[category.lower()] = {"sources": len(sources), "sourceModelPairs": models,
                                   "variants": variants, "graphRecordReferences": records}
    if len({entry["id"] for entry in entries}) != len(entries):
        raise ValueError("Catalog entry IDs collide")
    # Report gaps and overlaps instead of guessing that record counts mean L/R
    # channels or rejecting a legitimate alias reused by multiple source entries.
    end = covered = gaps = overlaps = 0
    for start, stop in sorted(intervals):
        if start > end:
            gaps += start - end
        if start < end:
            overlaps += min(end, stop) - start
        covered += max(0, stop - max(start, end))
        end = max(end, stop)
    return {
        "schema": "peqdb-studio-metadata-v1",
        "source": STUDIO_URL,
        "graphVersion": version,
        "graphUrl": graph,
        "stats": stats,
        "recordCoverage": {"maxExclusive": end, "unique": covered, "gaps": gaps, "overlappingReferences": overlaps},
        "measurementDataIncluded": False,
        "entries": entries,
    }


# Studio's graph format uses 384 equally log-spaced frequencies, 20 Hz to 20 kHz.
# Its displayed combined line averages all records in dB. Record position is
# not a channel label, so a Studio selection must never enable Channel Match.
RECORD = struct.Struct("<ff384h")
SHAPE = struct.Struct("<384f")


def prepare_curves(index, graph, previous=None):
    coverage = index["recordCoverage"]
    if coverage["gaps"] or coverage["overlappingReferences"] or len(graph) != coverage["maxExclusive"] * RECORD.size:
        raise ValueError("Graph and index coverage differ")
    packed = bytearray()
    hashes = {}
    for entry in index["entries"]:
        first, count = entry["recordStart"], entry["recordCount"]
        means = [0.] * 384
        if not 1 <= count <= 64:
            raise ValueError("Unexpected number of source records")
        for position in range(first, first + count):
            scale, offset, *values = RECORD.unpack_from(graph, position * RECORD.size)
            if not (0 < scale < 1 and math.isfinite(offset)):
                raise ValueError("Invalid Studio record header")
            for i, value in enumerate(values):
                means[i] += (scale * value - offset) / count
        if not all(math.isfinite(db) and abs(db) <= 300 for db in means):
            raise ValueError("Invalid Studio response")
        data = SHAPE.pack(*means)
        # The key binds this record to its exact source, type, model and variant.
        identity = bytes.fromhex(entry["id"].removeprefix("peqdb-"))
        packed.extend(hashlib.sha256(identity + data).digest())
        packed.extend(data)
        hashes[entry["id"]] = hashlib.sha256(graph[first * RECORD.size:(first + count) * RECORD.size]).hexdigest()
    prior = previous["records"] if previous else {}
    changes = {"new": sorted(hashes.keys() - prior.keys()), "removed": sorted(prior.keys() - hashes.keys()),
               "changed": sorted(k for k in hashes.keys() & prior.keys() if hashes[k] != prior[k])}
    return packed, {"graphVersion": index["graphVersion"], "graphSha256": hashlib.sha256(graph).hexdigest(),
                    "packSha256": hashlib.sha256(packed).hexdigest(), "records": hashes, "changes": changes}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--html", required=True, type=Path, help="Locally saved PEQdB Studio HTML")
    ap.add_argument("--output", required=True, type=Path, help="New metadata-only JSON output")
    ap.add_argument("--format", choices=("metadata", "catalog"), default="metadata",
                    help="Include record references for review, or build the website search manifest")
    ap.add_argument("--graph", type=Path, help="Versioned graph-data.bin matching the supplied Studio HTML")
    ap.add_argument("--previous", type=Path, help="Previous private pack manifest for a refresh comparison")
    args = ap.parse_args()
    if args.html.stat().st_size > MAX_HTML_BYTES:
        raise SystemExit("HTML input exceeds 16 MB")
    raw = args.html.read_bytes()
    result = metadata_index(raw.decode("utf-8-sig"))
    if args.previous and not args.graph:
        ap.error("--previous requires --graph")
    if args.graph:
        if args.graph.name != f"graph-{result['graphVersion']}.bin":
            ap.error("Use the graph-<version>.bin named by this Studio index")
        previous = json.loads(args.previous.read_text()) if args.previous else None
        pack, report = prepare_curves(result, args.graph.read_bytes(), previous)
        if previous and previous["graphVersion"] == report["graphVersion"] and previous["packSha256"] != report["packSha256"]:
            raise ValueError("The same Studio version has changed. Review the input files.")
        folder = args.output.resolve().parent
        if not folder.is_relative_to((Path(__file__).resolve().parents[1] / "artifacts").resolve()):
            ap.error("Keep private graph output under the ignored artifacts directory")
        for name, payload in ((f"studio-v1-{result['graphVersion']}.bin", pack),
                              ("manifest.json", json.dumps(report, separators=(",", ":")).encode())):
            with (folder / name).open("xb") as dest:
                dest.write(payload)
        print({k: len(v) for k, v in report["changes"].items()})
    with args.output.open("x", encoding="utf-8") as target:
        if args.format == "catalog":
            # One exact source/model/variant per line, without binary offsets or response values.
            target.write('{"graphVersion":' + json.dumps(result["graphVersion"]) + ',"entries":[\n')
            rows = ([entry[key] for key in ("type", "source", "model", "variant")]
                    for entry in result["entries"])
            target.write(",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows))
            target.write("\n]}\n")
        else:
            result["inputHtmlSha256"] = hashlib.sha256(raw).hexdigest()
            result["preparedAt"] = datetime.now(timezone.utc).isoformat()
            json.dump(result, target, ensure_ascii=False, separators=(",", ":"))
            target.write("\n")
    print(json.dumps({"entries": len(result["entries"]), "graphVersion": result["graphVersion"],
                      "stats": result["stats"], "recordCoverage": result["recordCoverage"]}, indent=2))


if __name__ == "__main__":
    main()
