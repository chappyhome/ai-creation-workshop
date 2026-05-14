#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SAMPLE="${ROOT_DIR}/samples/test.jpg"
YOLO_API_BASE="${YOLO_API_BASE:-http://127.0.0.1:${YOLO_PORT:-8000}}"

if [[ ! -f "${SAMPLE}" ]]; then
  echo "请先放一张测试图片到 samples/test.jpg"
  exit 1
fi

curl -sS -X POST "${YOLO_API_BASE}/detect?task=campus_safety" \
  -F "file=@${SAMPLE}"
printf '\n'
