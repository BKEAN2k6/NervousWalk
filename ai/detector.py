"""Standalone NervousWalk V1 terrain hazard detector (`ai/detector.py`).

Design invariants:
- Strictly conforms to ``shared/schemas/ai_detection.schema.json`` (v1.0).
- V1 4-class enum: ``["normal", "uneven_surface", "pothole", "step"]``.
- Mapping from YOLO11n V2 classes:
    ``0: pothole -> "pothole"``
    ``1: step_curb -> "step"``
    ``2: rough_surface -> "uneven_surface"``
    ``3: obstacle -> "uneven_surface"``
- Zero hard dependency on PyTorch: if only ``onnxruntime`` + ``opencv`` + ``numpy``
  are installed, ``mode="auto"`` cleanly selects ``yolo_onnx_edge`` (416 INT8) or
  ``yolo_onnx`` (640 FP32). If ``ultralytics`` + CUDA are available, ``mode="auto"``
  prefers ``yolo_pt`` on CUDA.
- Occlusion guard: ``gray_mean < 12.0`` or ``gray_std < 6.0`` yields
  ``camera_status="occluded"``, ``detections=[]``, ``inference_latency_ms=None``.
- Safety invariant (``AGENTS.md``): NEVER emit "safe", "safe path", or "đường an toàn".
"""

from __future__ import annotations

import logging
import math
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np

logger = logging.getLogger(__name__)

AI_DIR = Path(__file__).resolve().parent
MODELS_DIR = AI_DIR / "models"

DEFAULT_PT_PATH = MODELS_DIR / "nervouswalk_yolo11n_best.pt"
DEFAULT_ONNX_640_PATH = MODELS_DIR / "nervouswalk_yolo11n_best.onnx"
DEFAULT_ONNX_EDGE_INT8_PATH = MODELS_DIR / "nervouswalk_yolo11n_edge416_int8.onnx"
DEFAULT_ONNX_EDGE_FP32_PATH = MODELS_DIR / "nervouswalk_yolo11n_edge416_fp32.onnx"

V1_TERRAIN_CLASSES: tuple[str, ...] = ("normal", "uneven_surface", "pothole", "step")

YOLO_TO_V1_CLASS: dict[int, str] = {
    0: "pothole",
    1: "step",
    2: "uneven_surface",
    3: "uneven_surface",
}

CLASS_PRIORITY: dict[str, int] = {
    "pothole": 3,
    "step": 3,
    "uneven_surface": 2,
    "normal": 1,
}

# BGR colors for frame annotation
CLASS_COLORS_BGR: dict[str, tuple[int, int, int]] = {
    "pothole": (68, 68, 239),         # Red
    "step": (24, 138, 245),           # Orange
    "uneven_surface": (34, 190, 245), # Amber
    "normal": (140, 160, 180),        # Slate
}

MODE_ALIASES: dict[str, str] = {
    "auto": "auto",
    "yolo_pt": "yolo_pt",
    "yolo": "yolo_pt",
    "pt": "yolo_pt",
    "pytorch": "yolo_pt",
    "yolo_onnx": "yolo_onnx",
    "onnx": "yolo_onnx",
    "yolo_onnx_edge": "yolo_onnx_edge",
    "onnx_edge": "yolo_onnx_edge",
    "edge": "yolo_onnx_edge",
    "edge416": "yolo_onnx_edge",
    "int8": "yolo_onnx_edge",
}


def normalize_mode(mode: str | None) -> str:
    raw = (mode or "auto").strip().lower()
    return MODE_ALIASES.get(raw, raw)


def available_models(models_dir: Path | None = None) -> dict[str, bool]:
    """Check which packaged model files exist on disk."""
    mdir = models_dir or MODELS_DIR
    pt_ok = (mdir / DEFAULT_PT_PATH.name).exists()
    onnx640_ok = (mdir / DEFAULT_ONNX_640_PATH.name).exists()
    int8_ok = (mdir / DEFAULT_ONNX_EDGE_INT8_PATH.name).exists()
    fp32_ok = (mdir / DEFAULT_ONNX_EDGE_FP32_PATH.name).exists()
    return {
        "yolo_pt": pt_ok,
        "yolo_onnx": onnx640_ok,
        "yolo_onnx_edge": int8_ok or fp32_ok,
        "yolo_onnx_edge_int8": int8_ok,
        "yolo_onnx_edge_fp32": fp32_ok,
    }


