export interface Env {
    DB: D1Database;
    PROJECT_BUCKET: R2Bucket;
    CONFIG_KV?: KVNamespace;
    AI?: unknown;
    AUTH_SECRET: string;
    AI_PROVIDER?: string;
    DOUBAO_API_KEY?: string;
    DOUBAO_BASE_URL?: string;
    DOUBAO_MODEL?: string;
    DOUBAO_API_FORMAT?: string;
    DOUBAO_TIMEOUT_MS?: string;
    DOUBAO_MAX_IMAGE_MB?: string;
    DOUBAO_ALLOWED_ORIGINS?: string;
    AI_DAILY_LIMIT?: string;
    AI_REALTIME_MINUTE_LIMIT?: string;
    AI_REALTIME_DAILY_LIMIT?: string;
    SITE_ORIGIN?: string;
    EXTENSION_ALLOWED_ORIGINS?: string;
    COOKIE_SECURE?: string;
}

export interface SessionUser {
    id: string;
    username: string;
    role: 'student' | 'teacher' | 'admin';
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const MAX_PROJECT_BYTES = 50 * 1024 * 1024;
export const MAX_PROMPT_LENGTH = 2000;

export const nowIso = () => new Date().toISOString();

export const jsonResponse = (request: Request, env: Env, data: unknown, status = 200, initHeaders: HeadersInit = {}) =>
    new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...corsHeaders(request, env),
            ...initHeaders
        }
    });

export const errorResponse = (request: Request, env: Env, error: string, status = 400) =>
    jsonResponse(request, env, {error}, status);

export const corsHeaders = (request: Request, env: Env): Record<string, string> => {
    const origin = request.headers.get('Origin') || '';
    const configured = `${env.SITE_ORIGIN || ''},${env.DOUBAO_ALLOWED_ORIGINS || ''}`
        .split(',')
        .map(item => item.trim())
        .filter(item => item && item !== '*');
    const localOrigins = [
        'http://localhost:8601',
        'http://127.0.0.1:8601',
        'http://localhost:8787',
        'http://127.0.0.1:8787'
    ];
    const allowed = configured.length ? configured.concat(localOrigins) : localOrigins;
    const allowOrigin = allowed.includes(origin) ? origin : (configured[0] || origin || '*');
    return {
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
        'Access-Control-Allow-Origin': allowOrigin,
        'Vary': 'Origin'
    };
};

export const optionsResponse = (request: Request, env: Env) =>
    new Response(null, {
        status: 204,
        headers: corsHeaders(request, env)
    });

export const readJson = async <T>(request: Request): Promise<T> => {
    try {
        return await request.json() as T;
    } catch (e) {
        throw new Error('请求格式不正确。');
    }
};

const base64UrlEncode = (input: ArrayBuffer | Uint8Array | string): string => {
    let bytes: Uint8Array;
    if (typeof input === 'string') {
        bytes = encoder.encode(input);
    } else {
        bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    }
    let binary = '';
    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

const base64UrlDecode = (input: string): Uint8Array => {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
};

export const sha256Hex = async (input: ArrayBuffer | Uint8Array | string): Promise<string> => {
    const bytes = typeof input === 'string' ? encoder.encode(input) : input;
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash))
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');
};

export const randomId = () => crypto.randomUUID();

export const makeSalt = () => {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return base64UrlEncode(bytes);
};

export const hashPassword = (password: string, salt: string) =>
    sha256Hex(`${salt}:${password}`);

const sign = async (payload: string, secret: string) => {
    const key = await crypto.subtle.importKey(
        'raw',
        encoder.encode(secret),
        {name: 'HMAC', hash: 'SHA-256'},
        false,
        ['sign']
    );
    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
    return base64UrlEncode(signature);
};

const timingSafeEqual = (a: string, b: string) => {
    if (a.length !== b.length) return false;
    let result = 0;
    for (let i = 0; i < a.length; i++) {
        result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return result === 0;
};

const shouldUseSecureCookie = (request: Request, env: Env) => {
    if (env.COOKIE_SECURE === 'false') return false;
    if (env.COOKIE_SECURE === 'true') return true;
    return new URL(request.url).protocol === 'https:';
};

export const createSessionCookie = async (request: Request, env: Env, user: SessionUser) => {
    const payload = base64UrlEncode(JSON.stringify({
        exp: Math.floor(Date.now() / 1000) + (7 * 24 * 60 * 60),
        role: user.role,
        uid: user.id,
        username: user.username
    }));
    const signature = await sign(payload, env.AUTH_SECRET);
    const secure = shouldUseSecureCookie(request, env) ? '; Secure' : '';
    return `session=${payload}.${signature}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure}`;
};

export const clearSessionCookie = (request: Request, env: Env) => {
    const secure = shouldUseSecureCookie(request, env) ? '; Secure' : '';
    return `session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
};

const cookieValue = (request: Request, name: string) => {
    const cookie = request.headers.get('Cookie') || '';
    const part = cookie.split(';').map(item => item.trim()).find(item => item.startsWith(`${name}=`));
    return part ? part.slice(name.length + 1) : '';
};

export const getSessionUser = async (request: Request, env: Env): Promise<SessionUser | null> => {
    const raw = cookieValue(request, 'session');
    if (!raw) return null;
    const [payload, signature] = raw.split('.');
    if (!payload || !signature) return null;
    const expected = await sign(payload, env.AUTH_SECRET);
    if (!timingSafeEqual(signature, expected)) return null;
    const data = JSON.parse(decoder.decode(base64UrlDecode(payload)));
    if (!data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    const row = await env.DB.prepare('select id, username, role from users where id = ?')
        .bind(data.uid)
        .first<SessionUser>();
    return row || null;
};

export const requireUser = async (request: Request, env: Env) => {
    const user = await getSessionUser(request, env);
    if (!user) {
        throw new Response(JSON.stringify({error: '请先登录。'}), {
            status: 401,
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                ...corsHeaders(request, env)
            }
        });
    }
    return user;
};

export const validateUsername = (username: string) => {
    const chars = Array.from(username);
    return chars.length >= 3 &&
        chars.length <= 20 &&
        /^[\u3400-\u9fffA-Za-z0-9_-]+$/u.test(username);
};

export const validatePassword = (password: string) => password.length >= 6;

export const assertSafePrompt = (text: string) => {
    if (text.length > MAX_PROMPT_LENGTH) {
        throw new Error('内容太长了，请缩短到 2000 字以内。');
    }
    const blocked = ['自杀', '杀人', '血腥', '色情', '毒品'];
    if (blocked.some(word => text.includes(word))) {
        throw new Error('这个内容不适合小学生创作，请换一个安全、积极的主题。');
    }
};

export const canEditProject = (project: {owner_id: string}, user: SessionUser) =>
    project.owner_id === user.id || user.role === 'admin';

export const canReadProject = (project: {owner_id: string; visibility: string}, user: SessionUser | null) =>
    project.visibility === 'public' ||
    project.visibility === 'unlisted' ||
    (user && (project.owner_id === user.id || user.role === 'admin'));
