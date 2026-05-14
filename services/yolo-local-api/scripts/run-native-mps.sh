#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

if [[ ! -d ".venv" ]]; then
  python3 -m venv .venv
fi

source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt

export YOLO_MODEL="${YOLO_MODEL:-yolo11n.pt}"
export YOLO_DEVICE="${YOLO_DEVICE:-mps}"
export YOLO_CONF="${YOLO_CONF:-0.35}"
export YOLO_IMGSZ="${YOLO_IMGSZ:-640}"
export YOLO_MAX_IMAGE_MB="${YOLO_MAX_IMAGE_MB:-5}"
export YOLO_ALLOWED_ORIGINS="${YOLO_ALLOWED_ORIGINS:-*}"
export YOLO_PORT="${YOLO_PORT:-8000}"

echo "Starting YOLO local API with YOLO_DEVICE=${YOLO_DEVICE} on port ${YOLO_PORT}."
echo "If MPS is unavailable, app.py will automatically fall back to CPU."
exec uvicorn app:app --host 0.0.0.0 --port "${YOLO_PORT}" --reload
