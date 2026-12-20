#!/usr/bin/env python3
"""Synthetic-only tests for the Studio index and curve builder; no networking."""
import importlib.util
import json
import unittest
from pathlib import Path

module_path = Path(__file__).resolve().parents[2] / "prepare-peqdb-studio-index.py"
spec = importlib.util.spec_from_file_location("studio_index", module_path)
studio = importlib.util.module_from_spec(spec)
spec.loader.exec_module(studio)


def page(index, url="/data/graph-data.bin?v=123"):
    return ('<!doctype html><link id="graph-data-preload" href="' + url + '">'
            '<script>window.__T0__=0; window.__INDEX__ = ' + json.dumps(index) + ';</script>')


def fixture():
    return {
        "IE": {"Reviewer α": {"Headphone A": {"(foam)": [0, 2], "(stock)": [2, 1]}}},
        "OE": {"Reviewer β": {"Headphone A": {"": [3, 6]}}},
    }


class StudioIndex(unittest.TestCase):
    def test_all_metadata_and_no_graph_values(self):
        data = studio.metadata_index(page(fixture()))
        self.assertEqual(data["graphVersion"], "123")
        self.assertEqual(data["graphUrl"], "https://peqdb.com/data/graph-data.bin?v=123")
        self.assertFalse(data["measurementDataIncluded"])
        self.assertEqual(len(data["entries"]), 3)
        self.assertEqual(data["recordCoverage"], {
            "maxExclusive": 9, "unique": 9, "gaps": 0, "overlappingReferences": 0,
        })
        self.assertEqual(data["stats"]["ie"]["variants"], 2)
        self.assertEqual(data["stats"]["oe"]["graphRecordReferences"], 6)
        first = data["entries"][0]
        self.assertEqual(first["source"], "Reviewer α")
        self.assertEqual(first["catalogProvider"], "PEQdB")
        self.assertEqual(first["variant"], "(foam)")
        self.assertIsNone(first["rig"])
        self.assertNotIn("points", first)

    def test_ids_stable_across_graph_version_and_order(self):
        data = fixture()
        original = studio.metadata_index(page(data))["entries"]
        data["IE"]["Reviewer α"]["Headphone A"] = {"(stock)": [0, 1], "(foam)": [1, 2]}
        revised = studio.metadata_index(page(data, "/data/graph-data.bin?v=456"))["entries"]
        self.assertEqual({r["id"] for r in original}, {r["id"] for r in revised})

    def test_invalid_version_host_or_path_rejected(self):
        for url in ("https://example.test/data/graph-data.bin?v=123",
                    "/data/graph-data.bin", "/data/graph-data.bin?v=abc",
                    "http://peqdb.com/data/graph-data.bin?v=123", "/other.bin?v=123"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                studio.metadata_index(page(fixture(), url))

    def test_duplicate_json_rejected(self):
        html = page(fixture()).replace('"IE":', '"IE": {}, "IE":', 1)
        with self.assertRaises(ValueError):
            studio.metadata_index(html)

    def test_malformed_records_rejected(self):
        for record in ([False, 2], [-1, 1], [0, 0], [1, 1.1], [1], [1000000, 1]):
            with self.subTest(record=record), self.assertRaises(ValueError):
                data = fixture()
                data["IE"]["Reviewer α"]["Headphone A"]["(foam)"] = record
                studio.metadata_index(page(data))

    def test_gap_and_alias_reported(self):
        data = fixture()
        data["IE"]["Reviewer α"]["Headphone A"]["(stock)"] = [1, 1]
        data["OE"]["Reviewer β"]["Headphone A"][""] = [4, 6]
        report = studio.metadata_index(page(data))
        self.assertEqual(report["recordCoverage"], {
            "maxExclusive": 10, "unique": 8, "gaps": 2, "overlappingReferences": 1,
        })
        self.assertEqual(len(report["entries"]), 3)

    def test_curve_pack_and_refresh(self):
        index = studio.metadata_index(page(fixture()))
        graph = b"".join(studio.RECORD.pack(0.5, 1., *([i] * 384)) for i in range(9))
        pack, report = studio.prepare_curves(index, graph)
        self.assertEqual(len(pack), 3 * 1568)
        for i, value in enumerate((-.75, 0., 1.75)):
            self.assertEqual(studio.SHAPE.unpack_from(pack, 1568 * i + 32), (value,) * 384)
        self.assertEqual(len(report["changes"]["new"]), 3)
        _, repeat = studio.prepare_curves(index, graph, report)
        self.assertFalse(any(repeat["changes"].values()))
        first, second, _ = [row["id"] for row in index["entries"]]
        del report["records"][second]
        report["records"]["old"] = ""
        _, changed = studio.prepare_curves(index, graph[:776] + graph[:776] + graph[1552:], report)
        self.assertEqual(changed["changes"], {"changed": [first], "new": [second], "removed": ["old"]})
        for bad in (graph[:-1], graph + graph, bytes(len(graph))):
            with self.assertRaises(ValueError):
                studio.prepare_curves(index, bad)

    def test_missing_index_rejected(self):
        with self.assertRaises(ValueError):
            studio.metadata_index("<html></html>")


if __name__ == "__main__":
    unittest.main()
