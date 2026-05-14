import {
    Env,
    SessionUser,
    errorResponse,
    jsonResponse,
    nowIso,
    randomId,
    readJson,
    requireUser
} from './security';

interface ExtensionPayload {
    name?: string;
    description?: string;
    url?: string;
    icon_url?: string;
    type?: string;
    status?: string;
    permissions?: string[];
    author?: string;
}

const defaultManifest = [{
    id: 'ai-helper',
    name: 'AI 小助手',
    description: '可以在作品里调用 AI 实时摄像头观察、图片识别、危险等级、报告生成和角色对话',
    url: '/extensions/ai-helper.js',
    runtime_id: 'aiHelper',
    type: 'sandboxed',
    permissions: ['network:api.ai', 'file:image', 'camera:video'],
    icon: '/extensions/ai-helper.svg',
    enabled: true
}];

const parsePermissions = (value: string | null) => {
    if (!value) return [];
    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
};

const extensionRowToManifest = (row: {
    id: string;
    name: string;
    description: string;
    url: string;
    icon_url: string | null;
    type: string;
    status: string;
    permissions_json: string | null;
}) => ({
    description: row.description,
    enabled: row.status === 'enabled',
    icon: row.icon_url || '',
    id: row.id,
    name: row.name,
    permissions: parsePermissions(row.permissions_json),
    runtime_id: row.id === 'ai-helper' ? 'aiHelper' : row.id,
    type: row.type,
    url: row.url
});

const requireAdmin = async (request: Request, env: Env): Promise<SessionUser> => {
    const user = await requireUser(request, env);
    if (user.role !== 'admin') {
        throw errorResponse(request, env, '只有管理员可以管理扩展。', 403);
    }
    return user;
};

const isAllowedExtensionUrl = (env: Env, url: string) => {
    if (url.startsWith('/extensions/')) return true;
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch (e) {
        return false;
    }
    if (parsed.protocol !== 'https:') return false;
    const allowed = (env.EXTENSION_ALLOWED_ORIGINS || '')
        .split(',')
        .map(item => item.trim())
        .filter(Boolean);
    return allowed.length === 0 || allowed.includes(parsed.origin);
};

const validatePayload = (env: Env, payload: ExtensionPayload, user: SessionUser) => {
    if (!payload.name || !payload.url) {
        throw new Error('扩展名称和 URL 必填。');
    }
    if (!isAllowedExtensionUrl(env, payload.url)) {
        throw new Error('第三方扩展必须使用 HTTPS，并且来源需要加入白名单。');
    }
    const type = payload.type || 'sandboxed';
    if (type === 'unsandboxed' && user.role !== 'admin') {
        throw new Error('非沙盒扩展风险较高，只能由管理员启用。');
    }
    return {
        description: payload.description || '',
        iconUrl: payload.icon_url || '',
        name: payload.name,
        permissions: JSON.stringify(payload.permissions || []),
        status: payload.status || 'pending',
        type,
        url: payload.url
    };
};

const listExtensions = async (request: Request, env: Env) => {
    try {
        const {results} = await env.DB.prepare('select * from extensions order by created_at desc').all();
        return jsonResponse(request, env, {extensions: results});
    } catch (e) {
        return jsonResponse(request, env, {extensions: []});
    }
};

const manifest = async (request: Request, env: Env) => {
    try {
        const {results} = await env.DB.prepare(
            'select * from extensions where status = ? order by created_at desc'
        ).bind('enabled').all<{
            id: string;
            name: string;
            description: string;
            url: string;
            icon_url: string | null;
            type: string;
            status: string;
            permissions_json: string | null;
        }>();
        const remote = results.map(extensionRowToManifest);
        const seen = new Set(remote.map(extension => extension.id));
        return jsonResponse(request, env, {
            extensions: remote.concat(defaultManifest.filter(extension => !seen.has(extension.id)))
        });
    } catch (e) {
        return jsonResponse(request, env, {extensions: defaultManifest});
    }
};

const createExtension = async (request: Request, env: Env) => {
    const user = await requireAdmin(request, env);
    const body = await readJson<ExtensionPayload>(request);
    let data;
    try {
        data = validatePayload(env, body, user);
    } catch (e) {
        return errorResponse(request, env, e instanceof Error ? e.message : '扩展信息不正确。');
    }
    const id = randomId();
    const now = nowIso();
    await env.DB.prepare(
        'insert into extensions (id, name, description, url, icon_url, type, status, permissions_json, author, created_by, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
        id,
        data.name,
        data.description,
        data.url,
        data.iconUrl,
        data.type,
        data.status,
        data.permissions,
        body.author || '',
        user.id,
        now,
        now
    ).run();
    return jsonResponse(request, env, {id});
};

const updateExtension = async (request: Request, env: Env, id: string) => {
    const user = await requireAdmin(request, env);
    const body = await readJson<ExtensionPayload>(request);
    let data;
    try {
        data = validatePayload(env, body, user);
    } catch (e) {
        return errorResponse(request, env, e instanceof Error ? e.message : '扩展信息不正确。');
    }
    await env.DB.prepare(
        'update extensions set name = ?, description = ?, url = ?, icon_url = ?, type = ?, status = ?, permissions_json = ?, author = ?, updated_at = ? where id = ?'
    ).bind(
        data.name,
        data.description,
        data.url,
        data.iconUrl,
        data.type,
        data.status,
        data.permissions,
        body.author || '',
        nowIso(),
        id
    ).run();
    return jsonResponse(request, env, {ok: true});
};

const deleteExtension = async (request: Request, env: Env, id: string) => {
    await requireAdmin(request, env);
    await env.DB.prepare('delete from extensions where id = ?').bind(id).run();
    return jsonResponse(request, env, {ok: true});
};

export const handleExtensions = async (request: Request, env: Env, path: string) => {
    if (path === '/api/extensions' && request.method === 'GET') return listExtensions(request, env);
    if (path === '/api/extensions/manifest' && request.method === 'GET') return manifest(request, env);
    if (path === '/api/admin/extensions' && request.method === 'POST') return createExtension(request, env);
    const match = path.match(/^\/api\/admin\/extensions\/([^/]+)$/);
    if (match) {
        const id = decodeURIComponent(match[1]);
        if (request.method === 'PUT') return updateExtension(request, env, id);
        if (request.method === 'DELETE') return deleteExtension(request, env, id);
    }
    return null;
};
