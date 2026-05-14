# AI 创作工坊 Cloudflare 后端

这个仓库仍然启动原 TurboWarp 编辑器。P0 只在原编辑器菜单栏中增加登录、云保存、我的作品、提交比赛和 AI 小助手扩展。

## 本地运行

1. 安装前端依赖并启动 TurboWarp 编辑器：

```bash
npm install
npm start
```

编辑器默认地址是 `http://localhost:8601/editor.html`。

2. 准备 Worker 本地环境：

```bash
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply ai_creation_workshop --local
npx wrangler dev --local --port 8787
```

3. 让前端请求本地 Worker：

```js
localStorage.setItem('aiw:apiBase', 'http://localhost:8787')
```

刷新编辑器后即可测试注册、登录、保存到云端、我的作品和 AI 小助手。`.dev.vars` 中 `COOKIE_SECURE=false` 只用于本地 HTTP 调试；生产环境不要关闭 Secure Cookie。

AI 视觉理解使用火山方舟 / 豆包模型，密钥只放在 Worker 环境变量中：

```bash
DOUBAO_API_KEY=your_api_key_here
DOUBAO_BASE_URL=https://ark.cn-beijing.volces.com/api/coding/v3/chat/completions
DOUBAO_MODEL=doubao-seed-2.0-mini
DOUBAO_API_FORMAT=openai
DOUBAO_TIMEOUT_MS=15000
DOUBAO_MAX_IMAGE_MB=3
AI_DAILY_LIMIT=50
AI_REALTIME_MINUTE_LIMIT=60
AI_REALTIME_DAILY_LIMIT=1000
```

如果 `doubao-seed-2.0-mini` 不支持图片输入，请只修改 `DOUBAO_MODEL` 为火山方舟控制台中支持图片理解的豆包视觉/多模态模型。当前代码按 OpenAI-compatible chat completions 请求发送，`DOUBAO_BASE_URL` 需要是完整的 `/chat/completions` 地址。Coding Plan 的 OpenAI-compatible 地址通常是 `https://ark.cn-beijing.volces.com/api/coding/v3/chat/completions`；在线推理 Chat API 通常是 `https://ark.cn-beijing.volces.com/api/v3/chat/completions`，以你的控制台开通类型为准。

## Cloudflare 资源

生产部署前需要创建：

```bash
npx wrangler d1 create ai_creation_workshop
npx wrangler r2 bucket create ai-creation-projects
npx wrangler kv namespace create CONFIG_KV
```

把 Cloudflare 返回的 `database_id` 和 KV `id` 写入 `wrangler.toml`，然后执行：

```bash
npx wrangler d1 migrations apply ai_creation_workshop
npx wrangler secret put AUTH_SECRET
npx wrangler secret put DOUBAO_API_KEY
npx wrangler secret put DOUBAO_BASE_URL
npx wrangler deploy
```

## 已实现 API

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/projects`
- `POST /api/projects`
- `GET /api/projects/:id`
- `PUT /api/projects/:id`
- `DELETE /api/projects/:id`
- `POST /api/projects/:id/fork`
- `POST /api/projects/:id/thumbnail`
- `GET /api/projects/:id/download`
- `POST /api/projects/:id/submit`
- `GET /api/submissions/:id`
- `GET /api/extensions`
- `GET /api/extensions/manifest`
- `POST /api/admin/extensions`
- `PUT /api/admin/extensions/:id`
- `DELETE /api/admin/extensions/:id`
- `GET /api/ai/providers`
- `POST /api/ai/vision/analyze`
- `POST /api/ai/chat`
- `POST /api/ai/classify`
- `POST /api/ai/story-idea`
- `POST /api/ai/dialogue`

`.sb3` 文件保存到 R2，D1 只保存用户、项目元数据、版本索引、扩展注册信息和比赛提交记录。AI 视觉主流程由 Worker 代理豆包多模态模型，不会把任何模型 Key 放到前端，也不会把原始摄像头图片落盘。

## 豆包视觉接口测试

```bash
curl -X POST http://127.0.0.1:8787/api/ai/vision/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "imageBase64": "data:image/jpeg;base64,...",
    "taskType": "campus_safety",
    "templateId": "campus-safety"
  }'
```

返回字段会被 AI 小助手映射到积木：

- `dangerLevel` -> AI 危险等级
- `score` -> AI 分数
- `labels` -> AI 标签
- `riskReasons` -> AI 风险原因
- `suggestion` -> AI 建议
- `broadcastText` -> AI 播报词
- `report` -> AI 报告

## 比赛模板 TaskType

- AI 校园安全提醒员 -> `campus_safety`
- AI 垃圾分类监督员 -> `garbage_sorting`
- AI 植物医生 -> `plant_doctor`
- AI 文明校园观察员 -> `civilized_campus`
- AI 运动姿态小教练 -> `sports_coach`
- AI 智能 NPC 故事游戏 -> `npc_story`

## 为什么放弃 YOLO

YOLO 本地服务只能做通用目标检测，例如 `person`、`bottle`、`chair`，不能可靠理解校园安全、文明校园、植物状态或 NPC 剧情。比赛模板需要结构化的场景理解、风险原因、建议、播报词和报告，所以主流程改为 Doubao Vision Backend。历史 YOLO 服务已标记为 legacy，见 `docs/legacy-yolo.md`。

## 常见错误

- `MODEL_ERROR`：先检查 `DOUBAO_API_KEY`、`DOUBAO_BASE_URL`、`DOUBAO_MODEL` 是否与火山方舟控制台一致；`DOUBAO_BASE_URL` 不能只填到 `/api/coding`，OpenAI-compatible 调用需要完整 `/chat/completions`。
- 模型不识别图片：切换 `DOUBAO_MODEL` 到支持图片理解的豆包视觉/多模态模型。
- 本地登录态丢失：确认 `.dev.vars` 中本地 HTTP 调试设置了 `COOKIE_SECURE=false`。
- 图片过大：前端默认把摄像头截图压缩为 JPEG，后端默认限制 `DOUBAO_MAX_IMAGE_MB=3`。
- `429 Too Many Requests`：普通文字/单图 AI 默认每天 50 次；摄像头慢速观察使用独立额度，默认每分钟 60 帧、每天 1000 帧，可用 `AI_REALTIME_MINUTE_LIMIT` 和 `AI_REALTIME_DAILY_LIMIT` 调整。
