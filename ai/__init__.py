"""NervousWalk V1 AI module — Real YOLO11n V2 / Edge 416 INT8 inference & live service."""

from .detector import (
    CLASS_PRIORITY,
    V1_TERRAIN_CLASSES,
    YOLO_TO_V1_CLASS,
    NervousWalkAIDetector,
    annotate_frame,
    check_camera_occlusion,
    estimate_distance_from_bbox_norm,
    select_primary_terrain_class,
)
from .service import LiveAIService

__all__ = [
    "CLASS_PRIORITY",
    "LiveAIService",
    "NervousWalkAIDetector",
    "V1_TERRAIN_CLASSES",
    "YOLO_TO_V1_CLASS",
    "annotate_frame",
    "check_camera_occlusion",
    "estimate_distance_from_bbox_norm",
    "select_primary_terrain_class",
]
