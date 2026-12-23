"""FastAPI + WebSocket backend for NervousWalk V1 MVP (Simulation + Optional Live AI)."""

from __future__ import annotations

import asyncio
import base64
import csv
import io
import json
import math
import os
import random
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field

from app.logic import (
    GRAVITY_MPS2,
    TARGET_DISTANCES_M,
    TILT_ANGLES_DEG,
    SimulationState,
    TerrainClass,
    compute_baseline_and_compensated,
    evaluate_safety_state,
)

ROOT_DIR = Path(__file__).resolve().parents[2]
SCHEMAS_DIR = ROOT_DIR / "shared" / "schemas"
AI_METRICS_PATH = ROOT_DIR / "ai" / "reports" / "eval_v2_summary.json"

if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

try:
    from ai.detector import estimate_distance_from_bbox_norm, select_primary_terrain_class
    from ai.service import LiveAIService

    _AI_IMPORT_ERROR: str | None = None
    ai_service: LiveAIService | None = LiveAIService()
except Exception as _exc:  # pragma: no cover - allows running lean backend without ML deps
    _AI_IMPORT_ERROR = str(_exc)
    ai_service = None
    estimate_distance_from_bbox_norm = None  # type: ignore[assignment]
    select_primary_terrain_class = None  # type: ignore[assignment]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    if ai_service is not None:
        ai_service.stop()


app = FastAPI(
    title="NervousWalk V1 API",
    version="1.2.0-mvp",
    description=(
        "FastAPI + WebSocket backend for NervousWalk V1. "
        "Supports Simulation/Replay mode and real YOLO11n V2 / Edge 416 INT8 AI inference."
    ),
    lifespan=lifespan,
)

