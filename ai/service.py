"""Thread-safe LiveAIService wrapping NervousWalkAIDetector for FastAPI demo streaming."""

from __future__ import annotations

import logging
import threading
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import cv2
import numpy as np

from .detector import (
    NervousWalkAIDetector,
    annotate_frame,
    available_models,
    normalize_mode,
)

logger = logging.getLogger(__name__)

AI_DIR = Path(__file__).resolve().parent
REPLAY_SAMPLES_DIR = AI_DIR / "samples" / "replay_images"
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def list_replay_samples(samples_dir: Path | None = None) -> list[Path]:
    d = samples_dir or REPLAY_SAMPLES_DIR
    if not d.is_dir():
        return []
    return sorted(p for p in d.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS)


def resolve_live_url_candidates(src: str) -> list[str]:
    """Return candidate URLs to try in OpenCV VideoCapture.

    For bare HTTP(S) camera root URLs (e.g. ``http://192.168.1.6:8080`` or ``.../``
    from Android IP Webcam), append ``<url>/video`` as an automatic fallback.
    """
    cleaned = src.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() in {"http", "https"} and parsed.path in {"", "/"} and not parsed.query:
        fallback = f"{cleaned.rstrip('/')}/video"
        if fallback != cleaned:
            return [cleaned, fallback]
    return [cleaned]


