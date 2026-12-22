# Hướng dẫn nộp Sơ loại & Khởi động dự án NervousWalk V1

> **Dự án**: NervousWalk – Gậy hỗ trợ di chuyển thông minh ứng dụng AI và cảm biến quán tính  
> **Repository**: https://github.com/BKEAN2k6/NervousWalk  
> **Lưu ý dữ liệu**: Khi chạy ở chế độ mô phỏng/replay, giao diện hiển thị nhãn `MOCK / PLACEHOLDER` — **không** sử dụng số liệu mô phỏng làm kết quả thực nghiệm thật.

---

## Phần 1: Nội dung copy-paste điền biểu mẫu Sơ loại

### 2.2. Nội dung và ý tưởng
```text
NervousWalk – Gậy hỗ trợ di chuyển thông minh ứng dụng AI và cảm biến quán tính nhằm phát hiện 4 lớp địa hình phía trước (normal, uneven_surface, pothole, step) và giảm sai số ước lượng khoảng cách khi gậy bị nghiêng. Phiên bản V1 tập trung so sánh định lượng MAE/RMSE giữa Baseline A (Camera Only, góc cố định) và Method B (Camera + IMU bù hình học mặt phẳng đất) trên ma trận 5 góc nghiêng (-20°, -10°, 0°, +10°, +20°) và 3 cự ly (0.5m, 1.0m, 1.5m).
```

### 2.3. Cơ sở lý thuyết và công nghệ sử dụng
```text
Cơ sở lý thuyết là mô hình hình chiếu mặt phẳng đất (ground-plane geometric correction) kết hợp bù góc nghiêng pitch_rad từ cảm biến quán tính IMU và đánh giá bằng chỉ số MAE/RMSE (đơn vị mét). Hệ thống chuẩn hóa đơn vị (timestamp ms, gia tốc m/s², vận tốc góc rad/s, góc rad chỉ đổi sang độ ở UI, khoảng cách m) và áp dụng nguyên tắc an toàn unavailable/uncertain khi lỗi cảm biến hoặc thiếu hiệu chuẩn. Công nghệ sử dụng gồm RGB camera, ESP32 + MPU6050, Python AI/CV, 4 JSON Schema chung, FastAPI + WebSocket, React/TypeScript/Tailwind CSS và cảnh báo âm thanh cục bộ.
```

### 2.4. Chức năng chính của sản phẩm
```text
Dashboard NervousWalk V1 gồm 5 màn hình chính và 1 tab kiến trúc: (1) Live Experiment: hiển thị đầu vào, phân loại 4 lớp địa hình, so sánh khoảng cách Baseline A vs Method B và giả lập sự cố cảm biến; (2) Sensor Monitor: theo dõi luồng ESP32 + MPU6050 theo thời gian thực; (3) Safety/Alert Stream: ghi nhận cảnh báo và phát âm thanh cục bộ; (4) Experiment Results: ma trận 5 góc x 3 cự ly hỗ trợ import CSV thật để tính MAE/RMSE; (5) System Status & Architecture: giám sát trạng thái module và luồng dữ liệu AIoT kèm Live JSON Contract Inspector.
```

### 2.5. Tính sáng tạo và khả năng ứng dụng, thương mại hóa
```text
Điểm sáng tạo của NervousWalk là tập trung giải quyết bài toán cốt lõi có thể kiểm chứng định lượng về ảnh hưởng của góc nghiêng gậy tới sai số ước lượng khoảng cách, thay vì ghép nối tính năng rời rạc, đồng thời đảm bảo cơ chế fail-safe minh bạch (không bao giờ tuyên bố đường an toàn khi thiếu dữ liệu). Kiến trúc module mở tách biệt AI, IoT, Fusion, Backend và Web qua 4 JSON Schema chung cùng phần cứng chi phí hợp lý (ESP32, MPU6050, camera RGB), phù hợp cho nghiên cứu, đào tạo và làm nền tảng phát triển nguyên mẫu thiết bị hỗ trợ di chuyển sau khi hoàn tất kiểm chứng thực địa.
```

