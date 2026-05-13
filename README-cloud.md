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
- `POST /api/ai/chat`
- `POST /api/ai/classify`
- `POST /api/ai/story-idea`
- `POST /api/ai/dialogue`

`.sb3` 文件保存到 R2，D1 只保存用户、项目元数据、版本索引、扩展注册信息和比赛提交记录。AI P0 使用 MockProvider，不会把任何模型 Key 放到前端。
