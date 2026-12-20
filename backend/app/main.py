"""FastAPI + WebSocket backend for NervousWalk V1 MVP (Simulation/Replay Mode)."""

from __future__ import annotations

import asyncio
import math
import random
import time
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.logic import (
    GRAVITY_MPS2,
    TARGET_DISTANCES_M,
    TILT_ANGLES_DEG,
    CameraStatus,
    ImuStatus,
    SimulationState,
    TerrainClass,
    compute_baseline_and_compensated,
    evaluate_safety_state,
)

app = FastAPI(
    title="NervousWalk V1 API",
    version="1.0.0-mvp",
    description=(
        "FastAPI + WebSocket backend for NervousWalk V1. "
        "Simulation telemetry is explicitly tagged MOCK / PLACEHOLDER."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

state = SimulationState()


class SimulationConfigRequest(BaseModel):
    running: bool | None = None
    terrain_class: TerrainClass | None = None
    tilt_deg: float | None = Field(default=None, ge=-30.0, le=30.0)
    target_distance_m: float | None = Field(default=None, ge=0.3, le=3.0)


class FaultRequest(BaseModel):
    fault: str  # "camera_occluded" | "camera_disconnected" | "imu_disconnected" | "calibration_missing" | "clear"


def build_telemetry_packet() -> dict[str, Any]:
    now_ms = int(time.time() * 1000)
    state.frame_id += 1
    pitch_rad = state.tilt_pitch_rad + random.uniform(-0.004, 0.004)
    roll_rad = random.uniform(-0.008, 0.008)

    ai_payload: dict[str, Any] = {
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
        state.target_distance_m,
        pitch_rad if imu_ok else 0.0,
    )
    if state.camera_status != "ok":
        baseline_a, method_b = None, None
    elif not imu_ok or not state.calibrated:
        method_b = None

    fusion_status, safety_state, severity, audio_cue, reason_code, message = evaluate_safety_state(
        camera_status=state.camera_status,
        imu_status=state.imu_status,
        calibrated=state.calibrated,
        terrain_class=state.terrain_class,
        distance_m=method_b if method_b is not None else baseline_a,
    )

    fusion_payload: dict[str, Any] = {
        "schema_version": "1.0",
        "timestamp_ms": now_ms,
        "fusion_status": fusion_status,
        "safety_state": safety_state,
        "terrain_class": state.terrain_class if state.camera_status == "ok" else "unknown",
        "baseline_a_distance_m": baseline_a,
        "method_b_distance_m": method_b,
        "ground_truth_distance_m": state.target_distance_m,
        "tilt_pitch_rad": round(pitch_rad, 5) if imu_ok else None,
        "calibration_applied": bool(imu_ok and state.calibrated and state.camera_status == "ok"),
        "reason_code": reason_code,
        "sync_delta_ms": round(random.uniform(4.0, 14.0), 1)
        if state.camera_status == "ok" and imu_ok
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
        "terrain_class": state.terrain_class if state.camera_status == "ok" else "unknown",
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
    }


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "project": "NervousWalk V1",
        "mode": "simulation_placeholder",
        "is_mock": True,
    }


@app.get("/api/status")
def system_status() -> dict[str, Any]:
    return {
        "running": state.running,
        "camera_status": state.camera_status,
        "imu_status": state.imu_status,
        "calibrated": state.calibrated,
        "terrain_class": state.terrain_class,
        "tilt_pitch_rad": round(state.tilt_pitch_rad, 5),
        "target_distance_m": state.target_distance_m,
        "active_faults": state.faults,
        "is_mock": True,
        "data_source": "simulation_placeholder",
    }


@app.get("/api/experiment/matrix")
def experiment_matrix() -> dict[str, Any]:
    """Return empty 5x3 experimental matrix template (no fabricated MAE/RMSE)."""
    cells = [
        {
            "tilt_deg": tilt,
            "distance_m": dist,
            "baseline_a_mae_m": None,
            "baseline_a_rmse_m": None,
            "method_b_mae_m": None,
            "method_b_rmse_m": None,
            "trial_count": 0,
            "status": "awaiting_real_data",
        }
        for dist in TARGET_DISTANCES_M
        for tilt in TILT_ANGLES_DEG
    ]
    return {
        "note": "No real experimental measurements loaded yet. Upload CSV in Dashboard.",
        "is_mock": False,
        "tilt_angles_deg": list(TILT_ANGLES_DEG),
        "distances_m": list(TARGET_DISTANCES_M),
        "cells": cells,
    }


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


@app.post("/api/simulation/fault")
def inject_fault(req: FaultRequest) -> dict[str, Any]:
    fault = req.fault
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
    return system_status()


@app.websocket("/ws/telemetry")
async def websocket_telemetry(ws: WebSocket) -> None:
    await ws.accept()
    try:
        while True:
            packet = build_telemetry_packet()
            await ws.send_json(packet)
            await asyncio.sleep(0.5 if state.running else 1.0)
    except WebSocketDisconnect:
        return
