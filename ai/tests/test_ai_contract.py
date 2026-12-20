import json
import unittest
from pathlib import Path

VALID_CLASSES = {"normal", "uneven_surface", "pothole", "step"}
VALID_CAMERA_STATUS = {"ok", "occluded", "disconnected"}


class TestAIDetectionSample(unittest.TestCase):
    def test_sample_contract(self):
        sample_path = Path(__file__).parent.parent / "samples" / "sample_ai_detection.json"
        data = json.loads(sample_path.read_text(encoding="utf-8"))
        self.assertEqual(data["schema_version"], "1.0")
        self.assertIn(data["camera_status"], VALID_CAMERA_STATUS)
        self.assertIsInstance(data["timestamp_ms"], int)
        self.assertTrue(data["is_mock"])
        for det in data["detections"]:
            self.assertIn(det["terrain_class"], VALID_CLASSES)
            self.assertGreaterEqual(det["confidence"], 0.0)
            self.assertLessEqual(det["confidence"], 1.0)


if __name__ == "__main__":
    unittest.main()
