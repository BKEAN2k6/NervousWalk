<div align="center">

<img src="web/public/nervouswalk-logo.svg" alt="NervousWalk Logo" width="88" height="88" />

# NervousWalk V1

**Gậy hỗ trợ di chuyển thông minh ứng dụng AI và cảm biến quán tính**

[![Live Frontend](https://img.shields.io/badge/Live%20Demo-Vercel-0ea5e9?style=for-the-badge&logo=vercel&logoColor=white)](https://nervous-walk.vercel.app)
[![Backend API](https://img.shields.io/badge/API%20Docs-Render-10b981?style=for-the-badge&logo=render&logoColor=white)](https://nervouswalk.onrender.com/docs)
[![AI Model](https://img.shields.io/badge/AI-YOLO11n%20Edge%20INT8%20(2.95MB)-6366f1?style=for-the-badge)](ai/README.md)
[![Stack](https://img.shields.io/badge/Stack-FastAPI%20%2B%20React%2019%20%2B%20TypeScript-0f172a?style=for-the-badge)](#cấu-trúc-monorepo)

[Mở Web Demo trực tiếp](https://nervous-walk.vercel.app) · [Swagger API Docs](https://nervouswalk.onrender.com/docs) · [4 JSON Contracts](shared/schemas) · [Quy tắc V1](AGENTS.md)

</div>

---

> ### Trạng thái dữ liệu & Trung thực khoa học
> - **AI/CV (`ai/`)**: Đã tích hợp mô hình **YOLO11n V2** thật (`nervouswalk_yolo11n_best.pt`, `nervouswalk_yolo11n_best.onnx` 640 FP32, và bản nén CPU **`nervouswalk_yolo11n_edge416_int8.onnx` ~2.95 MB**) cùng tính năng **Test ảnh thật** ngay trên web public.
> - **IoT / IMU & Ma trận 5×3**: Chạy chế độ **`DEMO / MOCK / PLACEHOLDER`** (mô phỏng/replay) khi chưa gắn phần cứng ESP32 + MPU6050 thật. **Tuyệt đối không dùng số liệu mô phỏng làm kết quả thực nghiệm.**
> - **Nguyên tắc Fail-Safe**: Khi camera bị che/ngắt kết nối, IMU mất tín hiệu hoặc thiếu hiệu chuẩn (`calibration`), hệ thống bắt buộc phát **`unavailable` / `uncertain`** — **không bao giờ** hiển thị *"Đường an toàn"*.

---

## Mục tiêu khoa học (V1)

So sánh định lượng sai số ước lượng khoảng cách (**MAE / RMSE**, đơn vị `m`) trên ma trận **5 góc nghiêng** (`-20°`, `-10°`, `0°`, `+10°`, `+20°`) × **3 cự ly** (`0.5 m`, `1.0 m`, `1.5 m`):

| Phương pháp | Mô tả | Hạn chế / Ưu điểm |
|---|---|---|
| **Baseline A** | Camera RGB only (giả định góc nghiêng cố định) | Khi gậy nghiêng (±10°, ±20°), tia chiếu mặt phẳng đất bị lệch mạnh |
| **Method B** | Camera RGB + IMU (`ESP32 + MPU6050`) bù hình học có điều kiện | Dùng góc `pitch_rad` đo từ IMU để hiệu chỉnh khoảng cách theo thời gian thực |

---

## Kiến trúc AIoT 5 Bước (NervousWalk V1)

```mermaid
flowchart LR
    A["01 · Sensors<br/>RGB Camera + ESP32/MPU6050"] --> B["02 · AI Perception<br/>YOLO11n Edge 416 INT8 (4 lớp)"]
    B --> C["03 · Sensor Fusion<br/>Baseline A vs Method B (pitch_rad)"]
    C --> D["04 · Safety Gate<br/>caution / warning / uncertain / unavailable"]
    D --> E["05 · Output<br/>Local Audio Cue + FastAPI WS + React Dashboard"]
```

### 4 Lớp địa hình V1 & 4 JSON Contracts (`shared/schemas/`)
- **4 lớp địa hình**: `normal` · `uneven_surface` · `pothole` · `step`
- **4 JSON Schema chuẩn hóa**:
  1. [`ai_detection.schema.json`](shared/schemas/ai_detection.schema.json) — Kết quả nhận diện AI, `camera_status`, `inference_latency_ms`
  2. [`iot_imu.schema.json`](shared/schemas/iot_imu.schema.json) — Dữ liệu `ESP32 + MPU6050`: `accel_mps2` (`m/s²`), `gyro_radps` (`rad/s`), `pitch_rad`, `roll_rad`, `calibrated`
  3. [`fusion_estimate.schema.json`](shared/schemas/fusion_estimate.schema.json) — So sánh `baseline_a_distance_m` vs `method_b_distance_m`, `fusion_status`, `safety_state`
  4. [`alert_event.schema.json`](shared/schemas/alert_event.schema.json) — Sự kiện cảnh báo, mức độ (`info`, `warning`, `critical`, `uncertain`) và `audio_cue`

### Quy ước đơn vị bắt buộc
| Đại lượng | Lưu trữ / API | Hiển thị UI |
|---|---|---|
| Thời gian | `ms` (`timestamp_ms`) | `ms` |
| Gia tốc | `m/s^2` (`accel_mps2`) | `m/s²` |
| Vận tốc góc | `rad/s` (`gyro_radps`) | `rad/s` |
| Góc nghiêng | `rad` (`pitch_rad`, `roll_rad`) | `°` *(chỉ đổi ở tầng UI)* |
| Khoảng cách | `m` (`distance_m`) | `m` |

---

## Biên phạm vi V1 & Phân vai nhóm

| Trong phạm vi (IN SCOPE) | Ngoài phạm vi (OUT OF SCOPE) |
|---|---|
| RGB camera/video & 4 lớp địa hình | 3D Digital Twin phòng/nhà |
| ESP32 + MPU6050 IMU streaming kèm timestamp | GPS tracking & SOS calling |
| AI inference trên laptop/CPU + bù hình học IMU | Mobile app (iOS/Android), tài khoản bệnh nhân/EHR |
| Cảnh báo âm thanh cục bộ + FastAPI WS + React Dashboard | Cân bằng robot/exoskeleton, tuyên bố an toàn lâm sàng |

**Phân vai 4 thành viên**:
1. **Leader — Full-stack & Integration**: `backend/`, `web/`, `shared/`, CI/Deploy (Render + Vercel)
2. **AI / Computer Vision**: `ai/` (YOLO11n V2 & Edge 416 INT8 ONNX)
3. **Embedded / IoT**: `firmware/` (ESP32 + MPU6050 streaming)
4. **Sensor Fusion / Research Validation**: `fusion/` (Baseline A vs Method B, ma trận 5×3 MAE/RMSE)

---

## Cấu trúc Monorepo

```text
NervousWalk/
├── shared/schemas/          # 4 JSON Schema chung (AI, IoT, Fusion, Alert)
├── ai/                      # YOLO11n V2 & Edge 416 INT8 ONNX + detector + tests
├── firmware/                # Khung ESP32 + MPU6050 + mẫu CSV + tests
├── fusion/                  # Hình học mặt phẳng đất + tính MAE/RMSE + tests
├── backend/                 # FastAPI + WebSocket + Dockerfile + requirements-render.txt
├── web/                     # React 19 + TypeScript + Tailwind v4 + Canvas 3D + vercel.json
├── render.yaml              # Render Blueprint (Free Tier CPU ONNX)
├── AGENTS.md                # Quy tắc kỹ thuật & biên phạm vi V1
└── start_demo.sh            # Script chạy nhanh local (macOS/Linux)
```

---

## Chạy cục bộ (Local Development)

> **Lưu ý trên macOS**: Nên clone vào thư mục ổ cứng thuần (ví dụ `~/Projects/NervousWalk`), tránh đặt trong iCloud Drive để `vite` không bị khóa file.

```bash
# Terminal 1 — Backend FastAPI (http://127.0.0.1:8000/docs)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-render.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Terminal 2 — Frontend React + Vite (http://127.0.0.1:5173)
cd web
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

### Chạy kiểm thử (Unit Tests)
```bash
python3 -m unittest discover -s ai/tests -v
python3 -m unittest discover -s firmware/tests -v
python3 -m unittest discover -s fusion/tests -v
python3 -m unittest discover -s backend/tests -v
```

### Bảo mật
- Không bao giờ commit `.env`, API keys, chứng chỉ (`.pem`, `.key`), dữ liệu sức khỏe cá nhân hoặc video chứa danh tính (khuôn mặt/biển số).
- Tham khảo mẫu biến môi trường an toàn tại [`web/.env.example`](web/.env.example) và [`backend/.env.example`](backend/.env.example).
