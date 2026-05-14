# 人工智能创新挑战赛 AI 扩展与模板

本文档说明“AI 小助手”扩展、比赛模板入口，以及后续接入真实多模态模型的方式。当前实现保持 TurboWarp 原编辑器不变，学生作品仍然是 `.sb3` 项目。

## AI 小助手积木

扩展库中新增“AI 小助手”，第一阶段积木如下：

- `选择一张图片`：打开本地图片选择器，将图片转为 base64，供后续识别使用。
- `用 AI 识别图片，任务为 [任务类型]`：调用后端 `/api/ai/vision/analyze`，识别结果会缓存在扩展内。
- `AI 危险等级`：返回最近一次识别的风险等级，数字 1-5，数值越高越需要提醒。
- `AI 分数`：返回最近一次识别的综合分数，适合用来控制变量、计分或动画。
- `AI 场景`：返回识别出的场景，例如“走廊”“垃圾分类投放点”。
- `AI 标签`：返回标签字符串，例如“地面积水，学生奔跑”。
- `AI 风险原因`：返回风险说明。
- `AI 建议`：返回适合学生理解的处理建议。
- `AI 播报词`：返回可以直接让角色朗读的短句。
- `AI 报告`：返回一段完整巡检或观察报告。
- `问 AI [文本]`：调用后端 `/api/ai/text/chat`，返回简短友好的回答。
- `让 AI 扮演 [角色] 回答 [问题]`：调用后端 `/api/ai/text/chat`，带角色参数生成回答。

任务类型下拉菜单：

- 校园安全
- 垃圾分类
- 植物医生
- 文明校园
- 运动教练
- 智能NPC

后端视觉主流程使用火山方舟 / 豆包多模态模型。API Key 只配置在 Worker 环境变量中，前端 AI 小助手只调用 `/api/ai/vision/analyze`，不会直接接触模型密钥。

## 六个比赛模板

模板入口位于原编辑器的“文件”菜单中：`比赛模板`。点击后会在编辑器内打开 Modal，不跳转到新页面。

当前模板文件位于：

- `static/templates/competition/ai-campus-safety.sb3`
- `static/templates/competition/ai-waste-sorting.sb3`
- `static/templates/competition/ai-plant-doctor.sb3`
- `static/templates/competition/ai-civil-campus.sb3`
- `static/templates/competition/ai-sports-coach.sb3`
- `static/templates/competition/ai-smart-npc.sb3`

第一阶段模板是可打开的 `.sb3` 占位模板，后续可以替换为完整教学模板。

## 模板设计建议

### AI 校园安全提醒员

- 角色：AI 助手、值日生、风险提示牌。
- 变量：`AI危险等级`、`AI分数`、`AI场景`、`AI报告`。
- 广播：`开始AI识别`、`安全提醒`、`危险提醒`。
- 流程：选择校园图片，识别“校园安全”，当危险等级大于等于 4 时播放警示动画，否则显示安全提示。

### AI 垃圾分类监督员

- 角色：垃圾桶、环保监督员、垃圾物品。
- 变量：`AI分数`、`AI标签`、`AI建议`。
- 广播：`开始AI识别`、`分类正确`、`分类提醒`。
- 流程：选择垃圾图片，识别“垃圾分类”，根据标签让角色移动到对应垃圾桶。

### AI 植物医生

- 角色：植物、植物医生、照护记录本。
- 变量：`AI场景`、`AI标签`、`AI报告`。
- 广播：`开始观察`、`需要浇水`、`健康鼓励`。
- 流程：选择植物照片，识别“植物医生”，根据报告给出浇水、通风、观察建议。

### AI 文明校园观察员

- 角色：文明观察员、星星奖励、校园场景。
- 变量：`AI分数`、`AI标签`、`AI播报词`。
- 广播：`发现文明行为`、`需要改进`、`播报提醒`。
- 流程：识别校园行为图片，高分时播放表扬动画，低分时显示改进建议。

