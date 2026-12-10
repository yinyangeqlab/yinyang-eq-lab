"""Exercise the screenshot history CLI using synthetic pixels and disposable archives."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[2]
SRGB = SCRIPTS / "color" / "sRGB.icc"


def swapped_primaries(profile):
    """Create a valid RGB profile with the red and blue sRGB primaries exchanged."""
    data = bytearray(profile.read_bytes())
    tag_count = int.from_bytes(data[128:132], "big")
    for offset in range(132, 132 + 12 * tag_count, 12):
        tag = data[offset:offset + 4]
        if tag == b"rXYZ":
            data[offset:offset + 4] = b"bXYZ"
        elif tag == b"bXYZ":
            data[offset:offset + 4] = b"rXYZ"
    data[84:100] = bytes(16)  # The optional profile ID belongs to the original.
    return data


class SnapshotHistoryTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    def screenshot(self, name, color, profile=None):
        image = self.root / (name + ".png")
        tag = ["-profile", profile, "-define", "png:preserve-iCCP=true"] if profile else []
        subprocess.run(["magick", "-size", "1x1", "xc:" + color, *tag, "PNG32:" + str(image)], check=True)
        return image

    def record(self, archive, image, day):
        subprocess.run([
            sys.executable, SCRIPTS / "record-ui-snapshot.py", image, "--archive", archive,
            "--page", "Homepage", "--state", "Landing", "--viewport", "Desktop", "--theme", "Dark",
            "--date", f"2026-12-{day:02}", "--release", f"r{day}", "--source", "Fixture", "--note", image.stem,
        ], check=True, stdout=subprocess.DEVNULL)

    def test_backfilled_change_preserves_both_observations(self):
        a = self.screenshot("A", "#cc8742")
        b = self.screenshot("B", "#4287cc")
        ordered = self.root / "ordered"
        backfilled = self.root / "backfilled"
        sequences = [
            (ordered, [(a, 1), (b, 2), (a, 3)]),
            (backfilled, [(a, 1), (a, 3), (a, 3), (b, 2)]),
        ]
        for archive, dates in sequences:
            for image, day in dates:
                self.record(archive, image, day)
            rows = json.loads((archive / "history.json").read_text())
            self.assertEqual([(r["release"], r["note"]) for r in rows], [("r1", "A"), ("r2", "B"), ("r3", "A")])
            self.assertEqual(rows[0]["image"], rows[2]["image"])
            self.assertNotEqual(rows[0]["image"], rows[1]["image"])
            self.assertEqual(len(list((archive / "images").glob("*.webp"))), 2)
            index = (archive / "index.html").read_text()
            self.assertIn(" selected>2026-12-02 · r2</option>", index)
            self.assertIn(" selected>2026-12-03 · r3</option>", index)

        for image, day in [(a, 3), (b, 2), (a, 1)]:
            self.record(backfilled, image, day)
        for filename in ["history.json", "index.html"]:
            self.assertEqual((ordered / filename).read_bytes(), (backfilled / filename).read_bytes())

    def test_profiles_compare_rendered_rgba_and_reuse_equivalent_untagged_capture(self):
        swapped = self.root / "swapped.icc"
        swapped.write_bytes(swapped_primaries(SRGB))
        standard = self.screenshot("standard", "#cc874280", SRGB)
        tagged = self.screenshot("swapped", "#cc874280", swapped)
        untagged = self.screenshot("untagged", "#4287cc80")
        archive = self.root / "colors"
        for day, image in enumerate([standard, tagged, untagged], 1):
            self.record(archive, image, day)

        rows = json.loads((archive / "history.json").read_text())
        self.assertEqual([row["release"] for row in rows], ["r1", "r2"])
        self.assertEqual([entry["release"] for entry in rows[1]["also_observed"]], ["r3"])
        images = archive / "images"
        self.assertEqual(len(list(images.glob("*.webp"))), 2)
        for row, rgba in zip(rows, ["cc874280", "4287cc80"]):
            stored = images / (row["image"] + ".webp")
            pixels = subprocess.check_output(["magick", stored, "-depth", "8", "rgba:-"])
            self.assertEqual(pixels, bytes.fromhex(rgba))


if __name__ == "__main__":
    unittest.main()
