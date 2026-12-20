# NervousWalk V1 — Engineering Rules & Scope

- **Project Name**: NervousWalk – Gậy hỗ trợ di chuyển thông minh ứng dụng AI và cảm biến quán tính.
- **Team (4 members)**:
  1. Leader: Full-stack & Integration (`backend/`, `web/`, `shared/`)
  2. AI/CV (`ai/`)
  3. Embedded/IoT (`firmware/`)
  4. Sensor Fusion / Research Validation (`fusion/`)
- **Strict V1 In-Scope**: RGB camera/video, 4 terrain classes (`normal`, `uneven_surface`, `pothole`, `step`), ESP32 + MPU6050 IMU streaming with timestamps, laptop-based AI inference, conditional ground-plane geometric correction, local audio warning, FastAPI + WebSocket backend, React/TypeScript/Tailwind dashboard (5 screens + Architecture).
- **Strict Out-of-Scope**: Robotic balancing/exoskeleton, GPS tracking, SOS calling, mobile apps, patient accounts/EHR, 3D Digital Twin, clinical safety claims.
- **Data Integrity**:
  - Never hard-code fake metrics as real experimental results. Label simulated data `MOCK / PLACEHOLDER`.
  - Never borrow metrics from SafeHome or external papers.
  - Units: timestamps in `ms`, accel in `m/s^2`, gyro in `rad/s`, angles in `rad` (degrees only at UI display), distance in `m`.
- **Safety State Rule**:
  - On camera occlusion/disconnect, IMU disconnect, or missing calibration, emit `unavailable` or `uncertain`.
  - NEVER emit or display "Safe path / Đường an toàn".