class LiveAIService:
    """Manages background inference loop (replay samples, webcam, URL, or video/image file)."""

    def __init__(
        self,
        samples_dir: Path | None = None,
        models_dir: Path | None = None,
        replay_interval_sec: float = 1.2,
    ) -> None:
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None

        self.samples_dir = samples_dir or REPLAY_SAMPLES_DIR
        self.models_dir = models_dir
        self.replay_interval_sec = replay_interval_sec

        self._detector_cache: dict[str, NervousWalkAIDetector] = {}
        self._active_detector: NervousWalkAIDetector | None = None

        self.running: bool = False
        self.mode: str = "auto"
        self.source: str = "replay_samples"
        self.conf: float = 0.30
        self.error: str | None = None

        self._frame_id: int = 0
        self._latest_packet: dict[str, Any] | None = None
        self._latest_jpeg: bytes | None = None

    @property
    def device_label(self) -> str | None:
        with self._lock:
            return self._active_detector.device_label if self._active_detector else None

    def _get_or_load_detector(self, mode: str, conf: float) -> NervousWalkAIDetector:
        norm = normalize_mode(mode)
        cached = self._detector_cache.get(norm)
        if cached is not None:
            cached.conf = float(max(0.05, min(0.95, conf)))
            return cached
        det = NervousWalkAIDetector(mode=norm, conf=conf, models_dir=self.models_dir)
        self._detector_cache[norm] = det
        return det

    def _encode_jpeg(self, frame_bgr: np.ndarray, quality: int = 82) -> bytes | None:
        ok, buf = cv2.imencode(".jpg", frame_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
        return buf.tobytes() if ok else None

    def status(self) -> dict[str, Any]:
        models_avail = available_models(self.models_dir)
        replay_count = len(list_replay_samples(self.samples_dir))
        with self._lock:
            det = self._active_detector
            return {
                "runtime_available": True,
                "running": self.running,
                "mode": self.mode,
                "active_backend": det.active_backend if det else None,
                "model_name": det.model_name if det else None,
                "device_label": det.device_label if det else None,
                "source": self.source,
                "conf": self.conf,
                "models_available": models_avail,
                "replay_sample_count": replay_count,
                "error": self.error,
            }

    def get_latest_packet(self) -> dict[str, Any] | None:
        with self._lock:
            return dict(self._latest_packet) if self._latest_packet is not None else None

    def get_latest_jpeg(self) -> bytes | None:
        with self._lock:
            return self._latest_jpeg

    def start(
        self,
        mode: str | None = None,
        source: str | None = None,
        conf: float | None = None,
    ) -> dict[str, Any]:
        self.stop()
        use_mode = normalize_mode(mode or "auto")
        use_source = (source or "replay_samples").strip() or "replay_samples"
        use_conf = float(max(0.05, min(0.95, conf if conf is not None else 0.30)))

        try:
            det = self._get_or_load_detector(use_mode, use_conf)
        except Exception as exc:
            with self._lock:
                self.error = str(exc)
                self.running = False
            raise

        with self._lock:
            self._active_detector = det
            self.mode = use_mode
            self.source = use_source
            self.conf = use_conf
            self.error = None
            self._frame_id = 0
            self._stop_event.clear()
            self.running = True
            self._thread = threading.Thread(
                target=self._run_loop, name="nw-ai-service", daemon=True
            )
            self._thread.start()

        # Give worker a brief window to emit frame 0 for immediate UI/test readiness
        deadline = time.time() + 1.5
        while time.time() < deadline:
            with self._lock:
                if self._latest_packet is not None or not self.running:
                    break
            time.sleep(0.03)
        return self.status()

    def stop(self) -> dict[str, Any]:
        self._stop_event.set()
        thread = self._thread
        if thread is not None and thread.is_alive():
            thread.join(timeout=2.0)
        with self._lock:
            self.running = False
            self._thread = None
        return self.status()

    def infer_image_bytes(
        self,
        img_bytes: bytes,
        filename: str = "upload.jpg",
        mode: str | None = None,
        conf: float | None = None,
    ) -> tuple[dict[str, Any], bytes, np.ndarray]:
        """Run one-shot inference on uploaded image bytes and return ``(packet, jpeg_bytes, annotated)``."""
        arr = np.frombuffer(img_bytes, dtype=np.uint8)
        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if frame is None:
            raise ValueError(f"Could not decode image bytes for '{filename}'.")

        use_mode = normalize_mode(mode or self.mode or "auto")
        use_conf = float(max(0.05, min(0.95, conf if conf is not None else self.conf)))
        det = self._get_or_load_detector(use_mode, use_conf)

        with self._lock:
            self._frame_id += 1
            fid = self._frame_id
            self._active_detector = det

        packet = det.predict_frame(frame, frame_id=fid, data_source="replay", conf=use_conf)
        annotated = annotate_frame(frame, packet, device_label=det.device_label)
        jpeg = self._encode_jpeg(annotated, quality=85) or b""
        return packet, jpeg, annotated

    def _emit(self, frame: np.ndarray | None, det: NervousWalkAIDetector, data_source: str) -> None:
        with self._lock:
            self._frame_id += 1
            fid = self._frame_id
            use_conf = self.conf

        packet = det.predict_frame(frame, frame_id=fid, data_source=data_source, conf=use_conf)
        if frame is not None and frame.size > 0:
            annotated = annotate_frame(frame, packet, device_label=det.device_label)
        else:
            annotated = np.zeros((480, 640, 3), dtype=np.uint8)
            cv2.putText(
                annotated,
                "CAMERA DISCONNECTED - UNAVAILABLE",
                (70, 240),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (68, 68, 239),
                2,
                cv2.LINE_AA,
            )
        jpeg = self._encode_jpeg(annotated, quality=80)
        with self._lock:
            self._latest_packet = packet
            if jpeg is not None:
                self._latest_jpeg = jpeg

    def _run_loop(self) -> None:
        src = self.source
        with self._lock:
            det = self._active_detector
        if det is None:
            return

        try:
            if src == "replay_samples":
                samples = list_replay_samples(self.samples_dir)
                if not samples:
                    raise RuntimeError(f"No replay sample images found in {self.samples_dir}")
                idx = 0
                while not self._stop_event.is_set():
                    img = cv2.imread(str(samples[idx % len(samples)]))
                    self._emit(img, det, data_source="replay")
                    idx += 1
                    self._stop_event.wait(timeout=self.replay_interval_sec)
                return

            src_path = Path(src)
            if src_path.is_dir():
                imgs = list_replay_samples(src_path)
                if not imgs:
                    raise RuntimeError(f"No images found in directory: {src_path}")
                idx = 0
                while not self._stop_event.is_set():
                    img = cv2.imread(str(imgs[idx % len(imgs)]))
                    self._emit(img, det, data_source="replay")
                    idx += 1
                    self._stop_event.wait(timeout=self.replay_interval_sec)
                return

            if src_path.is_file() and src_path.suffix.lower() in IMAGE_EXTS:
                img = cv2.imread(str(src_path))
                if img is None:
                    raise RuntimeError(f"Could not read image: {src_path}")
                while not self._stop_event.is_set():
                    self._emit(img, det, data_source="replay")
                    self._stop_event.wait(timeout=self.replay_interval_sec)
                return

            is_live = src.isdigit() or src.lower().startswith(("http://", "https://", "rtsp://"))
            data_source = "live_camera" if is_live else "replay"
            if src.isdigit():
                cap = cv2.VideoCapture(int(src))
                opened_target: int | str = int(src)
            else:
                candidates = resolve_live_url_candidates(src) if is_live else [src]
                cap = None
                opened_target = src
                for candidate in candidates:
                    attempt = cv2.VideoCapture(candidate)
                    if attempt.isOpened():
                        cap = attempt
                        opened_target = candidate
                        break
                    attempt.release()
                if cap is None:
                    self._emit(None, det, data_source=data_source)
                    raise RuntimeError(f"Could not open video/camera source: {src} (tried: {candidates})")

            if not cap.isOpened():
                self._emit(None, det, data_source=data_source)
                raise RuntimeError(f"Could not open video/camera source: {opened_target}")

            if opened_target != src:
                logger.info("Opened live camera fallback URL: %s (requested: %s)", opened_target, src)
                with self._lock:
                    self.source = str(opened_target)

            try:
                while not self._stop_event.is_set():
                    ok, frame = cap.read()
                    if not ok or frame is None:
                        if is_live:
                            self._emit(None, det, data_source="live_camera")
                            break
                        cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                        continue
                    self._emit(frame, det, data_source=data_source)
                    if not is_live:
                        self._stop_event.wait(timeout=0.05)
            finally:
                cap.release()
        except Exception as exc:
            logger.exception("LiveAIService loop error on '%s': %s", src, exc)
            with self._lock:
                self.error = str(exc)
        finally:
            with self._lock:
                self.running = False
