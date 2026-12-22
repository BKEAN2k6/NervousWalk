# NervousWalk V1

**Gậy hỗ trợ di chuyển thông minh ứng dụng AI và cảm biến quán tính**

> **LƯU Ý TRẠNG THÁI DỮ LIỆU**:
> - **AI/CV (`ai/`):** Đã tích hợp **mô hình YOLO11n V2 thật** (`models/nervouswalk_yolo11n_best.pt`, `nervouswalk_yolo11n_best.onnx` 640 FP32, và **`nervouswalk_yolo11n_edge416_int8.onnx` 2.95 MiB**) cùng 12 ảnh replay mẫu ẩn danh. Khi bật Live AI, giao diện hiển thị trung thực **`LIVE AI (YOLO11n V2) · IMU SIMULATED`**.
> - **IoT / IMU & Fusion 5×3:** Vẫn chạy chế độ **`MOCK / PLACEHOLDER`** (mô phỏng/replay) cho đến khi gắn phần cứng ESP32 + MPU6050 thật. **Không sử dụng số liệu mô phỏng làm kết quả thực nghiệm.**
> - **Đánh giá AI offline (`ai/reports/eval_v2_summary.json`):** Gắn nhãn rõ **`REAL AI BENCHMARK · NOT 5×3 IMU LAB DATA`**.

## Mục tiêu khoa học (V1)
So sánh sai số ước lượng khoảng cách (**MAE / RMSE**) giữa:
- **Baseline A**: Camera only (góc nghiêng cố định)
- **Method B**: Camera + IMU geometric compensation (bù hình học mặt phẳng đất có điều kiện)

trên ma trận **5 góc nghiêng** (`-20°`, `-10°`, `0°`, `+10°`, `+20°`) × **3 cự ly** (`0.5 m`, `1.0 m`, `1.5 m`).

## Phạm vi V1
- **Trong phạm vi (IN SCOPE)**: RGB camera/video, 4 lớp địa hình (`normal`, `uneven_surface`, `pothole`, `step`), streaming ESP32 + MPU6050 kèm timestamp, AI inference trên laptop, hiệu chỉnh hình học mặt phẳng đất có điều kiện, cảnh báo âm thanh cục bộ, backend FastAPI + WebSocket, dashboard React/TypeScript/Tailwind (5 màn hình + tab Architecture).
- **Ngoài phạm vi (OUT OF SCOPE)**: Cân bằng robot/exoskeleton, GPS, SOS calling, mobile app (iOS/Android), tài khoản bệnh nhân/EHR, 3D Digital Twin, tuyên bố an toàn lâm sàng.

## Quy ước đơn vị bắt buộc
| Đại lượng | Đơn vị lưu trữ/API | Hiển thị UI |
|---|---|---|
| Timestamp | `ms` (`timestamp_ms`) | `ms` |
| Gia tốc (Accelerometer) | `m/s^2` (`accel_mps2`) | `m/s²` |
| Vận tốc góc (Gyroscope) | `rad/s` (`gyro_radps`) | `rad/s` |
| Góc nghiêng (Pitch/Roll) | `rad` (`pitch_rad`, `roll_rad`) | `°` (chỉ ở tầng UI) |
| Khoảng cách | `m` (`distance_m`) | `m` |

## Quy tắc an toàn
Khi **camera bị che/mất kết nối**, **IMU ngắt kết nối**, hoặc **thiếu hiệu chuẩn (calibration)**, hệ thống bắt buộc phát trạng thái **`unavailable`** hoặc **`uncertain`** — **KHÔNG** bao giờ hiển thị `"Safe path / Đường an toàn"`.

## Cấu trúc Monorepo
```text
NervousWalk/
├── AGENTS.md                  # Quy tắc kỹ thuật & biên phạm vi V1
├── shared/schemas/            # 4 JSON Schema chung (AI, IoT, Fusion, Alert) + dữ liệu mẫu
├── ai/                        # Khung module AI/CV (4 lớp địa hình) + README + samples + tests
├── firmware/                  # Khung ESP32 + MPU6050 + README + samples + tests
├── fusion/                    # Baseline A vs Method B + tính MAE/RMSE + tests
├── backend/                   # FastAPI + WebSocket + simulation/replay + fault injection
├── web/                       # React + TypeScript + Tailwind (5 màn hình V1 + Architecture)
├── docs/                      # Tài liệu kiến trúc & handover
└── .vscode/                   # Cấu hình chạy nhanh trong VS Code
```

## Chạy Demo nhanh trên VS Code (Local)

### Cách 1: Chạy cả Backend (FastAPI) + Frontend (Vite)
```bash
# Terminal 1 — Backend (http://localhost:8000)
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Terminal 2 — Frontend (http://localhost:5173)
cd web
npm install
npm run dev
```

### Cách 2: Chạy nhanh trên Windows (`start_demo.ps1`) hoặc Linux/macOS (`start_demo.sh`)
```powershell
# Windows PowerShell (ưu tiên $env:NERVOUSWALK_PYTHON -> .venv -> backend\.venv -> system python)
powershell -ExecutionPolicy Bypass -File .\start_demo.ps1

# (Tùy chọn) Chỉ định sẵn venv có CUDA/PyTorch:
# $env:NERVOUSWALK_PYTHON = "C:\path\to\.venv\Scripts\python.exe"
# powershell -ExecutionPolicy Bypass -File .\start_demo.ps1
```
```bash
# Linux / macOS
chmod +x start_demo.sh
./start_demo.sh
```

> Trong tab **Live Experiment → RGB Camera Viewport**, chọn **Mode** (`Simulation` | `Real AI: Replay Samples` | `Real AI: Webcam / Phone URL`), **Backend** (`auto` / `yolo_pt` / `yolo_onnx` / `yolo_onnx_edge`), hoặc bấm **`Test ảnh thật`** để kiểm thử 1 chạm bất kỳ ảnh đường phố nào bằng YOLO11n V2.
> Trong tab **Experiment Results**, ma trận 5×3 Camera+IMU vẫn chờ dữ liệu CSV đo thật, còn thẻ **AI Model Offline Evaluation** tự tải kết quả test V1/V2/Edge 416 từ `GET /api/ai/metrics` (nếu backend đang chạy).
> Nếu chưa chạy Backend, Dashboard Frontend vẫn mở được ở `http://localhost:5173` và tự chuyển sang chế độ **Local Simulation (`MOCK / PLACEHOLDER`)**.

### Quyền riêng tư & An toàn dữ liệu
- **12 ảnh replay mẫu** trong `ai/samples/replay_images/` chỉ chứa mặt đường/ổ gà/bậc thềm — **không chứa khuôn mặt người, biển số rõ nét hay dữ liệu cá nhân**.
- Ánh xạ chuẩn V1 4 lớp địa hình: `{0: "pothole", 1: "step", 2: "uneven_surface", 3: "uneven_surface"}` (không phát `"safe path"` / `"đường an toàn"`).

### Chạy Unit Tests
```bash
cd backend && pytest
cd fusion && python3 -m unittest discover -s tests
cd ai && python3 -m unittest discover -s tests
cd firmware && python3 -m unittest discover -s tests
```

## Đưa mã nguồn lên GitHub (`NervousWalk`)
```bash
git init
git add .
git commit -m "chore: bootstrap NervousWalk V1 monorepo MVP"
git branch -M main
gh repo create NervousWalk --public --source=. --remote=origin --push
```
*(Nếu chưa cài GitHub CLI `gh`, tạo repo trống tên `NervousWalk` trên GitHub rồi chạy `git remote add origin https://github.com/<USERNAME>/NervousWalk.git && git push -u origin main`.)*
