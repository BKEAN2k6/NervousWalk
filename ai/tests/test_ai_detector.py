"""Tests for NervousWalk V1 real AI detector (`ai/detector.py`)."""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ai.detector import (
    V1_TERRAIN_CLASSES,
    YOLO_TO_V1_CLASS,
    NervousWalkAIDetector,
    annotate_frame,
    estimate_distance_from_bbox_norm,
    select_primary_terrain_class,
)
from ai.service import resolve_live_url_candidates

SCHEMA_PATH = REPO_ROOT / "shared" / "schemas" / "ai_detection.schema.json"
REPLAY_DIR = REPO_ROOT / "ai" / "samples" / "replay_images"


def _assert_matches_ai_schema(packet: dict) -> None:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    for key in schema["required"]:
        assert key in packet, f"Missing required key: {key}"
    assert packet["schema_version"] == "1.0"
    assert isinstance(packet["timestamp_ms"], int) and packet["timestamp_ms"] >= 0
    assert isinstance(packet["frame_id"], int) and packet["frame_id"] >= 0
    assert packet["camera_status"] in {"ok", "occluded", "disconnected"}
    assert packet["data_source"] in {"live_camera", "replay", "simulation_placeholder"}
    assert isinstance(packet["is_mock"], bool)
    lat = packet.get("inference_latency_ms")
    assert lat is None or (isinstance(lat, (int, float)) and lat >= 0.0)
    for det in packet["detections"]:
        assert det["terrain_class"] in V1_TERRAIN_CLASSES
        assert 0.0 <= det["confidence"] <= 1.0
        b = det["bbox_norm"]
        for k in ("x", "y", "w", "h"):
            assert k in b and 0.0 <= b[k] <= 1.0


def test_v1_class_mapping_and_priority() -> None:
    assert YOLO_TO_V1_CLASS == {
        0: "pothole",
        1: "step",
        2: "uneven_surface",
        3: "uneven_surface",
    }
    assert select_primary_terrain_class([]) == ("normal", None)
    dets = [
        {"terrain_class": "uneven_surface", "confidence": 0.95, "bbox_norm": {"x": 0.1, "y": 0.6, "w": 0.2, "h": 0.2}},
        {"terrain_class": "pothole", "confidence": 0.55, "bbox_norm": {"x": 0.4, "y": 0.4, "w": 0.2, "h": 0.2}},
    ]
    cls, primary = select_primary_terrain_class(dets)
    assert cls == "pothole"
    assert primary is not None


def test_distance_estimation_and_horizon_guard() -> None:
    # Center bottom-edge (y + h = 0.5) at pitch 45 deg, H=1.0m -> ~1.0m
    d = estimate_distance_from_bbox_norm(
        {"x": 0.4, "y": 0.3, "w": 0.2, "h": 0.2},
        camera_height_m=1.0,
        mount_pitch_rad=math.radians(45.0),
        vfov_rad=math.radians(50.0),
    )
    assert d is not None and math.isclose(d, 1.0, abs_tol=0.05)

    # Shallow pitch + top edge -> above horizon guard -> None
    d_sky = estimate_distance_from_bbox_norm(
        {"x": 0.4, "y": 0.0, "w": 0.2, "h": 0.02},
        camera_height_m=1.0,
        mount_pitch_rad=math.radians(10.0),
        vfov_rad=math.radians(60.0),
    )
    assert d_sky is None


def test_onnx_edge_int8_real_replay_and_occlusion() -> None:
    samples = sorted(p for p in REPLAY_DIR.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"})
    assert len(samples) >= 3, f"Expected replay sample images in {REPLAY_DIR}"

    det = NervousWalkAIDetector(mode="yolo_onnx_edge", conf=0.25)
    assert det.active_backend == "yolo_onnx_edge"
    assert det.input_size == (416, 416)

    # Dark frame -> occlusion guard
    dark = np.zeros((480, 640, 3), dtype=np.uint8)
    occ_pkt = det.predict_frame(dark, frame_id=1, data_source="replay")
    _assert_matches_ai_schema(occ_pkt)
    assert occ_pkt["camera_status"] == "occluded"
    assert occ_pkt["detections"] == []
    assert occ_pkt["inference_latency_ms"] is None
    assert occ_pkt["is_mock"] is False

    # Real inference on replay images
    total_dets = 0
    for idx, img_path in enumerate(samples[:6], start=2):
        img = cv2.imread(str(img_path))
        assert img is not None
        pkt = det.predict_frame(img, frame_id=idx, data_source="replay")
        _assert_matches_ai_schema(pkt)
        assert pkt["camera_status"] == "ok"
        assert pkt["is_mock"] is False
        assert pkt["inference_latency_ms"] is not None
        total_dets += len(pkt["detections"])
        ann = annotate_frame(img, pkt, device_label=det.device_label)
        assert ann.shape == img.shape
    assert total_dets >= 1, "Expected at least 1 real hazard detection on replay samples"


def test_auto_mode_and_yolo_pt_schema() -> None:
    samples = sorted(p for p in REPLAY_DIR.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"})
    img = cv2.imread(str(samples[0]))
    assert img is not None

    det_auto = NervousWalkAIDetector(mode="auto", conf=0.25)
    pkt = det_auto.predict_frame(img, frame_id=10, data_source="live_camera")
    _assert_matches_ai_schema(pkt)
    assert pkt["is_mock"] is False
    assert det_auto.active_backend in {"yolo_pt", "yolo_onnx_edge", "yolo_onnx"}


def test_resolve_live_url_candidates() -> None:
    assert resolve_live_url_candidates("http://192.168.1.6:8080") == [
        "http://192.168.1.6:8080",
        "http://192.168.1.6:8080/video",
    ]
    assert resolve_live_url_candidates("http://192.168.1.6:8080/") == [
        "http://192.168.1.6:8080/",
        "http://192.168.1.6:8080/video",
    ]
    assert resolve_live_url_candidates("http://192.168.1.6:8080/video") == [
        "http://192.168.1.6:8080/video"
    ]
    assert resolve_live_url_candidates("rtsp://192.168.1.6:554/stream") == [
        "rtsp://192.168.1.6:554/stream"
    ]
