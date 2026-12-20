import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from app.logic import compute_baseline_and_compensated, evaluate_safety_state


class TestSafetyAndGeometry(unittest.TestCase):
    def test_camera_occluded_emits_unavailable(self):
        fusion_status, safety_state, _, audio_cue, _, msg = evaluate_safety_state(
            camera_status="occluded",
            imu_status="ok",
            calibrated=True,
            terrain_class="normal",
            distance_m=1.0,
        )
        self.assertEqual(fusion_status, "unavailable")
        self.assertEqual(safety_state, "unavailable")
        self.assertEqual(audio_cue, "fault_tone")
        self.assertNotIn("an toàn", msg.lower().replace("không tuyên bố đường an toàn", ""))

    def test_imu_disconnected_emits_uncertain(self):
        fusion_status, safety_state, _, _, _, _ = evaluate_safety_state(
            camera_status="ok",
            imu_status="disconnected",
            calibrated=True,
            terrain_class="pothole",
            distance_m=1.0,
        )
        self.assertEqual(fusion_status, "uncertain")
        self.assertEqual(safety_state, "uncertain")

    def test_missing_calibration_emits_uncertain(self):
        fusion_status, safety_state, _, _, _, _ = evaluate_safety_state(
            camera_status="ok",
            imu_status="ok",
            calibrated=False,
            terrain_class="step",
            distance_m=0.5,
        )
        self.assertEqual(fusion_status, "uncertain")
        self.assertEqual(safety_state, "uncertain")

    def test_normal_never_claims_safe_path(self):
        _, safety_state, _, _, _, msg = evaluate_safety_state(
            camera_status="ok",
            imu_status="ok",
            calibrated=True,
            terrain_class="normal",
            distance_m=1.0,
        )
        self.assertEqual(safety_state, "caution")
        self.assertNotEqual(safety_state, "safe")
        self.assertIn("không tuyên bố đường an toàn", msg.lower())

    def test_zero_tilt_baseline_matches_method_b(self):
        a, b = compute_baseline_and_compensated(1.0, 0.0)
        self.assertEqual(a, b)

    def test_positive_tilt_compensation_recovers_target(self):
        a, b = compute_baseline_and_compensated(1.0, math.radians(15.0))
        self.assertIsNotNone(a)
        self.assertIsNotNone(b)
        self.assertAlmostEqual(b, 1.0, places=2)
        self.assertNotAlmostEqual(a, 1.0, places=1)


if __name__ == "__main__":
    unittest.main()
