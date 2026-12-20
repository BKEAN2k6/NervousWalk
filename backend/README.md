# Module `backend/` — FastAPI + WebSocket Server

**Owner**: Leader (Full-stack & Integration)

## Run locally
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

- Health: `GET http://localhost:8000/api/health`
- Swagger docs: `http://localhost:8000/docs`
- WebSocket stream: `ws://localhost:8000/ws/telemetry`
- Fault injection: `POST http://localhost:8000/api/simulation/fault`
- Config update: `POST http://localhost:8000/api/simulation/config`

> Note: Telemetry emitted in simulation mode is explicitly flagged `data_source: "simulation_placeholder"` and `is_mock: true`.

## Run unit tests
```bash
python3 -m unittest discover -s tests
```