def check_camera_occlusion(
    frame_bgr: np.ndarray | None,
    min_mean: float = 12.0,
    min_std: float = 6.0,
) -> tuple[bool, float, float]:
    """Return ``(is_occluded, gray_mean, gray_std)`` for a BGR frame."""
    if frame_bgr is None or frame_bgr.size == 0:
        return True, 0.0, 0.0
    gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY) if frame_bgr.ndim == 3 else frame_bgr
    mean_v = float(np.mean(gray))
    std_v = float(np.std(gray))
    return (mean_v < min_mean or std_v < min_std), mean_v, std_v


def estimate_distance_from_bbox_norm(
    bbox_norm: dict[str, float],
    camera_height_m: float = 1.0,
    mount_pitch_rad: float = math.radians(45.0),
    vfov_rad: float = math.radians(50.0),
) -> float | None:
    """Estimate flat-ground distance (m) from a normalized bbox bottom-edge ``y + h``.

    Uses pinhole ground-plane intersection assuming nominal camera height and
    downward mount pitch (before IMU tilt compensation).
    """
    if camera_height_m <= 0.0:
        return None
    y_bottom = max(0.0, min(1.0, float(bbox_norm.get("y", 0.0)) + float(bbox_norm.get("h", 0.0))))
    alpha_v = math.atan((y_bottom - 0.5) * 2.0 * math.tan(vfov_rad / 2.0))
    depression_rad = mount_pitch_rad + alpha_v
    if depression_rad <= 0.08 or depression_rad >= (math.pi / 2.0 - 0.08):
        return None
    dist = camera_height_m / math.tan(depression_rad)
    if not math.isfinite(dist) or dist <= 0.0:
        return None
    return round(float(dist), 3)


def select_primary_terrain_class(
    detections: list[dict[str, Any]],
) -> tuple[str, dict[str, Any] | None]:
    """Select the primary V1 terrain class & detection from a list of detections.

    Returns ``("normal", None)`` when empty; otherwise prioritizes
    ``pothole``/``step`` over ``uneven_surface``, then closest bottom-edge,
    then highest confidence.
    """
    if not detections:
        return "normal", None

    def _rank(det: dict[str, Any]) -> tuple[int, float, float]:
        tcls = str(det.get("terrain_class", "normal"))
        bbox = det.get("bbox_norm", {})
        bottom_y = float(bbox.get("y", 0.0)) + float(bbox.get("h", 0.0))
        conf = float(det.get("confidence", 0.0))
        return (CLASS_PRIORITY.get(tcls, 0), bottom_y, conf)

    best = max(detections, key=_rank)
    best_cls = str(best.get("terrain_class", "normal"))
    if best_cls not in V1_TERRAIN_CLASSES:
        best_cls = "uneven_surface"
    return best_cls, best


def _extract_onnx_hw(shape: list[Any] | tuple[Any, ...], fallback: int = 640) -> tuple[int, int]:
    if len(shape) >= 4:
        h_dim, w_dim = shape[2], shape[3]
        if isinstance(h_dim, int) and isinstance(w_dim, int) and h_dim > 0 and w_dim > 0:
            return int(h_dim), int(w_dim)
    return int(fallback), int(fallback)


def _xyxy_to_bbox_norm(
    x1: float, y1: float, x2: float, y2: float, img_w: int, img_h: int
) -> dict[str, float] | None:
    if img_w <= 0 or img_h <= 0:
        return None
    nx1 = max(0.0, min(1.0, x1 / float(img_w)))
    ny1 = max(0.0, min(1.0, y1 / float(img_h)))
    nx2 = max(0.0, min(1.0, x2 / float(img_w)))
    ny2 = max(0.0, min(1.0, y2 / float(img_h)))
    nw = max(0.0, min(1.0 - nx1, nx2 - nx1))
    nh = max(0.0, min(1.0 - ny1, ny2 - ny1))
    if nw <= 1e-4 or nh <= 1e-4:
        return None
    return {
        "x": round(nx1, 4),
        "y": round(ny1, 4),
        "w": round(nw, 4),
        "h": round(nh, 4),
    }


