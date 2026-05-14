from __future__ import annotations

import base64
import io
import logging
import os
import time
from collections import Counter
from typing import Any, Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from PIL import Image, UnidentifiedImageError
from ultralytics import YOLO

try:
    import torch
except Exception:  # pragma: no cover - torch import errors are environment-specific
    torch = None


logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("yolo-local-api")


SERVICE_NAME = "yolo-local-api"
MODEL_NAME = os.getenv("YOLO_MODEL", "yolo11n.pt")
REQUESTED_DEVICE = os.getenv("YOLO_DEVICE", "cpu").strip().lower() or "cpu"
CONF = float(os.getenv("YOLO_CONF", "0.35"))
IMGSZ = int(os.getenv("YOLO_IMGSZ", "640"))
MAX_IMAGE_MB = float(os.getenv("YOLO_MAX_IMAGE_MB", "5"))
MAX_IMAGE_BYTES = int(MAX_IMAGE_MB * 1024 * 1024)
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("YOLO_ALLOWED_ORIGINS", "*").split(",")
    if origin.strip()
]
VALID_TASKS = {
    "general",
    "campus_safety",
    "garbage_sorting",
    "plant_doctor",
    "sports_coach",
}

MODEL: Optional[YOLO] = None
MODEL_LOAD_ERROR: Optional[str] = None
ACTIVE_DEVICE = "cpu"


class Base64DetectRequest(BaseModel):
    imageBase64: str
    task: str = "general"


