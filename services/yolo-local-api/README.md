# YOLO Local API (Legacy)

> Deprecated: 当前 AI 创作工坊主流程已经放弃 YOLO 本地识别，改用 Cloudflare Worker 后端代理火山方舟 / 豆包多模态视觉理解。这个目录仅保留为历史测试服务，不再作为 AI 小助手默认依赖，也不会被默认启动。

`yolo-local-api` 是给 TurboWarp / AI 小助手扩展做本地视觉识别测试的独立服务。它只接收前端上传的图片，运行 Ultralytics YOLO 目标检测，然后返回适合 Scratch 积木读取的 JSON。

它不替代当前 Cloudflare Worker，也不直接访问摄像头。正确闭环是：

```text
浏览器 / TurboWarp 摄像头 -> canvas 截图 -> POST 到 YOLO API -> 返回 labels / objects / dangerLevel / suggestion -> AI 小助手读取
```

## 为什么 Docker 默认使用 CPU

当前机器是 Mac M4 mini，属于 Apple Silicon。Docker Desktop 在 macOS 上运行 Linux 容器，容器内通常不能直接使用 Apple MPS/GPU 加速。为了保证干净部署和接口测试稳定，Docker 版本默认使用 CPU 推理。

如果要利用 Mac M4 mini 的 MPS/GPU，请使用下面的 Native MPS 方式，在 macOS 主机 Python 环境中运行。

## 为什么摄像头不在容器里打开

摄像头权限属于浏览器和操作系统隐私权限。Docker 容器里直接打开摄像头会带来权限、设备映射和跨平台问题，也不符合 TurboWarp 的真实运行方式。

本服务只做一件事：接收图片并检测。摄像头由浏览器 / TurboWarp 前端打开，每 1-2 秒截一张图发给 API。

## Docker CPU 启动

```bash
cd services/yolo-local-api
docker compose up --build
```

服务地址：

```text
http://127.0.0.1:8000
```

如果 8000 端口已被其他服务占用，可以换端口：

```bash
YOLO_PORT=8010 docker compose up --build
```

健康检查：

```bash
bash scripts/test-health.sh
```

换端口时：

```bash
YOLO_PORT=8010 bash scripts/test-health.sh
```

## Native MPS 启动

在 Mac M4 mini 主机上运行：

```bash
cd services/yolo-local-api
bash scripts/run-native-mps.sh
```

如果 8000 端口已被其他服务占用：

```bash
YOLO_PORT=8010 bash scripts/run-native-mps.sh
```

脚本会：

- 创建 `.venv`
- 安装 `requirements.txt`
- 设置 `YOLO_DEVICE=mps`
- 启动 `uvicorn`

如果当前 Python / PyTorch 环境不支持 MPS，`app.py` 会自动 fallback 到 CPU，并在日志和 `/health` 中体现。

## 配置项

通过环境变量配置：

| 变量 | 默认值 | 说明 |
|---|---:|---|
| `YOLO_MODEL` | `yolo11n.pt` | Ultralytics 模型文件或模型名 |
| `YOLO_DEVICE` | `cpu` | `cpu` / `mps` / `cuda` |
| `YOLO_CONF` | `0.35` | 置信度阈值 |
| `YOLO_IMGSZ` | `640` | 推理图片尺寸 |
| `YOLO_MAX_IMAGE_MB` | `5` | 单张图片大小限制 |
| `YOLO_ALLOWED_ORIGINS` | `*` | CORS 来源，多个用逗号分隔 |

## API

### GET /health

```bash
curl http://127.0.0.1:8000/health
```

返回示例：

```json
{
  "ok": true,
  "service": "yolo-local-api",
  "model": "yolo11n.pt",
  "device": "cpu",
  "requestedDevice": "cpu",
  "imgsz": 640,
  "conf": 0.35,
  "error": null
}
```

### POST /detect

接收 `multipart/form-data`：

- `file`: 图片文件
- `task`: 可选，默认 `general`

可选任务：

- `general`
- `campus_safety`
- `garbage_sorting`
- `plant_doctor`
- `sports_coach`

测试：

```bash
# 先放一张图片到 samples/test.jpg
bash scripts/test-detect.sh
```

等价 curl：

```bash
curl -X POST "http://127.0.0.1:8000/detect?task=campus_safety" \
  -F "file=@samples/test.jpg"
```

如果服务运行在 8010：

```bash
YOLO_PORT=8010 bash scripts/test-detect.sh
```

### POST /detect-base64

接收 JSON：

```json
{
  "imageBase64": "data:image/jpeg;base64,...",
  "task": "campus_safety"
}
```

返回格式与 `/detect` 一致。

## 返回结构

```json
{
  "ok": true,
  "task": "campus_safety",
  "model": "yolo11n.pt",
  "device": "cpu",
  "elapsedMs": 123.45,
  "objects": [
    {
      "label": "person",
      "score": 0.92,
      "box": {
        "xmin": 100,
        "ymin": 50,
        "xmax": 300,
        "ymax": 400
      }
    }
  ],
  "labels": ["person"],
  "counts": {
    "person": 1,
    "bottle": 0,
    "cup": 0,
    "book": 0,
    "chair": 0,
    "total": 1
  },
  "score": 0.92,
  "dangerLevel": 1,
  "summary": "检测到 1 个目标：person",
  "suggestion": "当前未发现明显风险。",
  "report": {
    "objects": [],
    "labels": [],
    "dangerLevel": 1,
    "suggestion": "当前未发现明显风险。"
  }
}
```

## 轻量任务规则

### campus_safety

- `person >= 3`：风险等级至少为 3，提醒保持距离。
- `person >= 5`：风险等级至少为 4，提醒人员聚集。
- 检测到 `sports ball` / `bicycle` / `skateboard`：风险等级增加 1。

### garbage_sorting

- 检测到 `bottle` / `cup` / `book` / `paper` 类目标时，返回谨慎的可回收建议。
- 普通 YOLO 不能精确识别所有垃圾类别，因此不会假装给出绝对分类。

### plant_doctor

- 普通 YOLO 预训练模型不能诊断植物病害。
- 当前只说明已检测常见物体，植物健康建议需要接入专门植物模型或多模态模型。

### sports_coach

- 普通 YOLO 只检测 `person`，不做姿态评分。
- 检测到人时，提示后续可接入姿态识别模型。

## TurboWarp / AI 小助手接入建议

前端每 1-2 秒：

1. 从 `video` 画面 `drawImage` 到 `canvas`
2. 使用 `canvas.toBlob("image/jpeg", 0.7)`
3. `POST` 到 `http://127.0.0.1:8000/detect`
4. 读取 `labels` / `dangerLevel` / `suggestion`
5. 更新 AI 小助手扩展内部状态

示意代码：

```js
canvas.toBlob(async blob => {
  const form = new FormData();
  form.append('file', blob, 'frame.jpg');
  form.append('task', 'campus_safety');
  const response = await fetch('http://127.0.0.1:8000/detect', {
    method: 'POST',
    body: form
  });
  const result = await response.json();
  // result.labels / result.dangerLevel / result.suggestion
}, 'image/jpeg', 0.7);
```

这个本地 YOLO API 适合作为课堂和本机测试服务。正式线上比赛场景仍建议走 Cloudflare Worker 后端统一鉴权、限流和安全策略。