_raw_origins = os.getenv("ALLOWED_ORIGINS", "*").strip()
_cors_origins = ["*"] if _raw_origins == "*" else [o.strip() for o in _raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=_cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

state = SimulationState()
uploaded_trials: list[dict[str, Any]] = []
replay_active: bool = False
replay_step: int = 0
last_replay_advance_ts: float = 0.0
REPLAY_INTERVAL_SEC: float = 6.0

REPLAY_SEQUENCE: list[dict[str, Any]] = [
    {"label": "0° · normal · 1.0m", "tilt_deg": 0.0, "terrain_class": "normal", "distance_m": 1.0, "fault": "clear"},
    {"label": "+10° · pothole · 1.0m", "tilt_deg": 10.0, "terrain_class": "pothole", "distance_m": 1.0, "fault": "clear"},
    {"label": "+20° · step · 0.5m", "tilt_deg": 20.0, "terrain_class": "step", "distance_m": 0.5, "fault": "clear"},
    {"label": "Fault · camera_occluded", "tilt_deg": 10.0, "terrain_class": "pothole", "distance_m": 1.0, "fault": "camera_occluded"},
    {"label": "Fault · imu_disconnected", "tilt_deg": 10.0, "terrain_class": "step", "distance_m": 1.0, "fault": "imu_disconnected"},
    {"label": "Recovery · -10° · uneven_surface · 1.5m", "tilt_deg": -10.0, "terrain_class": "uneven_surface", "distance_m": 1.5, "fault": "clear"},
]


class SimulationConfigRequest(BaseModel):
    running: bool | None = None
    terrain_class: TerrainClass | None = None
    tilt_deg: float | None = Field(default=None, ge=-30.0, le=30.0)
    target_distance_m: float | None = Field(default=None, ge=0.3, le=3.0)


class FaultRequest(BaseModel):
    fault: str  # "camera_occluded" | "camera_disconnected" | "imu_disconnected" | "calibration_missing" | "clear"


class ExperimentCsvPayload(BaseModel):
    filename: str = "uploaded.csv"
    csv_text: str


class ReplayRequest(BaseModel):
    enabled: bool


class AIStartRequest(BaseModel):
    mode: str | None = "auto"
    source: str | None = "replay_samples"
    conf: float | None = Field(default=0.30, ge=0.05, le=0.95)


class AIInferImageRequest(BaseModel):
    filename: str = "upload.jpg"
    image_b64: str
    mode: str | None = "auto"
    conf: float | None = Field(default=0.30, ge=0.05, le=0.95)


def _apply_fault(fault: str) -> None:
    if fault == "clear":
        state.camera_status = "ok"
        state.imu_status = "ok"
        state.calibrated = True
        state.faults = []
    elif fault == "camera_occluded":
        state.camera_status = "occluded"
        if fault not in state.faults:
            state.faults.append(fault)
    elif fault == "camera_disconnected":
        state.camera_status = "disconnected"
        if fault not in state.faults:
            state.faults.append(fault)
    elif fault == "imu_disconnected":
        state.imu_status = "disconnected"
        if fault not in state.faults:
            state.faults.append(fault)
    elif fault == "calibration_missing":
        state.calibrated = False
        if fault not in state.faults:
            state.faults.append(fault)


def _calc_mae_rmse(pairs: list[tuple[float, float]]) -> dict[str, Any]:
    if not pairs:
        return {"count": 0, "mae_m": None, "rmse_m": None}
    n = len(pairs)
    mae = sum(abs(p - g) for p, g in pairs) / n
    rmse = math.sqrt(sum((p - g) ** 2 for p, g in pairs) / n)
    return {"count": n, "mae_m": round(mae, 4), "rmse_m": round(rmse, 4)}


def _derive_distance_m(primary_det: dict[str, Any] | None, fallback_dist_m: float) -> float:
    if primary_det is not None and estimate_distance_from_bbox_norm is not None:
        est = estimate_distance_from_bbox_norm(primary_det.get("bbox_norm", {}))
        if est is not None:
            return round(max(0.3, min(3.0, est)), 3)
    return fallback_dist_m


def build_telemetry_packet() -> dict[str, Any]:
    now_ms = int(time.time() * 1000)
    state.frame_id += 1
    pitch_rad = state.tilt_pitch_rad + random.uniform(-0.004, 0.004)
    roll_rad = random.uniform(-0.008, 0.008)

    ai_live_active = False
    ai_device_label: str | None = None
    active_cam_status = state.camera_status
    active_terrain_class: TerrainClass = state.terrain_class
    active_distance_m = state.target_distance_m

    live_pkt = (
        ai_service.get_latest_packet()
        if (ai_service is not None and ai_service.running and state.camera_status == "ok")
        else None
    )

    if live_pkt is not None and select_primary_terrain_class is not None:
        ai_payload: dict[str, Any] = live_pkt
        ai_live_active = True
        ai_device_label = ai_service.device_label if ai_service is not None else None
        active_cam_status = live_pkt.get("camera_status", "ok")
        if active_cam_status == "ok":
            p_cls, p_det = select_primary_terrain_class(live_pkt.get("detections", []))
            active_terrain_class = p_cls  # type: ignore[assignment]
            if p_det is not None:
                active_distance_m = _derive_distance_m(p_det, state.target_distance_m)
    else:
        ai_payload = {
            "schema_version": "1.0",
            "timestamp_ms": now_ms,
            "frame_id": state.frame_id,
            "camera_status": state.camera_status,
            "inference_latency_ms": round(38.0 + random.uniform(-4.0, 6.0), 1)
            if state.camera_status == "ok"
            else None,
            "data_source": "simulation_placeholder",
            "is_mock": True,
            "detections": (
                [
                    {
                        "terrain_class": state.terrain_class,
                        "confidence": 0.0,  # placeholder: never invent fake model accuracy
                        "bbox_norm": {
                            "x": 0.34,
                            "y": round(max(0.28, min(0.68, 0.72 - state.target_distance_m * 0.18)), 3),
                            "w": 0.32,
                            "h": 0.22,
                        },
                    }
                ]
                if state.camera_status == "ok" and state.terrain_class != "normal"
                else []
            ),
        }

    imu_ok = state.imu_status == "ok"
    iot_payload: dict[str, Any] = {
        "schema_version": "1.0",
        "timestamp_ms": now_ms,
        "device_id": "esp32-mpu6050-sim",
        "imu_status": state.imu_status,
        "calibrated": state.calibrated,
        "sample_rate_hz": 50.0 if imu_ok else 0.0,
        "accel_mps2": {
            "x": round(GRAVITY_MPS2 * math.sin(pitch_rad), 3) if imu_ok else 0.0,
            "y": round(GRAVITY_MPS2 * math.sin(roll_rad), 3) if imu_ok else 0.0,
            "z": round(GRAVITY_MPS2 * math.cos(pitch_rad), 3) if imu_ok else 0.0,
        },
        "gyro_radps": {
            "x": round(random.uniform(-0.02, 0.02), 4) if imu_ok else 0.0,
            "y": round(random.uniform(-0.02, 0.02), 4) if imu_ok else 0.0,
            "z": round(random.uniform(-0.01, 0.01), 4) if imu_ok else 0.0,
        },
        "pitch_rad": round(pitch_rad, 5) if imu_ok else None,
        "roll_rad": round(roll_rad, 5) if imu_ok else None,
        "data_source": "simulation_placeholder",
        "is_mock": True,
    }

    baseline_a, method_b = compute_baseline_and_compensated(
        active_distance_m,
        pitch_rad if imu_ok else 0.0,
    )
    if active_cam_status != "ok":
        baseline_a, method_b = None, None
    elif not imu_ok or not state.calibrated:
        method_b = None

    fusion_status, safety_state, severity, audio_cue, reason_code, message = evaluate_safety_state(
        camera_status=active_cam_status,  # type: ignore[arg-type]
        imu_status=state.imu_status,
        calibrated=state.calibrated,
        terrain_class=active_terrain_class,
        distance_m=method_b if method_b is not None else baseline_a,
    )

    fusion_payload: dict[str, Any] = {
        "schema_version": "1.0",
        "timestamp_ms": now_ms,
        "fusion_status": fusion_status,
        "safety_state": safety_state,
        "terrain_class": active_terrain_class if active_cam_status == "ok" else "unknown",
        "baseline_a_distance_m": baseline_a,
        "method_b_distance_m": method_b,
        "ground_truth_distance_m": active_distance_m,
        "tilt_pitch_rad": round(pitch_rad, 5) if imu_ok else None,
        "calibration_applied": bool(imu_ok and state.calibrated and active_cam_status == "ok"),
        "reason_code": reason_code,
        "sync_delta_ms": round(random.uniform(4.0, 14.0), 1)
        if active_cam_status == "ok" and imu_ok
        else None,
        "data_source": "simulation_placeholder",
        "is_mock": True,
    }

    state.event_counter += 1
    alert_payload: dict[str, Any] = {
        "schema_version": "1.0",
        "event_id": f"evt-{state.event_counter:06d}",
        "timestamp_ms": now_ms,
        "severity": severity,
        "safety_state": safety_state,
        "terrain_class": active_terrain_class if active_cam_status == "ok" else "unknown",
        "distance_m": method_b if method_b is not None else baseline_a,
        "audio_cue": audio_cue,
        "message": message,
        "data_source": "simulation_placeholder",
        "is_mock": True,
    }

    return {
        "ai": ai_payload,
        "iot": iot_payload,
        "fusion": fusion_payload,
        "alert": alert_payload,
        "active_faults": state.faults,
        "ai_live_active": ai_live_active,
        "ai_device_label": ai_device_label,
    }


@app.get("/api/health")
def health() -> dict[str, Any]:
    live_running = bool(ai_service is not None and ai_service.running)
    return {
        "status": "ok",
        "project": "NervousWalk V1",
        "mode": "live_ai_sim_imu" if live_running else "simulation_placeholder",
        "ai_backend": os.getenv("NERVOUSWALK_AI_BACKEND", "yolo_onnx_edge"),
        "is_mock": not live_running,
        "ai_runtime_available": ai_service is not None,
    }


@app.get("/api/status")
def system_status() -> dict[str, Any]:
    live_running = bool(ai_service is not None and ai_service.running)
    return {
        "running": state.running,
        "camera_status": state.camera_status,
        "imu_status": state.imu_status,
        "calibrated": state.calibrated,
        "terrain_class": state.terrain_class,
        "tilt_pitch_rad": round(state.tilt_pitch_rad, 5),
        "target_distance_m": state.target_distance_m,
        "active_faults": state.faults,
        "is_mock": not live_running,
        "data_source": "replay" if live_running else "simulation_placeholder",
        "ai_live_active": live_running,
    }


@app.get("/api/ai/status")
def ai_status() -> dict[str, Any]:
    if ai_service is None:
        return {
            "runtime_available": False,
            "running": False,
            "mode": "auto",
            "active_backend": None,
            "model_name": None,
            "device_label": None,
            "source": "replay_samples",
            "conf": 0.30,
            "models_available": {
                "yolo_pt": False,
                "yolo_onnx": False,
                "yolo_onnx_edge": False,
                "yolo_onnx_edge_int8": False,
                "yolo_onnx_edge_fp32": False,
            },
            "replay_sample_count": 0,
            "error": _AI_IMPORT_ERROR,
        }
    return ai_service.status()


@app.post("/api/ai/start")
def ai_start(req: AIStartRequest) -> dict[str, Any]:
    if ai_service is None:
        raise HTTPException(
            status_code=503,
            detail=f"AI runtime unavailable: {_AI_IMPORT_ERROR}. Install ai/requirements.txt.",
        )
    try:
        return ai_service.start(mode=req.mode, source=req.source, conf=req.conf)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/ai/stop")
def ai_stop() -> dict[str, Any]:
    if ai_service is None:
        return ai_status()
    return ai_service.stop()


@app.post("/api/ai/infer-image")
def ai_infer_image(req: AIInferImageRequest) -> dict[str, Any]:
    if ai_service is None:
        raise HTTPException(
            status_code=503,
            detail=f"AI runtime unavailable: {_AI_IMPORT_ERROR}. Install ai/requirements.txt.",
        )
    raw_b64 = req.image_b64.strip()
    if "," in raw_b64 and raw_b64.lower().startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    try:
        img_bytes = base64.b64decode(raw_b64, validate=False)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid base64 image payload: {exc}") from exc

    try:
        ai_packet, annotated_jpeg, _ = ai_service.infer_image_bytes(
            img_bytes=img_bytes,
            filename=req.filename,
            mode=req.mode,
            conf=req.conf,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    cam_status = ai_packet.get("camera_status", "ok")
    if cam_status == "ok" and select_primary_terrain_class is not None:
        primary_cls, primary_det = select_primary_terrain_class(ai_packet.get("detections", []))
        est_dist = (
            _derive_distance_m(primary_det, state.target_distance_m)
            if primary_det is not None
            else None
        )
    else:
        primary_cls = "normal"
        est_dist = None

    _, safety_state, _, _, _, message = evaluate_safety_state(
        camera_status=cam_status,  # type: ignore[arg-type]
        imu_status=state.imu_status,
        calibrated=state.calibrated,
        terrain_class=primary_cls,  # type: ignore[arg-type]
        distance_m=est_dist,
    )
    annotated_b64 = base64.b64encode(annotated_jpeg).decode("ascii")
    return {
        "ai": ai_packet,
        "primary_terrain_class": primary_cls if cam_status == "ok" else "unknown",
        "estimated_distance_m": est_dist,
        "safety_state": safety_state,
        "message": message,
        "annotated_image_b64": annotated_b64,
    }


@app.get("/api/ai/frame.jpg")
def ai_frame_jpg() -> Response:
    if ai_service is None:
        raise HTTPException(status_code=503, detail="AI runtime unavailable.")
    jpeg = ai_service.get_latest_jpeg()
    if not jpeg:
        raise HTTPException(status_code=404, detail="No AI frame available yet. Start /api/ai/start first.")
    return Response(content=jpeg, media_type="image/jpeg")


@app.get("/api/ai/video_feed")
async def ai_video_feed() -> StreamingResponse:
    if ai_service is None:
        raise HTTPException(status_code=503, detail="AI runtime unavailable.")

    async def _gen():
        last_bytes: bytes | None = None
        while True:
            jpeg = ai_service.get_latest_jpeg()
            if jpeg is not None and jpeg is not last_bytes:
                last_bytes = jpeg
                yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpeg + b"\r\n"
            await asyncio.sleep(0.05)

    return StreamingResponse(_gen(), media_type="multipart/x-mixed-replace; boundary=frame")


@app.get("/api/ai/metrics")
def ai_metrics() -> dict[str, Any]:
    if not AI_METRICS_PATH.exists():
        raise HTTPException(
            status_code=404,
            detail="ai/reports/eval_v2_summary.json not found.",
        )
    return json.loads(AI_METRICS_PATH.read_text(encoding="utf-8"))


@app.get("/api/schemas")
def list_schemas() -> dict[str, Any]:
    """Serve the 4 shared JSON schemas directly from shared/schemas/."""
    result: dict[str, Any] = {}
    if SCHEMAS_DIR.exists():
        for path in sorted(SCHEMAS_DIR.glob("*.schema.json")):
            result[path.stem.replace(".schema", "")] = json.loads(path.read_text(encoding="utf-8"))
    return {"schema_version": "1.0", "schemas": result}


@app.get("/api/experiment/matrix")
def experiment_matrix() -> dict[str, Any]:
    """Return 5x3 experimental matrix computed strictly from uploaded CSV trials (never fake)."""
    cells = []
    for dist in TARGET_DISTANCES_M:
        for tilt in TILT_ANGLES_DEG:
            matched = [
                r
                for r in uploaded_trials
                if abs(r["ground_truth_m"] - dist) < 0.05 and abs(r["tilt_deg"] - tilt) < 1.0
            ]
            stats_a = _calc_mae_rmse(
                [(r["baseline_a_m"], r["ground_truth_m"]) for r in matched if r["baseline_a_m"] is not None]
            )
            stats_b = _calc_mae_rmse(
                [(r["method_b_m"], r["ground_truth_m"]) for r in matched if r["method_b_m"] is not None]
            )
            cells.append(
                {
                    "tilt_deg": tilt,
                    "distance_m": dist,
                    "baseline_a_mae_m": stats_a["mae_m"],
                    "baseline_a_rmse_m": stats_a["rmse_m"],
                    "method_b_mae_m": stats_b["mae_m"],
                    "method_b_rmse_m": stats_b["rmse_m"],
                    "trial_count": len(matched),
                    "status": "loaded" if matched else "awaiting_real_data",
                }
            )
    overall_a = _calc_mae_rmse(
        [(r["baseline_a_m"], r["ground_truth_m"]) for r in uploaded_trials if r["baseline_a_m"] is not None]
    )
    overall_b = _calc_mae_rmse(
        [(r["method_b_m"], r["ground_truth_m"]) for r in uploaded_trials if r["method_b_m"] is not None]
    )
    return {
        "note": (
            "Computed from uploaded experimental CSV."
            if uploaded_trials
            else "No real experimental measurements loaded yet. Upload CSV in Dashboard."
        ),
        "is_mock": False,
        "total_rows": len(uploaded_trials),
        "overall": {"baseline_a": overall_a, "method_b": overall_b},
        "tilt_angles_deg": list(TILT_ANGLES_DEG),
        "distances_m": list(TARGET_DISTANCES_M),
        "cells": cells,
    }


@app.post("/api/experiment/upload")
def upload_experiment_csv(payload: ExperimentCsvPayload) -> dict[str, Any]:
    """Parse uploaded CSV of real experimental trials and compute server-side MAE/RMSE."""
    reader = csv.DictReader(io.StringIO(payload.csv_text.strip()))
    required = {"tilt_deg", "ground_truth_m"}
    if not reader.fieldnames or not required.issubset(set(f.strip() for f in reader.fieldnames)):
        raise HTTPException(
            status_code=400,
            detail="CSV must include headers: tilt_deg, ground_truth_m, baseline_a_m, method_b_m",
        )
    parsed: list[dict[str, Any]] = []
    for row in reader:
        try:
            tilt = float(row["tilt_deg"])
            gt = float(row["ground_truth_m"])
        except (TypeError, ValueError, KeyError):
            continue
        raw_a = (row.get("baseline_a_m") or "").strip()
        raw_b = (row.get("method_b_m") or "").strip()
        try:
            val_a = float(raw_a) if raw_a != "" else None
        except ValueError:
            val_a = None
        try:
            val_b = float(raw_b) if raw_b != "" else None
        except ValueError:
            val_b = None
        parsed.append(
            {
                "tilt_deg": tilt,
                "ground_truth_m": gt,
                "baseline_a_m": val_a,
                "method_b_m": val_b,
                "terrain_class": (row.get("terrain_class") or "unknown").strip(),
            }
        )
    if not parsed:
        raise HTTPException(status_code=400, detail="No valid numeric rows found in CSV.")
    uploaded_trials.clear()
    uploaded_trials.extend(parsed)
    return {"filename": payload.filename, **experiment_matrix()}


@app.post("/api/experiment/reset")
def reset_experiment() -> dict[str, Any]:
    uploaded_trials.clear()
    return experiment_matrix()


@app.post("/api/simulation/config")
def update_config(req: SimulationConfigRequest) -> dict[str, Any]:
    if req.running is not None:
        state.running = req.running
    if req.terrain_class is not None:
        state.terrain_class = req.terrain_class
    if req.tilt_deg is not None:
        state.tilt_pitch_rad = math.radians(req.tilt_deg)
    if req.target_distance_m is not None:
        state.target_distance_m = req.target_distance_m
    return system_status()


@app.post("/api/simulation/replay")
def set_replay(req: ReplayRequest) -> dict[str, Any]:
    global replay_active, replay_step, last_replay_advance_ts
    replay_active = req.enabled
    if replay_active:
        replay_step = 0
        last_replay_advance_ts = 0.0
        state.running = True
    return {
        "replay_active": replay_active,
        "sequence_length": len(REPLAY_SEQUENCE),
        **system_status(),
    }


@app.post("/api/simulation/fault")
def inject_fault(req: FaultRequest) -> dict[str, Any]:
    _apply_fault(req.fault)
    return system_status()


@app.websocket("/ws/telemetry")
async def websocket_telemetry(ws: WebSocket) -> None:
    global replay_step, last_replay_advance_ts
    await ws.accept()
    try:
        while True:
            current_label: str | None = None
            if replay_active:
                now = time.monotonic()
                if last_replay_advance_ts == 0.0 or (now - last_replay_advance_ts) >= REPLAY_INTERVAL_SEC:
                    idx = replay_step % len(REPLAY_SEQUENCE)
                    step_cfg = REPLAY_SEQUENCE[idx]
                    state.tilt_pitch_rad = math.radians(step_cfg["tilt_deg"])
                    state.terrain_class = step_cfg["terrain_class"]
                    state.target_distance_m = step_cfg["distance_m"]
                    _apply_fault(step_cfg["fault"])
                    replay_step += 1
                    last_replay_advance_ts = now
                shown_idx = (replay_step - 1) % len(REPLAY_SEQUENCE)
                current_label = f"Bước {shown_idx + 1}/{len(REPLAY_SEQUENCE)}: {REPLAY_SEQUENCE[shown_idx]['label']}"
            packet = build_telemetry_packet()
            packet["replay_active"] = replay_active
            packet["replay_label"] = current_label
            await ws.send_json(packet)
            await asyncio.sleep(0.5 if state.running else 1.0)
    except WebSocketDisconnect:
        return
