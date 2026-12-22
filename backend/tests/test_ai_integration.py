"""Integration tests for FastAPI live AI endpoints (`backend/tests/test_ai_integration.py`)."""

from __future__ import annotations

import base64
import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402

REPLAY_DIR = REPO_ROOT / "ai" / "samples" / "replay_images"
V1_CLASSES = {"normal", "uneven_surface", "pothole", "step"}


def test_ai_status_and_metrics_endpoints() -> None:
    with TestClient(app) as client:
        r_health = client.get("/api/health")
        assert r_health.status_code == 200
        assert r_health.json()["status"] == "ok"

        r_st = client.get("/api/ai/status")
        assert r_st.status_code == 200
        st = r_st.json()
        assert st["runtime_available"] is True
        assert st["replay_sample_count"] >= 1
        assert "yolo_onnx_edge" in st["models_available"]

        r_met = client.get("/api/ai/metrics")
        assert r_met.status_code == 200
        metrics = r_met.json()
        assert "models" in metrics or "comparison" in metrics or isinstance(metrics, dict)
        assert len(metrics) >= 1


def test_ai_infer_image_endpoint() -> None:
    sample_files = sorted(p for p in REPLAY_DIR.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"})
    assert sample_files, f"No sample images in {REPLAY_DIR}"
    sample = sample_files[0]
    b64 = base64.b64encode(sample.read_bytes()).decode("ascii")

    with TestClient(app) as client:
        resp = client.post(
            "/api/ai/infer-image",
            json={"filename": sample.name, "image_b64": b64, "mode": "yolo_onnx_edge", "conf": 0.25},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["ai"]["is_mock"] is False
        assert body["ai"]["schema_version"] == "1.0"
        assert body["primary_terrain_class"] in (V1_CLASSES | {"unknown"})
        assert body["safety_state"] in {"caution", "warning", "uncertain", "unavailable"}
        assert "safe path" not in body["message"].lower()
        assert "đường an toàn" not in body["message"].lower() or "không tuyên bố đường an toàn" in body["message"].lower()
        assert len(base64.b64decode(body["annotated_image_b64"])) > 500


def test_live_ai_ws_telemetry_and_occlusion_fault() -> None:
    with TestClient(app) as client:
        # Clear faults first
        client.post("/api/simulation/fault", json={"fault": "clear"})

        # Start live AI on replay samples using lightweight 416 INT8
        r_start = client.post(
            "/api/ai/start",
            json={"mode": "yolo_onnx_edge", "source": "replay_samples", "conf": 0.25},
        )
        assert r_start.status_code == 200
        assert r_start.json()["running"] is True

        # Wait briefly for a real frame
        time.sleep(0.3)

        # Frame endpoint returns valid JPEG
        r_jpg = client.get("/api/ai/frame.jpg")
        assert r_jpg.status_code == 200
        assert r_jpg.headers["content-type"] == "image/jpeg"
        assert len(r_jpg.content) > 500

        # WebSocket telemetry carries real AI (is_mock=False) + simulated IMU (is_mock=True)
        with client.websocket_connect("/ws/telemetry") as ws:
            pkt = ws.receive_json()
            assert pkt["ai"]["is_mock"] is False
            assert pkt["ai_live_active"] is True
            assert pkt["iot"]["is_mock"] is True
            assert pkt["fusion"]["safety_state"] in {"caution", "warning", "uncertain", "unavailable"}

        # Manual camera_occluded fault overrides to unavailable
        client.post("/api/simulation/fault", json={"fault": "camera_occluded"})
        with client.websocket_connect("/ws/telemetry") as ws:
            pkt_occ = ws.receive_json()
            assert pkt_occ["ai"]["camera_status"] == "occluded"
            assert pkt_occ["fusion"]["safety_state"] == "unavailable"

        # Clean up
        client.post("/api/simulation/fault", json={"fault": "clear"})
        r_stop = client.post("/api/ai/stop")
        assert r_stop.status_code == 200
        assert r_stop.json()["running"] is False
