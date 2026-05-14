#!/usr/bin/env bash
set -euo pipefail

YOLO_API_BASE="${YOLO_API_BASE:-http://127.0.0.1:${YOLO_PORT:-8000}}"

curl -sS "${YOLO_API_BASE}/health"
printf '\n'
