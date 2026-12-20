import math
import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from geometry import compute_mae_rmse, ground_plane_distance_m


class TestFusionGeometry(unittest.TestCase):
    def test_45_degree_distance_equals_height(self):
        dist = ground_plane_distance_m(1.0, math.pi / 4)
        self.assertIsNotNone(dist)
        self.assertAlmostEqual(dist, 1.0, places=3)

    def test_invalid_angles_return_none(self):
        self.assertIsNone(ground_plane_distance_m(1.0, 0.0))
        self.assertIsNone(ground_plane_distance_m(1.0, math.pi / 2))
        self.assertIsNone(ground_plane_distance_m(-0.5, 0.5))

    def test_mae_rmse_empty_and_valid(self):
        empty = compute_mae_rmse([])
        self.assertEqual(empty["count"], 0)
        self.assertIsNone(empty["mae_m"])
        res = compute_mae_rmse([(1.1, 1.0), (0.9, 1.0)])
        self.assertEqual(res["count"], 2)
        self.assertAlmostEqual(res["mae_m"], 0.1, places=4)
        self.assertAlmostEqual(res["rmse_m"], 0.1, places=4)


if __name__ == "__main__":
    unittest.main()