def annotate_frame(
    frame_bgr: np.ndarray,
    ai_packet: dict[str, Any],
    device_label: str | None = None,
) -> np.ndarray:
    """Draw V1 AI detections, confidence %, latency, and camera status on a frame.

    Enforces ``AGENTS.md`` safety wording: never prints "safe" or "safe path".
    """
    canvas = frame_bgr.copy()
    h, w = canvas.shape[:2]

    cam_status = str(ai_packet.get("camera_status", "ok"))
    dets = ai_packet.get("detections") or []
    latency_ms = ai_packet.get("inference_latency_ms")
    data_source = str(ai_packet.get("data_source", "replay"))

    for det in dets:
        tcls = str(det.get("terrain_class", "uneven_surface"))
        conf = float(det.get("confidence", 0.0))
        b = det.get("bbox_norm", {})
        x1 = max(0, min(w - 1, int(round(float(b.get("x", 0.0)) * w))))
        y1 = max(0, min(h - 1, int(round(float(b.get("y", 0.0)) * h))))
        x2 = max(x1 + 1, min(w, int(round((float(b.get("x", 0.0)) + float(b.get("w", 0.0))) * w))))
        y2 = max(y1 + 1, min(h, int(round((float(b.get("y", 0.0)) + float(b.get("h", 0.0))) * h))))
        color = CLASS_COLORS_BGR.get(tcls, (34, 190, 245))

        cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 2)
        # Ground-contact bottom-center anchor
        cx = (x1 + x2) // 2
        cv2.circle(canvas, (cx, y2), 4, color, -1)
        cv2.circle(canvas, (cx, y2), 6, (255, 255, 255), 1)

        label = f"{tcls} {conf * 100.0:.1f}%"
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
        ty1 = max(0, y1 - th - 8)
        cv2.rectangle(canvas, (x1, ty1), (min(w, x1 + tw + 8), ty1 + th + 6), color, -1)
        text_color = (12, 16, 22) if tcls == "uneven_surface" else (255, 255, 255)
        cv2.putText(
            canvas, label, (x1 + 4, ty1 + th + 2), cv2.FONT_HERSHEY_SIMPLEX, 0.5, text_color, 1, cv2.LINE_AA
        )

    # Top status overlay bar
    bar_h = 30
    overlay = canvas.copy()
    cv2.rectangle(overlay, (0, 0), (w, bar_h), (15, 23, 42), -1)
    cv2.addWeighted(overlay, 0.80, canvas, 0.20, 0, canvas)

    lat_txt = f"{latency_ms:.1f} ms" if isinstance(latency_ms, (int, float)) else "n/a"
    src_tag = "LIVE" if data_source == "live_camera" else "REPLAY"
    dev_txt = f" | {device_label}" if device_label else ""
    det_txt = f"{len(dets)} det" if cam_status == "ok" else "UNAVAILABLE"
    status_line = f"NervousWalk AI [{src_tag}] | cam={cam_status.upper()} | {det_txt} | {lat_txt}{dev_txt}"
    cv2.putText(
        canvas,
        status_line,
        (8, 20),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.44,
        (226, 232, 240),
        1,
        cv2.LINE_AA,
    )

    if cam_status == "occluded":
        cv2.rectangle(canvas, (8, 38), (w - 8, 72), (68, 68, 239), -1)
        cv2.putText(
            canvas,
            "CAMERA OCCLUDED - STATUS UNAVAILABLE",
            (16, 61),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            (255, 255, 255),
            2,
            cv2.LINE_AA,
        )
    elif cam_status == "ok" and len(dets) == 0:
        cv2.putText(
            canvas,
            "No hazard box | Maintain caution",
            (10, h - 12),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.48,
            (245, 200, 80),
            1,
            cv2.LINE_AA,
        )

    return canvas


