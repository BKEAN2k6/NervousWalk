# Module `ai/` — RGB Terrain Detection (Laptop Inference)

**Owner**: AI/CV Role  
**Status**: **Trained YOLO11n V2 + Calibrated Edge 416 INT8 integrated** (`real_terrain_v2` holdout test `mAP@50 = 0.6751` PT 640 / `0.6367` Edge 416 INT8, real clean-negative `FAR` measured).

## Scope & Strict V1 4-Class Mapping
Output conforms strictly to `../shared/schemas/ai_detection.schema.json` with the 4-class V1 enum:
`["normal", "uneven_surface", "pothole", "step"]`.

| YOLO11n V2 Class ID | Model Class Name | NervousWalk V1 Schema Class |
| ---: | --- | --- |
| `0` | `pothole` | `pothole` |
| `1` | `step_curb` | `step` |
| `2` | `rough_surface` | `uneven_surface` |
| `3` | `obstacle` | `uneven_surface` |

> **Safety Rule:** When a frame is occluded (`gray_mean < 12.0` or `gray_std < 6.0`) or the camera disconnects, this module emits `camera_status="occluded"` / `"disconnected"` with `detections=[]`. It **never** emits `"safe"` or `"Safe path / Đường an toàn"`.

## Bundled Model Artifacts (`ai/models/`)
- `nervouswalk_yolo11n_edge416_int8.onnx` (**2.95 MiB**) — primary lightweight CPU/edge static INT8 QDQ model (`416×416`, 30 Detect/DFL head nodes kept FP32).
- `nervouswalk_yolo11n_best.onnx` (**10.17 MiB**) — full-resolution ONNX FP32 CPU model (`640×640`).
- `nervouswalk_yolo11n_best.pt` (**5.25 MiB**) — PyTorch CUDA/CPU checkpoint (`640×640`).
- `benchmark_report.json` — isolated forward-pass latency benchmarks measured on laptop POC (RTX 4060 / Ryzen 7 7840H).

## Evaluation Summary (`ai/reports/eval_v2_summary.json`)
Tagged **`REAL_OFFLINE_EVAL · NOT 5x3 IMU LAB DATA`** — real holdout RGB detection metrics on `real_terrain_v2` (`3,578` total = `3,338` positive + `240` clean background-only; `600` test = `540` positive + `60` clean negatives):
- **V1 (PT 640):** `mAP@50 = 0.4361`, `pothole = 0.2008`, `FAR = 41/60` (`68.33%`)
- **V2 (PT 640, RTX 4060):** `mAP@50 = 0.6751`, `pothole = 0.5272`, `FAR = 17/60` (`28.33%`)
- **Edge 416 FP32 (ORT CPU):** `mAP@50 = 0.6494`, `pothole = 0.5124`, `FAR = 17/60` (`28.33%`)
- **Edge 416 INT8 (ORT CPU):** `mAP@50 = 0.6367`, `pothole = 0.5084`, `FAR = 19/60` (`31.67%`)

## Privacy-Safe Replay Samples (`ai/samples/replay_images/`)
Contains 12 visually inspected ground/stairs-only images (`4` potholes from IVCNZ, `4` road cracks from RDD2022 `China_MotorBike`, `4` outdoor stairs from Abtinz) plus `manifest.json`. Zero people, zero faces, and zero readable license plates.

## Installation & Unit Tests
```powershell
# Lightweight ONNX CPU runtime
pip install -r ai/requirements.txt

# Run contract & detector tests from repo root
python -m unittest discover -s ai/tests -v
```
*(Optional: install PyTorch CUDA + `ultralytics` to enable `yolo_pt` GPU acceleration on RTX 4060.)*