### AI 运动姿态小教练

- 角色：运动教练、学生、计分牌。
- 变量：`AI危险等级`、`AI分数`、`AI建议`。
- 广播：`开始运动检查`、`姿态提醒`、`安全通过`。
- 流程：识别运动图片，根据危险等级提醒热身、保持距离或调整动作。

### AI 智能 NPC 故事游戏

- 角色：NPC、玩家、任务道具。
- 变量：`AI回答`、`任务线索`。
- 广播：`询问NPC`、`获得线索`、`进入下一关`。
- 流程：用“让 AI 扮演 [角色] 回答 [问题]”生成 NPC 对话，把回答显示在气泡中推动剧情。

## 学生如何从模板另存为自己的作品

1. 在原编辑器中打开“文件”菜单。
2. 点击“比赛模板”。
3. 选择模板并点击“打开模板”。
4. 在编辑器里继续拖积木、改角色、改造型和声音。
5. 点击顶部保存按钮。

模板打开后会被标记为 `sourceType: template`，保存时会创建当前登录用户自己的云端作品，不会覆盖模板原件。

## 老师如何新增或替换模板

新增模板建议按以下步骤：

1. 使用 TurboWarp 编辑器制作完整模板。
2. 导出真实 `.sb3` 文件。
3. 放入 `static/templates/competition/`。
4. 在 `src/lib/cloud/competition-templates.js` 中新增一条模板配置，填写标题、简介、年级、AI 能力和 `sb3Url`。
5. 运行 `npm run build` 验证前端仍可构建。

不要把模板做成外部页面，也不要把模板保存为自定义 JSON。模板必须是可被 TurboWarp 原 VM 加载的 `.sb3`。

## 后端如何接入豆包多模态模型

后端入口位于 `worker/src/ai.ts`，豆包调用封装在 `worker/src/doubaoClient.ts`，提示词在 `worker/src/prompts.ts`，结构化结果归一化在 `worker/src/normalize.ts`。

当前视觉接口：

- `POST /api/ai/vision/analyze`
- `POST /api/ai/text/chat`
- `POST /api/ai/report/generate`
- `GET /api/ai/tasks`

配置要求：

1. `DOUBAO_API_KEY` 只放在 Worker 环境变量或 Cloudflare Secrets 中。
2. `DOUBAO_BASE_URL` 使用火山方舟控制台复制的请求地址，不在代码里自动拼接不确定路径。
3. `DOUBAO_MODEL` 默认示例为 `doubao-seed-2.0-mini`；如果该模型不支持图片输入，请切换到控制台中支持视觉理解的豆包多模态模型。
4. 前端扩展只调用 `/api/ai/*`，不能直接访问第三方 AI API。
5. 继续保留每日调用限制、prompt 长度限制和儿童安全过滤。
6. 模型返回结果会归一化为 `VisionAnalyzeResult` 结构，避免影响 Scratch 积木返回值。

`VisionAnalyzeResult` 返回结构示例：

```json
{
  "ok": true,
  "provider": "doubao",
  "model": "doubao-seed-2.0-mini",
  "taskType": "campus_safety",
  "scene": "走廊",
  "labels": ["地面积水", "学生奔跑"],
  "dangerLevel": 4,
  "score": 82,
  "riskReasons": ["地面积水可能导致滑倒", "学生奔跑会增加碰撞风险"],
  "suggestion": "请提醒同学慢行，并尽快清理积水区域。",
  "broadcastText": "发现中高风险，请注意地面积水和奔跑行为。",
  "report": {
    "summary": "本次巡检发现走廊存在地面积水和奔跑行为。",
    "evidence": ["地面疑似有水", "人物运动速度较快"],
    "nextAction": "提醒慢行并处理地面"
  },
  "createdAt": 1710000000000,
  "elapsedMs": 1234
}
```