### 2.6. Hướng phát triển trong tương lai
```text
Sau khi hoàn thành bộ dữ liệu thực nghiệm ma trận 5 góc x 3 cự ly ở V1, dự án sẽ: (1) thu thập thêm dữ liệu RGB ẩn danh đa dạng điều kiện ánh sáng/bề mặt để huấn luyện và tối ưu mô hình AI 4 lớp địa hình; (2) nghiên cứu lọc nhiễu động học và hiệu chuẩn tự động cho IMU khi người dùng vung gậy nhanh; (3) tối ưu suy luận nhẹ trên thiết bị biên và cải thiện độ bền cơ khí; (4) tiến hành đánh giá thực địa có kiểm soát trước khi xem xét ứng dụng thực tế.
```

### 2.7. Ảnh chụp màn hình sản phẩm (tối thiểu 1, tối đa 5 ảnh)
Sau khi khởi động dự án theo **Phần 2**, mở trình duyệt tại `http://localhost:5173` và chụp màn hình (macOS: `Cmd + Shift + 4`) các tab sau:
1. **Live Experiment** (khung hình + so sánh Baseline A / Method B + bộ nút giả lập sự cố).
2. **Sensor Monitor** (biểu đồ gia tốc, pitch và gói JSON `iot_imu`).
3. **Architecture** (sơ đồ luồng AIoT V1 + Live JSON Contract Inspector).
4. **Experiment Results** (ma trận 5 góc × 3 cự ly + nút Import CSV).
5. **System Status** (trạng thái module + biên phạm vi V1).

> **Lưu ý**: Giữ nguyên thanh nhãn `MOCK / PLACEHOLDER` khi chụp ảnh từ chế độ mô phỏng để đảm bảo trung thực khoa học.

---

## Phần 2: Hướng dẫn chạy Terminal khởi động dự án

### Cách 1: Chạy nhanh bằng 1 lệnh (Backend + Frontend cùng lúc)
Mở Terminal tại thư mục `NervousWalk/`:
```bash
cd /Users/nguyenhuuanh/Documents/education_chatbot_develop/Backend/NervousWalk
chmod +x start_demo.sh
./start_demo.sh
```

### Cách 2: Mở 2 Terminal riêng trong VS Code (khuyên dùng khi code)

**Terminal 1 — Backend (FastAPI + WebSocket)**
```bash
cd /Users/nguyenhuuanh/Documents/education_chatbot_develop/Backend/NervousWalk/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
- Swagger API Docs: `http://localhost:8000/docs`
- Health Check: `http://localhost:8000/api/health`
- WebSocket Telemetry: `ws://localhost:8000/ws/telemetry`

**Terminal 2 — Frontend (React + TypeScript + Tailwind)**
```bash
cd /Users/nguyenhuuanh/Documents/education_chatbot_develop/Backend/NervousWalk/web
npm install
npm run dev
```
- Mở trình duyệt: `http://localhost:5173`
- Trên header bấm **`Chạy kịch bản mẫu`** để xem tự động chuỗi `0° → +10° → +20° → mất camera → ngắt IMU → phục hồi`.
- Nếu chưa bật Backend, giao diện vẫn hoạt động bằng chế độ **Local Mock (`MOCK / PLACEHOLDER`)**.

### Cách 3: Chạy kiểm thử (Unit Tests)
```bash
cd /Users/nguyenhuuanh/Documents/education_chatbot_develop/Backend/NervousWalk
python3 -m unittest discover -s ai/tests -v
python3 -m unittest discover -s firmware/tests -v
python3 -m unittest discover -s fusion/tests -v
python3 -m unittest discover -s backend/tests -v
```

### Bảo mật `.env` & Đẩy cập nhật lên GitHub
- Tuyệt đối không commit file `.env`, API key hoặc video chứa danh tính (`.gitignore` đã chặn sẵn `.env`, `.env.*`, `*.pem`, `*.key`, `secrets/`).
- Sau khi chỉnh sửa code:
```bash
cd /Users/nguyenhuuanh/Documents/education_chatbot_develop/Backend/NervousWalk
git status
git add .
git commit -m "docs: add preliminary submission guide and startup instructions"
git push origin main
```

### Dừng server
- Nhấn `Ctrl + C` trong từng cửa sổ Terminal đang chạy `uvicorn` hoặc `npm run dev`.
