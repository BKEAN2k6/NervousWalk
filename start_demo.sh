#!/usr/bin/env bash
set -euo pipefail

echo "Starting NervousWalk V1 Demo..."
echo "Backend:  http://localhost:8000 (API docs: http://localhost:8000/docs)"
echo "Frontend: http://localhost:5173"
echo "Note: Simulation mode is labeled MOCK / PLACEHOLDER."

(
  cd backend
  if [ ! -d ".venv" ]; then
    python3 -m venv .venv
  fi
  source .venv/bin/activate
  pip install -q -r requirements.txt
  uvicorn app.main:app --reload --port 8000
) &
BACKEND_PID=$!

(
  cd web
  if [ ! -d "node_modules" ]; then
    npm install
  fi
  npm run dev
) &
FRONTEND_PID=$!

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null || true" EXIT INT TERM
wait
