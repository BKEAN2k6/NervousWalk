# Module `web/` — NervousWalk V1 Dashboard

**Owner**: Leader (Full-stack & Integration)

## Run locally
```bash
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:5173`.
- Tự động kết nối `ws://localhost:8000/ws/telemetry` nếu Backend FastAPI đang chạy.
- Nếu chưa bật Backend, giao diện tự chuyển sang chế độ **Local Simulation (`MOCK / PLACEHOLDER`)** để kiểm thử đầy đủ 5 màn hình, giả lập sự cố và tab Architecture.
