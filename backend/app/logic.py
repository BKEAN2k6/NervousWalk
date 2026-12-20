"""Pure safety-state and geometric compensation logic for NervousWalk V1."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Literal

TerrainClass = Literal["normal", "uneven_surface", "pothole", "step"]
CameraStatus = Literal["ok", "occluded", "disconnected"]
ImuStatus = Literal["ok", "disconnected", "stale"]
SafetyState = Literal["caution", "warning", "uncertain", "unavailable"]
FusionStatus = Literal["valid", "uncertain", "unavailable"]
Severity = Literal["info", "warning", "critical", "uncertain"]
AudioCue = Literal["none", "double_beep", "rapid_beep", "fault_tone"]

CAMERA_HEIGHT_M = 1.0  # nominal cane-mounted RGB camera height (m)
GRAVITY_MPS2 = 9.81
TILT_ANGLES_DEG = (-20, -10, 0, 10, 20)
TARGET_DISTANCES_M = (0.5, 1.0, 1.5)


@dataclass
class SimulationState:
    running: bool = True
    terrain_class: TerrainClass = "pothole"
    tilt_pitch_rad: float = math.radians(10.0)
    target_distance_m: float = 1.0
    camera_status: CameraStatus = "ok"
    imu_status: ImuStatus = "ok"
    calibrated: bool = True
    frame_id: int = 0
    event_counter: int = 0
    faults: list[str] = field(default_factory=list)


def compute_baseline_and_compensated(
    target_distance_m: float,
    tilt_pitch_rad: float,
    camera_height_m: float = CAMERA_HEIGHT_M,
) -> tuple[float | None, float | None]:
    """Compute theoretical ground-plane distances for demo geometry (NOT real experimental data).

    - Baseline A assumes the cane/camera is at nominal 0 rad tilt (fixed angle).
    - Method B applies IMU pitch compensation.
    """
    if target_distance_m <= 0 or camera_height_m <= 0:
        return None, None
    true_depression_rad = math.atan2(camera_height_m, target_distance_m)
    apparent_depression_rad = true_depression_rad - tilt_pitch_rad
    if apparent_depression_rad <= 0.08 or apparent_depression_rad >= (math.pi / 2 - 0.08):
        return None, round(target_distance_m, 3)

    baseline_a = round(camera_height_m / math.tan(apparent_depression_rad), 3)
    corrected_depression_rad = apparent_depression_rad + tilt_pitch_rad
    method_b = round(camera_height_m / math.tan(corrected_depression_rad), 3)
    return baseline_a, method_b


def evaluate_safety_state(
    camera_status: CameraStatus,
    imu_status: ImuStatus,
    calibrated: bool,
    terrain_class: TerrainClass,
    distance_m: float | None,
) -> tuple[FusionStatus, SafetyState, Severity, AudioCue, str, str]:
    """Enforce NervousWalk V1 safety invariant: NEVER emit 'safe path'."""
    if camera_status == "disconnected":
        return (
            "unavailable",
            "unavailable",
            "uncertain",
            "fault_tone",
            "CAMERA_DISCONNECTED",
            "Mất kết nối camera — trạng thái đường phía trước không khả dụng (unavailable).",
        )
    if camera_status == "occluded":
        return (
            "unavailable",
            "unavailable",
            "uncertain",
            "fault_tone",
            "CAMERA_OCCLUDED",
            "Camera bị che khuất — tạm ngừng kết luận hình học (unavailable).",
        )
    if imu_status != "ok":
        return (
            "uncertain",
            "uncertain",
            "uncertain",
            "fault_tone",
            f"IMU_{imu_status.upper()}",
            "IMU mất kết nối hoặc trễ — không đủ dữ liệu bù nghiêng (uncertain).",
        )
    if not calibrated:
        return (
            "uncertain",
            "uncertain",
            "uncertain",
            "fault_tone",
            "CALIBRATION_MISSING",
            "Thiếu dữ liệu hiệu chuẩn (calibration) — kết quả khoảng cách chưa tin cậy (uncertain).",
        )

    if terrain_class in ("pothole", "step"):
        if distance_m is not None and distance_m <= 1.0:
            return (
                "valid",
                "warning",
                "critical",
                "rapid_beep",
                f"HAZARD_CLOSE_{terrain_class.upper()}",
                f"Phát hiện {terrain_class} ở cự ly gần ({distance_m:.2f} m) — cảnh báo ưu tiên.",
            )
        return (
            "valid",
            "warning",
            "warning",
            "double_beep",
            f"HAZARD_AHEAD_{terrain_class.upper()}",
            f"Phát hiện {terrain_class} phía trước — cần chú ý quan sát.",
        )

    if terrain_class == "uneven_surface":
        return (
            "valid",
            "caution",
            "warning",
            "double_beep",
            "UNEVEN_SURFACE",
            "Bề mặt gồ ghề phía trước — di chuyển thận trọng (caution).",
        )

    return (
        "valid",
        "caution",
        "info",
        "none",
        "NOMINAL_CAUTION",
        "Chưa phát hiện hố/bậc rõ rệt trong khung hình mô phỏng — duy trì trạng thái thận trọng (không tuyên bố đường an toàn).",
    )