class _PTBackend:
    """Optional PyTorch/Ultralytics backend (loaded lazily)."""

    def __init__(self, weights_path: Path, conf: float, iou: float, imgsz: int = 640) -> None:
        import torch
        from ultralytics import YOLO

        if not weights_path.exists():
            raise FileNotFoundError(f"PyTorch weights not found: {weights_path}")

        self.weights_path = weights_path
        self.conf = conf
        self.iou = iou
        self.imgsz = imgsz
        if torch.cuda.is_available():
            self.device = "0"
            self.device_label = f"CUDA ({torch.cuda.get_device_name(0)})"
        else:
            self.device = "cpu"
            self.device_label = "PyTorch CPU"
        self.model = YOLO(str(weights_path))
        self.active_backend = "yolo_pt"
        self.model_name = weights_path.name

    def infer(self, frame_bgr: np.ndarray, conf: float) -> list[dict[str, Any]]:
        h, w = frame_bgr.shape[:2]
        results = self.model.predict(
            source=frame_bgr,
            conf=conf,
            iou=self.iou,
            imgsz=self.imgsz,
            device=self.device,
            max_det=20,
            verbose=False,
        )
        if not results or results[0].boxes is None or len(results[0].boxes) == 0:
            return []
        boxes = results[0].boxes
        xyxy = boxes.xyxy.cpu().numpy()
        confs = boxes.conf.cpu().numpy()
        clss = boxes.cls.cpu().numpy().astype(int)

        dets: list[dict[str, Any]] = []
        for box, score, cls_id in zip(xyxy, confs, clss):
            tcls = YOLO_TO_V1_CLASS.get(int(cls_id))
            if tcls is None:
                continue
            bbox_norm = _xyxy_to_bbox_norm(float(box[0]), float(box[1]), float(box[2]), float(box[3]), w, h)
            if bbox_norm is None:
                continue
            dets.append(
                {
                    "terrain_class": tcls,
                    "confidence": round(float(max(0.0, min(1.0, score))), 4),
                    "bbox_norm": bbox_norm,
                }
            )
        return dets


