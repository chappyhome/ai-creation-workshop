import {
    Env,
    MAX_PROMPT_LENGTH,
    assertSafePrompt,
    errorResponse,
    jsonResponse,
    nowIso,
    readJson,
    requireUser
} from './security';

const DAILY_LIMIT = 50;

const limitUsage = async (request: Request, env: Env, userId: string) => {
    const day = new Date().toISOString().slice(0, 10);
    const row = await env.DB.prepare('select count from ai_usage_daily where user_id = ? and day = ?')
        .bind(userId, day)
        .first<{count: number}>();
    const count = row ? row.count : 0;
    if (count >= DAILY_LIMIT) {
        return errorResponse(request, env, '今天的 AI 使用次数已经用完了，明天再来试试吧。', 429);
    }
    if (row) {
        await env.DB.prepare('update ai_usage_daily set count = count + 1, updated_at = ? where user_id = ? and day = ?')
            .bind(nowIso(), userId, day)
            .run();
    } else {
        await env.DB.prepare('insert into ai_usage_daily (user_id, day, count, updated_at) values (?, ?, ?, ?)')
            .bind(userId, day, 1, nowIso())
            .run();
    }
    return null;
};

const safeText = (value: unknown) => String(value || '').slice(0, MAX_PROMPT_LENGTH + 1);

const mockChat = (message: string, role?: string) => {
    const prefix = role ? `我是${role}。` : '';
    return `${prefix}这是一个适合小学生创作的 AI 灵感：${message || '试着给角色设置一个清楚的目标'}。你可以把它拆成“开始、挑战、解决、收获”四个部分。`;
};

const handleChat = async (request: Request, env: Env) => {
    const user = await requireUser(request, env);
    const limited = await limitUsage(request, env, user.id);
    if (limited) return limited;
    const body = await readJson<{message?: string; role?: string}>(request);
    const message = safeText(body.message);
    try {
        assertSafePrompt(message);
    } catch (e) {
        return errorResponse(request, env, e instanceof Error ? e.message : '内容不适合。');
    }
    return jsonResponse(request, env, {
        provider: env.AI_PROVIDER || 'mock',
        reply: mockChat(message, safeText(body.role))
    });
};

const handleClassify = async (request: Request, env: Env) => {
    const user = await requireUser(request, env);
    const limited = await limitUsage(request, env, user.id);
    if (limited) return limited;
    const body = await readJson<{text?: string; categories?: string[]}>(request);
    const text = safeText(body.text);
    try {
        assertSafePrompt(text);
    } catch (e) {
        return errorResponse(request, env, e instanceof Error ? e.message : '内容不适合。');
    }
    const categories = Array.isArray(body.categories) ? body.categories.filter(Boolean) : [];
    const category = categories.find(item => text.includes(item)) || categories[0] || '其他';
    return jsonResponse(request, env, {
        category,
        provider: env.AI_PROVIDER || 'mock'
    });
};

const handleStoryIdea = async (request: Request, env: Env) => {
    const user = await requireUser(request, env);
    const limited = await limitUsage(request, env, user.id);
    if (limited) return limited;
    const body = await readJson<{idea?: string}>(request);
    const idea = safeText(body.idea);
    try {
        assertSafePrompt(idea);
    } catch (e) {
        return errorResponse(request, env, e instanceof Error ? e.message : '内容不适合。');
    }
    return jsonResponse(request, env, {
        idea: `故事点子：主角发现“${idea || '一个小小发明'}”带来的问题，先尝试失败，再和朋友合作改进，最后用创意帮助大家。`,
        provider: env.AI_PROVIDER || 'mock'
    });
};

const handleDialogue = async (request: Request, env: Env) => {
    const user = await requireUser(request, env);
    const limited = await limitUsage(request, env, user.id);
    if (limited) return limited;
    const body = await readJson<{character?: string}>(request);
    const character = safeText(body.character || '角色');
    try {
        assertSafePrompt(character);
    } catch (e) {
        return errorResponse(request, env, e instanceof Error ? e.message : '内容不适合。');
    }
    return jsonResponse(request, env, {
        dialogue: `${character}：我有一个新想法！我们先观察问题，再一步一步做实验。`,
        provider: env.AI_PROVIDER || 'mock'
    });
};

export const handleAi = async (request: Request, env: Env, path: string) => {
    if (path === '/api/ai/providers' && request.method === 'GET') {
        return jsonResponse(request, env, {
            active: env.AI_PROVIDER || 'mock',
            providers: ['mock']
        });
    }
    if (path === '/api/ai/chat' && request.method === 'POST') return handleChat(request, env);
    if (path === '/api/ai/classify' && request.method === 'POST') return handleClassify(request, env);
    if (path === '/api/ai/story-idea' && request.method === 'POST') return handleStoryIdea(request, env);
    if (path === '/api/ai/dialogue' && request.method === 'POST') return handleDialogue(request, env);
    return null;
};
