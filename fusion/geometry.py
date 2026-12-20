"""Geometric ground-plane distance estimation and MAE/RMSE utilities for NervousWalk V1."""

from __future__ import annotations

import math
from typing import Iterable, Tuple


def ground_plane_distance_m(camera_height_m: float, depression_angle_rad: float) -> float | None:
    """Estimate horizontal distance (m) from camera height and depression angle (rad).

    Returns None when angle is invalid (<= 0 or >= pi/2) or height <= 0.
    """
    if camera_height_m <= 0:
        return None
    if depression_angle_rad <= 0.05 or depression_angle_rad >= (math.pi / 2 - 0.05):
        return None
    return round(camera_height_m / math.tan(depression_angle_rad), 4)


def compute_mae_rmse(pairs: Iterable[Tuple[float, float]]) -> dict[str, float | int | None]:
    """Compute MAE and RMSE in meters from (predicted_m, ground_truth_m) pairs."""
    items = list(pairs)
    if not items:
        return {"count": 0, "mae_m": None, "rmse_m": None}
    abs_errors = [abs(pred - gt) for pred, gt in items]
    sq_errors = [(pred - gt) ** 2 for pred, gt in items]
    n = len(items)
    return {
        "count": n,
        "mae_m": round(sum(abs_errors) / n, 4),
        "rmse_m": round(math.sqrt(sum(sq_errors) / n), 4),
    }