class _ONNXBackend:
    """ONNX Runtime CPU backend with dynamic ``(H, W)`` input shape detection."""

    def __init__(
        self,
        onnx_path: Path,
        active_backend: str,
        conf: float,
        iou: float,
        fallback_imgsz: int = 640,
    ) -> None:
        import onnxruntime as ort

        if not onnx_path.exists():
            raise FileNotFoundError(f"ONNX model not found: {onnx_path}")

        self.onnx_path = onnx_path
        self.active_backend = active_backend
        self.conf = conf
        self.iou = iou
        self.session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
        inp = self.session.get_inputs()[0]
        self.input_name = inp.name
        self.input_h, self.input_w = _extract_onnx_hw(inp.shape, fallback=fallback_imgsz)
        self.input_size = (self.input_h, self.input_w)
        prec = " INT8" if "int8" in onnx_path.name.lower() else " FP32"
        self.device_label = f"ONNX CPU ({self.input_h}x{self.input_w}{prec})"
        self.model_name = onnx_path.name

    def _letterbox(self, img: np.ndarray) -> tuple[np.ndarray, float, tuple[float, float]]:
        h, w = img.shape[:2]
        scale = min(self.input_h / h, self.input_w / w)
        new_w, new_h = int(round(w * scale)), int(round(h * scale))
        resized = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
        pad_w = (self.input_w - new_w) / 2.0
        pad_h = (self.input_h - new_h) / 2.0
        top, bottom = int(round(pad_h - 0.1)), int(round(pad_h + 0.1))
        left, right = int(round(pad_w - 0.1)), int(round(pad_w + 0.1))
        padded = cv2.copyMakeBorder(
            resized, top, bottom, left, right, cv2.BORDER_CONSTANT, value=(114, 114, 114)
        )
        if padded.shape[0] != self.input_h or padded.shape[1] != self.input_w:
            padded = cv2.resize(padded, (self.input_w, self.input_h), interpolation=cv2.INTER_LINEAR)
        return padded, scale, (pad_w, pad_h)

    def infer(self, frame_bgr: np.ndarray, conf: float) -> list[dict[str, Any]]:
        h, w = frame_bgr.shape[:2]
        img, scale, (pad_w, pad_h) = self._letterbox(frame_bgr)
        blob = cv2.cvtColor(img, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        blob = np.transpose(blob, (2, 0, 1))[None, ...]

        outputs = self.session.run(None, {self.input_name: blob})[0]
        preds = np.squeeze(outputs)
        if preds.ndim != 2:
            return []
        if preds.shape[0] < preds.shape[1] and preds.shape[0] <= 128:
            preds = preds.T
        if preds.shape[1] < 5:
            return []

        boxes_cxcywh = preds[:, :4]
        scores = preds[:, 4:]
        valid = np.all(np.isfinite(boxes_cxcywh), axis=1) & np.all(np.isfinite(scores), axis=1)
        boxes_cxcywh = boxes_cxcywh[valid]
        scores = scores[valid]
        if len(boxes_cxcywh) == 0:
            return []

        cls_ids = np.argmax(scores, axis=1)
        confs = scores[np.arange(len(cls_ids)), cls_ids]
        keep = confs >= conf
        boxes_cxcywh = boxes_cxcywh[keep]
        confs = confs[keep]
        cls_ids = cls_ids[keep]
        if len(boxes_cxcywh) == 0:
            return []

        x1 = (boxes_cxcywh[:, 0] - boxes_cxcywh[:, 2] / 2.0 - pad_w) / scale
        y1 = (boxes_cxcywh[:, 1] - boxes_cxcywh[:, 3] / 2.0 - pad_h) / scale
        bw = boxes_cxcywh[:, 2] / scale
        bh = boxes_cxcywh[:, 3] / scale

        xywh = [[float(a), float(b), float(c), float(d)] for a, b, c, d in zip(x1, y1, bw, bh)]
        idxs = cv2.dnn.NMSBoxes(xywh, confs.tolist(), float(conf), float(self.iou))
        if len(idxs) == 0:
            return []

        dets: list[dict[str, Any]] = []
        for idx in np.array(idxs).flatten()[:20]:
            tcls = YOLO_TO_V1_CLASS.get(int(cls_ids[idx]))
            if tcls is None:
                continue
            bx1, by1 = float(x1[idx]), float(y1[idx])
            bx2, by2 = float(x1[idx] + bw[idx]), float(y1[idx] + bh[idx])
            bbox_norm = _xyxy_to_bbox_norm(bx1, by1, bx2, by2, w, h)
            if bbox_norm is None:
                continue
            dets.append(
                {
                    "terrain_class": tcls,
                    "confidence": round(float(max(0.0, min(1.0, confs[idx]))), 4),
                    "bbox_norm": bbox_norm,
                }
            )
        return dets


class NervousWalkAIDetector:
    """Unified V1 detector supporting ``auto``, ``yolo_pt``, ``yolo_onnx``, and ``yolo_onnx_edge``."""

    def __init__(
        self,
        mode: str = "auto",
        conf: float = 0.30,
        iou: float = 0.45,
        models_dir: str | Path | None = None,
    ) -> None:
        self.requested_mode = normalize_mode(mode)
        self.conf = float(max(0.05, min(0.95, conf)))
        self.iou = float(max(0.1, min(0.9, iou)))
        self.models_dir = Path(models_dir) if models_dir else MODELS_DIR
        self._backend: _PTBackend | _ONNXBackend = self._load_backend(self.requested_mode)
        self.active_backend: str = self._backend.active_backend
        self.model_name: str = self._backend.model_name
        self.device_label: str = self._backend.device_label

    @property
    def input_size(self) -> tuple[int, int]:
        if isinstance(self._backend, _ONNXBackend):
            return self._backend.input_size
        return (self._backend.imgsz, self._backend.imgsz)

    def _try_load_pt(self) -> _PTBackend:
        return _PTBackend(self.models_dir / DEFAULT_PT_PATH.name, self.conf, self.iou, imgsz=640)

    def _try_load_onnx_640(self) -> _ONNXBackend:
        return _ONNXBackend(
            self.models_dir / DEFAULT_ONNX_640_PATH.name,
            active_backend="yolo_onnx",
            conf=self.conf,
            iou=self.iou,
            fallback_imgsz=640,
        )

    def _try_load_onnx_edge(self) -> _ONNXBackend:
        for cand in (
            self.models_dir / DEFAULT_ONNX_EDGE_INT8_PATH.name,
            self.models_dir / DEFAULT_ONNX_EDGE_FP32_PATH.name,
        ):
            if cand.exists():
                return _ONNXBackend(
                    cand,
                    active_backend="yolo_onnx_edge",
                    conf=self.conf,
                    iou=self.iou,
                    fallback_imgsz=416,
                )
        raise FileNotFoundError(
            f"Neither {DEFAULT_ONNX_EDGE_INT8_PATH.name} nor {DEFAULT_ONNX_EDGE_FP32_PATH.name} found in {self.models_dir}"
        )

    def _has_cuda_ultralytics(self) -> bool:
        try:
            import torch
            import ultralytics  # noqa: F401

            return bool(torch.cuda.is_available())
        except Exception:
            return False

    def _load_backend(self, mode: str) -> _PTBackend | _ONNXBackend:
        if mode == "yolo_pt":
            return self._try_load_pt()
        if mode == "yolo_onnx":
            return self._try_load_onnx_640()
        if mode == "yolo_onnx_edge":
            return self._try_load_onnx_edge()

        # auto: prefer CUDA yolo_pt -> yolo_onnx_edge (INT8 416) -> yolo_onnx (640) -> CPU yolo_pt
        errors: list[str] = []
        if self._has_cuda_ultralytics() and (self.models_dir / DEFAULT_PT_PATH.name).exists():
            try:
                return self._try_load_pt()
            except Exception as exc:
                errors.append(f"yolo_pt(cuda): {exc}")

        for label, loader in (
            ("yolo_onnx_edge", self._try_load_onnx_edge),
            ("yolo_onnx", self._try_load_onnx_640),
            ("yolo_pt", self._try_load_pt),
        ):
            try:
                return loader()
            except Exception as exc:
                errors.append(f"{label}: {exc}")

        raise RuntimeError(
            f"No usable AI model backend found in {self.models_dir}. Errors: {'; '.join(errors)}"
        )

    def predict_frame(
        self,
        frame_bgr: np.ndarray | None,
        frame_id: int = 0,
        data_source: str = "live_camera",
        conf: float | None = None,
    ) -> dict[str, Any]:
        """Run detection on one BGR frame and return a schema-valid V1 AI packet."""
        now_ms = int(time.time() * 1000)
        if data_source not in {"live_camera", "replay", "simulation_placeholder"}:
            data_source = "replay"

        if frame_bgr is None or frame_bgr.size == 0:
            return {
                "schema_version": "1.0",
                "timestamp_ms": now_ms,
                "frame_id": max(0, int(frame_id)),
                "camera_status": "disconnected",
                "inference_latency_ms": None,
                "data_source": data_source,
                "is_mock": False,
                "detections": [],
            }

        occluded, _, _ = check_camera_occlusion(frame_bgr)
        if occluded:
            return {
                "schema_version": "1.0",
                "timestamp_ms": now_ms,
                "frame_id": max(0, int(frame_id)),
                "camera_status": "occluded",
                "inference_latency_ms": None,
                "data_source": data_source,
                "is_mock": False,
                "detections": [],
            }

        use_conf = self.conf if conf is None else float(max(0.05, min(0.95, conf)))
        t0 = time.perf_counter()
        detections = self._backend.infer(frame_bgr, conf=use_conf)
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        return {
            "schema_version": "1.0",
            "timestamp_ms": now_ms,
            "frame_id": max(0, int(frame_id)),
            "camera_status": "ok",
            "inference_latency_ms": latency_ms,
            "data_source": data_source,
            "is_mock": False,
            "detections": detections,
        }
