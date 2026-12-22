FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    NERVOUSWALK_AI_BACKEND=yolo_onnx_edge

WORKDIR /app

# Minimal system libs required by opencv-python-headless & onnxruntime on Debian slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender1 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements-render.txt /app/requirements-render.txt
RUN pip install --upgrade pip && pip install -r /app/requirements-render.txt

# Copy backend + shared schemas + fusion/ai modules (so ONNX model & schemas are available)
COPY shared /app/shared
COPY fusion /app/fusion
COPY ai /app/ai
COPY backend /app/backend

WORKDIR /app/backend

EXPOSE 8000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
