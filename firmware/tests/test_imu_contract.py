import csv
import unittest
from pathlib import Path


class TestIMUSample(unittest.TestCase):
    def test_csv_headers_and_units(self):
        sample_path = Path(__file__).parent.parent / "samples" / "sample_imu_stream.csv"
        with sample_path.open(encoding="utf-8") as f:
            reader = csv.DictReader(f)
            rows = list(reader)
        self.assertGreaterEqual(len(rows), 1)
        expected = {
            "timestamp_ms",
            "ax_mps2",
            "ay_mps2",
            "az_mps2",
            "gx_radps",
            "gy_radps",
            "gz_radps",
            "pitch_rad",
            "roll_rad",
            "calibrated",
            "imu_status",
            "is_mock",
        }
        self.assertTrue(expected.issubset(set(rows[0].keys())))


if __name__ == "__main__":
    unittest.main()