app = FastAPI(title=SERVICE_NAME, version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS or ["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


def resolve_device(requested: str) -> str:
    if requested == "mps":
        if torch is not None and getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
            return "mps"
        logger.warning("YOLO_DEVICE=mps was requested, but MPS is unavailable. Falling back to cpu.")
        return "cpu"
    if requested in {"cpu", "cuda"}:
        return requested
    logger.warning("Unknown YOLO_DEVICE=%s. Falling back to cpu.", requested)
    return "cpu"


@app.on_event("startup")
def load_model_once() -> None:
    global ACTIVE_DEVICE, MODEL, MODEL_LOAD_ERROR
    ACTIVE_DEVICE = resolve_device(REQUESTED_DEVICE)
    try:
        logger.info("Loading YOLO model=%s device=%s imgsz=%s conf=%s", MODEL_NAME, ACTIVE_DEVICE, IMGSZ, CONF)
        MODEL = YOLO(MODEL_NAME)
        MODEL_LOAD_ERROR = None
    except Exception as exc:  # pragma: no cover - depends on model download/env
        MODEL = None
        MODEL_LOAD_ERROR = f"Failed to load YOLO model {MODEL_NAME}: {exc}"
        logger.exception("YOLO model load failed")


def require_model() -> YOLO:
    if MODEL is None:
        message = MODEL_LOAD_ERROR or "YOLO model is not loaded."
        raise HTTPException(status_code=503, detail=message)
    return MODEL


def normalize_task(task: str) -> str:
    value = (task or "general").strip()
    if value not in VALID_TASKS:
        raise HTTPException(status_code=400, detail=f"Unsupported task: {value}")
    return value


def validate_image_bytes(data: bytes, content_type: Optional[str] = None) -> Image.Image:
    if not data:
        raise HTTPException(status_code=400, detail="Image file is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail=f"Image too large. Limit is {MAX_IMAGE_MB:g}MB.")
    if content_type and not content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Uploaded file must be an image.")
    try:
        image = Image.open(io.BytesIO(data))
        image.verify()
        image = Image.open(io.BytesIO(data)).convert("RGB")
        return image
    except UnidentifiedImageError:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.")
    except Exception as exc:
        logger.warning("Image validation failed: %s", exc)
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.")


def decode_data_url(image_base64: str) -> tuple[bytes, str]:
    value = (image_base64 or "").strip()
    if not value:
        raise HTTPException(status_code=400, detail="imageBase64 is required.")
    if not value.startswith("data:image/"):
        raise HTTPException(status_code=400, detail="imageBase64 must be a data:image/* URL.")
    try:
        header, encoded = value.split(",", 1)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid base64 image format.")
    content_type = header.removeprefix("data:").split(";")[0]
    try:
        data = base64.b64decode(encoded, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 image data.")
    return data, content_type


def run_detection(image: Image.Image) -> list[dict[str, Any]]:
    model = require_model()
    try:
        results = model.predict(
            image,
            imgsz=IMGSZ,
            conf=CONF,
            device=ACTIVE_DEVICE,
            verbose=False,
        )
    except Exception as exc:
        logger.exception("YOLO inference failed")
        raise HTTPException(status_code=500, detail="YOLO inference failed. Please check server logs.")

    if not results:
        return []

    result = results[0]
    names = result.names or {}
    objects: list[dict[str, Any]] = []
    boxes = getattr(result, "boxes", None)
    if boxes is None:
        return objects

    for box in boxes:
        cls_id = int(box.cls[0].item())
        label = str(names.get(cls_id, cls_id))
        score = round(float(box.conf[0].item()), 4)
        xyxy = box.xyxy[0].tolist()
        objects.append(
            {
                "label": label,
                "score": score,
                "box": {
                    "xmin": round(float(xyxy[0]), 2),
                    "ymin": round(float(xyxy[1]), 2),
                    "xmax": round(float(xyxy[2]), 2),
                    "ymax": round(float(xyxy[3]), 2),
                },
            }
        )
    return objects


def make_counts(objects: list[dict[str, Any]]) -> dict[str, int]:
    counter = Counter(obj["label"] for obj in objects)
    counts = {
        "person": counter.get("person", 0),
        "bottle": counter.get("bottle", 0),
        "cup": counter.get("cup", 0),
        "book": counter.get("book", 0),
        "chair": counter.get("chair", 0),
        "total": len(objects),
    }
    if counter.get("sports ball", 0):
        counts["sports ball"] = counter["sports ball"]
    if counter.get("bicycle", 0):
        counts["bicycle"] = counter["bicycle"]
    if counter.get("skateboard", 0):
        counts["skateboard"] = counter["skateboard"]
    return counts


def summarize_general(labels: list[str], counts: dict[str, int]) -> tuple[int, str, str]:
    if counts["total"] == 0:
        return 1, "暂未检测到明显目标。", "当前未发现明显风险。"
    shown = "、".join(labels[:6])
    return 1, f"检测到 {counts['total']} 个目标：{shown}", "当前未发现明显风险。"


def apply_task_rules(task: str, objects: list[dict[str, Any]]) -> tuple[int, str, str]:
    labels = sorted(set(obj["label"] for obj in objects))
    counts = make_counts(objects)
    danger_level, summary, suggestion = summarize_general(labels, counts)

    if task == "campus_safety":
        person_count = counts.get("person", 0)
        danger_level = 1
        if person_count >= 3:
            danger_level = max(danger_level, 3)
            suggestion = "检测到多名同学，请提醒大家保持距离，慢行通过。"
        if person_count >= 5:
            danger_level = max(danger_level, 4)
            suggestion = "检测到人员聚集，请提醒同学分散活动，避免拥挤。"
        risky_items = {"sports ball", "bicycle", "skateboard"}
        if risky_items.intersection(labels):
            danger_level = min(5, danger_level + 1)
            suggestion = "画面中可能有运动器材或骑行工具，请注意校园通道安全。"
        if counts["total"] == 0:
            summary = "暂未检测到明显校园安全目标。"
            suggestion = "当前未发现明显风险。"
        else:
            summary = f"校园安全检测到 {counts['total']} 个目标：{'、'.join(labels[:6])}"

    elif task == "garbage_sorting":
        recyclable = [item for item in ["bottle", "cup", "book"] if counts.get(item, 0) > 0]
        paper_like = "paper" in labels or "newspaper" in labels
        if recyclable or paper_like:
            names = "、".join(recyclable + (["paper"] if paper_like else []))
            summary = f"可能检测到可回收相关物品：{names}。"
            suggestion = "这些物品可能属于可回收物，请继续确认材质后投入可回收垃圾桶。"
        else:
            summary = "暂未检测到常见可回收物。"
            suggestion = "普通 YOLO 只能识别部分常见物体，垃圾分类还需要结合材质继续确认。"
        danger_level = 1

    elif task == "plant_doctor":
        summary = "当前仅检测画面中的常见物体，不能诊断植物病害。"
        suggestion = "植物健康建议需要接入专门植物模型或多模态模型；现在可以先确认画面中是否拍到了植物。"
        danger_level = 1

    elif task == "sports_coach":
        if counts.get("person", 0) > 0:
            summary = f"已检测到 {counts['person']} 名运动者。"
            suggestion = "已检测到运动者，可后续接入姿态识别模型判断动作是否标准。"
        else:
            summary = "暂未检测到运动者。"
            suggestion = "请让运动者进入画面中央，再进行检测。"
        danger_level = 1

    return danger_level, summary, suggestion


def build_response(task: str, objects: list[dict[str, Any]], elapsed_ms: float) -> dict[str, Any]:
    labels = sorted(set(obj["label"] for obj in objects))
    counts = make_counts(objects)
    score = round(max((obj["score"] for obj in objects), default=0.0), 4)
    danger_level, summary, suggestion = apply_task_rules(task, objects)
    report = {
        "objects": objects,
        "labels": labels,
        "dangerLevel": danger_level,
        "suggestion": suggestion,
    }
    return {
        "ok": True,
        "task": task,
        "model": MODEL_NAME,
        "device": ACTIVE_DEVICE,
        "elapsedMs": round(elapsed_ms, 2),
        "objects": objects,
        "labels": labels,
        "counts": counts,
        "score": score,
        "dangerLevel": danger_level,
        "summary": summary,
        "suggestion": suggestion,
        "report": report,
    }


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "ok": MODEL is not None,
        "service": SERVICE_NAME,
        "model": MODEL_NAME,
        "device": ACTIVE_DEVICE,
        "requestedDevice": REQUESTED_DEVICE,
        "imgsz": IMGSZ,
        "conf": CONF,
        "error": MODEL_LOAD_ERROR,
    }


@app.post("/detect")
async def detect(
    file: UploadFile = File(...),
    task_query: str = Query("general", alias="task"),
    task_form: Optional[str] = Form(None, alias="task"),
) -> dict[str, Any]:
    task = normalize_task(task_form or task_query)
    data = await file.read()
    image = validate_image_bytes(data, file.content_type)
    start = time.perf_counter()
    objects = run_detection(image)
    elapsed_ms = (time.perf_counter() - start) * 1000
    return build_response(task, objects, elapsed_ms)


@app.post("/detect-base64")
async def detect_base64(payload: Base64DetectRequest) -> dict[str, Any]:
    task = normalize_task(payload.task)
    data, content_type = decode_data_url(payload.imageBase64)
    image = validate_image_bytes(data, content_type)
    start = time.perf_counter()
    objects = run_detection(image)
    elapsed_ms = (time.perf_counter() - start) * 1000
    return build_response(task, objects, elapsed_ms)
