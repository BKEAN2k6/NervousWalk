# Kiến trúc NervousWalk V1 (AIoT Pipeline)

1. **Sensors**:
   - RGB Camera (laptop/USB) → frame stream kèm `timestamp_ms`.
   - ESP32 + MPU6050 IMU → `accel_mps2` (`m/s^2`), `gyro_radps` (`rad/s`), `pitch_rad`, `roll_rad`, `calibrated`, `timestamp_ms`.
2. **Laptop AI Inference (`ai/`)**:
   - Phân loại 4 lớp địa hình: `normal`, `uneven_surface`, `pothole`, `step`.
   - Xuất `ai_detection.schema.json`.
3. **Timestamp Sync & Conditional Ground-Plane Geometric Correction (`fusion/`)**:
   - Baseline A (fixed nominal angle) vs Method B (Camera + IMU geometric compensation).
   - Khi camera bị che/ngắt kết nối, IMU ngắt kết nối hoặc thiếu hiệu chuẩn → xuất `fusion_status: unavailable/uncertain`.
4. **Safety State Gate & Local Audio Alert (`backend/`)**:
   - Tuyệt đối không phát `"Safe path / Đường an toàn"`.
   - Phát cảnh báo âm thanh cục bộ theo `audio_cue` (`none`, `double_beep`, `rapid_beep`, `fault_tone`).
5. **Dashboard (`web/`)**:
   - 5 màn hình bắt buộc: Live Experiment, Sensor Monitor, Safety/Alert Stream, Experiment Results, System Status.
   - 1 tab Architecture mô tả luồng dữ liệu AIoT V1.
