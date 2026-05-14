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
import {callDoubaoVision, DoubaoClientError} from './doubaoClient';
import {normalizeVisionResult, parseVisionJson, toLegacyVisionShape} from './normalize';
import {DoubaoConfig, VisionAnalyzeRequest, VisionTaskType} from './types';

const DAILY_LIMIT = 50;
const DEFAULT_DOUBAO_MAX_IMAGE_MB = 3;
const MAX_IMAGE_BYTES = DEFAULT_DOUBAO_MAX_IMAGE_MB * 1024 * 1024;
const MAX_REALTIME_FRAME_BYTES = 300 * 1024;
const REALTIME_MINUTE_LIMIT = 60;
const REALTIME_DAILY_LIMIT = 1000;

const aiTasks = [
    {
        id: 'campus_safety',
        name: '校园安全',
        description: '识别校园场景中的安全风险'
    },
    {
        id: 'garbage_sorting',
        name: '垃圾分类',
        description: '识别垃圾类别并给出分类建议'
    },
    {
        id: 'plant_doctor',
        name: '植物医生',
        description: '观察植物状态并给出照护建议'
    },
    {
        id: 'civilized_campus',
        name: '文明校园',
        description: '发现文明行为和需要改进的现象'
    },
    {
        id: 'sports_coach',
        name: '运动教练',
        description: '识别运动姿态风险并给出提醒'
    },
    {
        id: 'npc_story',
        name: '智能NPC',
        description: '为互动故事角色生成回答'
    },
    {
        id: 'general',
        name: '通用观察',
        description: '观察画面并返回适合积木读取的结果'
    }
];

type AiTaskId = VisionTaskType;

interface VisionAnalyzeBody extends VisionAnalyzeRequest {
    task?: string;
    image?: string;
    imageName?: string;
    imageType?: string;
    imageSize?: number;
    projectId?: string;
}

interface RealtimeAnalyzeFrameBody {
    task?: string;
    seq?: number;
    image?: string;
    width?: number;
    height?: number;
    capturedAt?: number;
    projectId?: string;
}

interface ChatBody {
    message?: string;
    role?: string;
}

interface ReportBody {
    task?: string;
    notes?: string;
    result?: Partial<VisionResult>;
}

interface VisionResult {
    ok: true;
    provider: string;
    task: string;
    analyzedAt?: number;
    scene: string;
    labels: string[];
    level: number;
    score: number;
    seq?: number;
    risk: string;
    suggestion: string;
    speech: string;
    report: string;
}

const isKnownTask = (task: string): task is AiTaskId =>
    aiTasks.some(item => item.id === task);

const taskAliases: Record<string, AiTaskId> = {
    campus_civilization: 'civilized_campus',
    civil_campus: 'civilized_campus',
    garbage_classify: 'garbage_sorting',
    npc_dialogue: 'npc_story',
    smart_npc: 'npc_story',
    waste_sorting: 'garbage_sorting',
    垃圾分类: 'garbage_sorting',
    校园安全: 'campus_safety',
    文明校园: 'civilized_campus',
    植物医生: 'plant_doctor',
    运动教练: 'sports_coach',
    智能NPC: 'npc_story'
};

const normalizeTask = (task: unknown): AiTaskId => {
    const value = String(task || 'general');
    if (taskAliases[value]) return taskAliases[value];
    return isKnownTask(value) ? value : 'general';
};

const normalizeAllowedTask = (task: unknown): AiTaskId | null => {
    const value = String(task || 'general');
    if (taskAliases[value]) return taskAliases[value];
    return isKnownTask(value) ? value : null;
};

const readPositiveInt = (value: unknown, fallback: number, min: number, max: number) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(number)));
};

const getDailyLimit = (env: Env) =>
    readPositiveInt(env.AI_DAILY_LIMIT, DAILY_LIMIT, 1, 10000);

const getRealtimeMinuteLimit = (env: Env) =>
    readPositiveInt(env.AI_REALTIME_MINUTE_LIMIT, REALTIME_MINUTE_LIMIT, 1, 300);

const getRealtimeDailyLimit = (env: Env) =>
    readPositiveInt(env.AI_REALTIME_DAILY_LIMIT, REALTIME_DAILY_LIMIT, 1, 20000);

const isRealtimeVisionAnalyze = (body: VisionAnalyzeBody) =>
    body.intervalSec !== undefined || body.clientTime !== undefined;

const limitUsage = async (request: Request, env: Env, userId: string) => {
    const day = new Date().toISOString().slice(0, 10);
    const row = await env.DB.prepare('select count from ai_usage_daily where user_id = ? and day = ?')
        .bind(userId, day)
        .first<{count: number}>();
    const count = row ? row.count : 0;
    if (count >= getDailyLimit(env)) {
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

const ensureRealtimeUsageTable = async (env: Env) => {
    await env.DB.prepare(
        'create table if not exists ai_realtime_usage (user_id text not null, window_key text not null, count integer not null default 0, updated_at text not null, primary key (user_id, window_key))'
    ).run();
};

const incrementRealtimeCounter = async (env: Env, userId: string, windowKey: string, limit: number) => {
    const row = await env.DB.prepare('select count from ai_realtime_usage where user_id = ? and window_key = ?')
        .bind(userId, windowKey)
        .first<{count: number}>();
    const count = row ? row.count : 0;
    if (count >= limit) return false;
    if (row) {
        await env.DB.prepare('update ai_realtime_usage set count = count + 1, updated_at = ? where user_id = ? and window_key = ?')
            .bind(nowIso(), userId, windowKey)
            .run();
    } else {
        await env.DB.prepare('insert into ai_realtime_usage (user_id, window_key, count, updated_at) values (?, ?, ?, ?)')
            .bind(userId, windowKey, 1, nowIso())
            .run();
    }
    return true;
};

const limitRealtimeUsage = async (request: Request, env: Env, userId: string) => {
    await ensureRealtimeUsageTable(env);
    const now = new Date();
    const minuteKey = `minute:${now.toISOString().slice(0, 16)}`;
    const dayKey = `day:${now.toISOString().slice(0, 10)}`;
    const minuteOk = await incrementRealtimeCounter(env, userId, minuteKey, getRealtimeMinuteLimit(env));
    if (!minuteOk) {
        return errorResponse(request, env, 'AI 实时观察太频繁了，请把分析间隔调大一点。', 429);
    }
    const dayOk = await incrementRealtimeCounter(env, userId, dayKey, getRealtimeDailyLimit(env));
    if (!dayOk) {
        return errorResponse(request, env, '今天的 AI 实时观察次数已经用完了，明天再来试试吧。', 429);
    }
    return null;
};

const limitRealtimeVisionUsage = async (request: Request, env: Env, userId: string) => {
    await ensureRealtimeUsageTable(env);
    const now = new Date();
    const minuteKey = `vision-minute:${now.toISOString().slice(0, 16)}`;
    const dayKey = `vision-day:${now.toISOString().slice(0, 10)}`;
    const minuteOk = await incrementRealtimeCounter(env, userId, minuteKey, getRealtimeMinuteLimit(env));
    if (!minuteOk) {
        return errorResponse(request, env, 'AI 慢速观察请求太频繁了，请把分析间隔调大一点。', 429);
    }
    const dayOk = await incrementRealtimeCounter(env, userId, dayKey, getRealtimeDailyLimit(env));
    if (!dayOk) {
        return errorResponse(request, env, '今天的 AI 慢速观察次数已经用完了，明天再来试试吧。', 429);
    }
    return null;
};

const safeText = (value: unknown) => String(value || '').slice(0, MAX_PROMPT_LENGTH + 1);

const providerName = (env: Env) => env.AI_PROVIDER || (env.DOUBAO_API_KEY ? 'doubao' : 'mock');

const doubaoModel = (env: Env) => env.DOUBAO_MODEL || 'doubao-seed-2.0-mini';

const getDoubaoConfig = (env: Env): DoubaoConfig => ({
    apiKey: env.DOUBAO_API_KEY,
    baseUrl: env.DOUBAO_BASE_URL,
    model: doubaoModel(env),
    apiFormat: env.DOUBAO_API_FORMAT === 'anthropic' ? 'anthropic' : 'openai',
    timeoutMs: Math.max(1000, Number(env.DOUBAO_TIMEOUT_MS || 15000))
});

const getDoubaoMaxImageBytes = (env: Env) => {
    const mb = Number(env.DOUBAO_MAX_IMAGE_MB || DEFAULT_DOUBAO_MAX_IMAGE_MB);
    return Math.max(1, Math.min(10, Number.isFinite(mb) ? mb : DEFAULT_DOUBAO_MAX_IMAGE_MB)) * 1024 * 1024;
};

const supportedImageTypes = new Set([
    'image/gif',
    'image/jpeg',
    'image/png',
    'image/webp'
]);

const base64ByteLength = (base64: string) => {
    const normalized = base64.replace(/\s/g, '');
    const padding = normalized.endsWith('==') ? 2 : (normalized.endsWith('=') ? 1 : 0);
    return Math.floor((normalized.length * 3) / 4) - padding;
};

const validateImagePayload = (
    request: Request,
    env: Env,
    body: VisionAnalyzeBody | RealtimeAnalyzeFrameBody,
    options: {
        maxBytes?: number;
        missingMessage?: string;
        tooLargeMessage?: string;
    } = {}
) => {
    const image = String(('imageBase64' in body && body.imageBase64) || body.image || '');
    if (!image) {
        return errorResponse(request, env, options.missingMessage || '请先选择一张图片。');
    }
    if (!image.startsWith('data:image/')) {
        return errorResponse(request, env, '图片格式不正确，请重新选择。');
    }
    const match = image.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) {
        return errorResponse(request, env, '请上传 png、jpg、webp 或 gif 图片。');
    }
    const imageType = 'imageType' in body ? body.imageType : '';
    if ((imageType && imageType !== match[1]) || !supportedImageTypes.has(match[1])) {
        return errorResponse(request, env, '请上传 png、jpg、webp 或 gif 图片。');
    }
    const declaredSize = 'imageSize' in body ? Number(body.imageSize || 0) : 0;
    const actualSize = base64ByteLength(match[2]);
    const maxBytes = options.maxBytes || MAX_IMAGE_BYTES;
    if (declaredSize > maxBytes || actualSize > maxBytes) {
        return errorResponse(request, env, options.tooLargeMessage || '图片太大，请选择 5MB 以内的图片。', 413);
    }
    return null;
};

const mockChat = (message: string, role?: string) => {
    const prefix = role ? `我是${role}。` : '';
    return `${prefix}这是一个适合小学生创作的 AI 灵感：${message || '试着给角色设置一个清楚的目标'}。你可以把它拆成“开始、挑战、解决、收获”四个部分。`;
};

const mockVision = (task: AiTaskId, env: Env): VisionResult => {
    const base = {
        ok: true as const,
        provider: providerName(env),
        task
    };
    switch (task) {
    case 'garbage_sorting':
        return {
            ...base,
            labels: ['塑料瓶'],
            level: 1,
            report: '本次识别结果：塑料瓶，可回收物，建议投入蓝色垃圾桶。',
            risk: '无明显风险',
            scene: '垃圾分类场景',
            score: 95,
            speech: '我识别到这是塑料瓶，应该放进可回收垃圾桶。',
            suggestion: '塑料瓶属于可回收物，请投入蓝色垃圾桶。'
        };
    case 'plant_doctor':
        return {
            ...base,
            labels: ['叶片发黄', '可能缺水'],
            level: 2,
            report: '植物叶片存在发黄迹象，建议补水并改善光照。',
            risk: '植物可能存在轻微缺水或光照不足。',
            scene: '植物叶片',
            score: 76,
            speech: '这株植物有点不舒服，可能需要喝水和晒太阳。',
            suggestion: '建议适量浇水，并放到有散射光的位置观察。'
        };
    case 'civilized_campus':
        return {
            ...base,
            labels: ['排队有序', '主动礼让', '校园公共区域'],
            level: 1,
            report: '本次观察发现同学排队有序、主动礼让，是值得鼓励的文明校园行为。',
            risk: '暂未发现明显不文明风险。',
            scene: '校园公共区域',
            score: 95,
            speech: '发现文明行为，值得表扬。',
            suggestion: '可以给文明行为加一颗星，并鼓励更多同学参与。'
        };
    case 'sports_coach':
        return {
            ...base,
            labels: ['跑步姿态', '热身不足', '操场'],
            level: 3,
            report: '本次运动观察发现存在热身不足和跑步姿态需要调整的情况。建议先做热身，再保持稳定节奏运动。',
            risk: '热身不足可能导致拉伤，跑步姿态不稳定会增加摔倒风险。',
            scene: '操场跑道',
            score: 68,
            speech: '运动前请先热身，保持安全距离。',
            suggestion: '先做肩膀、膝盖、脚踝热身，再开始跑步练习。'
        };
    case 'npc_story':
        return {
            ...base,
            labels: ['故事角色', '互动问题', '任务线索'],
            level: 1,
            report: '智能 NPC 可以根据玩家问题给出友好提示，引导玩家继续探索剧情。',
            risk: '暂未发现风险，注意让对话内容积极友善。',
            scene: '故事游戏场景',
            score: 88,
            speech: '你好，我可以给你一个新的任务线索。',
            suggestion: '让 NPC 提供三个选择，让玩家决定下一步行动。'
        };
    case 'general':
        return {
            ...base,
            labels: ['人物', '室内', '正常'],
            level: 1,
            report: 'AI 观察到画面中有人物，未发现明显危险行为。',
            risk: '',
            scene: '画面中有一名学生坐在桌前',
            score: 82,
            speech: '当前环境安全，继续保持。',
            suggestion: '当前未发现明显风险，请继续保持安全距离。'
        };
    case 'campus_safety':
    default:
        return {
            ...base,
            labels: ['地面积水', '学生奔跑'],
            level: 4,
            report: '本次巡检发现走廊存在地面积水和奔跑行为，风险等级为4级，建议及时处理。',
            risk: '地面积水可能导致滑倒，学生奔跑会增加碰撞风险。',
            scene: '走廊',
            score: 82,
            speech: '发现中高风险，请注意地面积水和奔跑行为。',
            suggestion: '请提醒同学慢行，并尽快清理积水区域。'
        };
    }
};

const mockRealtimeVision = (task: AiTaskId, env: Env): VisionResult => {
    const base = {
        ok: true as const,
        provider: providerName(env),
        task
    };
    switch (task) {
    case 'garbage_sorting':
        return {
            ...base,
            labels: ['塑料瓶', '可回收物'],
            level: 1,
            report: '实时识别结果：塑料瓶，可回收物，建议投入蓝色垃圾桶。',
            risk: '无明显风险。',
            scene: '垃圾分类场景',
            score: 95,
            speech: '我识别到这是塑料瓶，应该放进可回收垃圾桶。',
            suggestion: '塑料瓶属于可回收物，请投入蓝色垃圾桶。'
        };
    case 'plant_doctor':
        return {
            ...base,
            labels: ['叶片发黄', '可能缺水'],
            level: 2,
            report: '实时检测发现植物叶片略微发黄，建议补水并改善光照。',
            risk: '植物可能存在轻微缺水或光照不足。',
            scene: '植物叶片',
            score: 76,
            speech: '这株植物有点不舒服，可能需要喝水和晒太阳。',
            suggestion: '建议适量浇水，并放到有散射光的位置观察。'
        };
    case 'campus_safety':
        return {
            ...base,
            labels: ['学生奔跑', '拥挤'],
            level: 4,
            report: '实时检测发现走廊中可能存在奔跑或拥挤，建议及时提醒。',
            risk: '画面中可能存在奔跑或拥挤行为。',
            scene: '走廊',
            score: 82,
            speech: '发现中高风险，请注意走廊奔跑行为。',
            suggestion: '请提醒同学慢行，保持安全距离。'
        };
    case 'civilized_campus':
    case 'sports_coach':
    case 'npc_story':
    case 'general':
    default:
        return mockVision(task, env);
    }
};

const logRealtimeFrame = (
    userId: string,
    task: string,
    seq: number,
    status: string,
    durationMs: number
) => {
    console.log(JSON.stringify({
        createdAt: nowIso(),
        durationMs,
        seq,
        status,
        task,
        type: 'ai_realtime_frame',
        userId
    }));
};

const visionErrorResponse = (
    request: Request,
    env: Env,
    code: string,
    message: string,
    status = 500
) => jsonResponse(request, env, {
    ok: false,
    error: {
        code,
        message
    }
}, status);

const mockAnalyzeResult = (task: AiTaskId, env: Env, startedAt: number) => {
    const legacy = mockVision(task, env);
    return normalizeVisionResult({
        scene: legacy.scene,
        labels: legacy.labels,
        dangerLevel: legacy.level,
        score: legacy.score,
        riskReasons: legacy.risk ? [legacy.risk] : [],
        suggestion: legacy.suggestion,
        broadcastText: legacy.speech,
        report: {
            summary: legacy.report,
            evidence: legacy.labels,
            nextAction: legacy.suggestion
        }
    }, {
        provider: 'mock',
        model: 'mock',
        taskType: task,
        rawText: '',
        startedAt
    });
};

const handleVisionAnalyze = async (request: Request, env: Env) => {
    const startedAt = Date.now();
    const user = await requireUser(request, env);
    const body = await readJson<VisionAnalyzeBody>(request);
    const task = normalizeTask(body.taskType || body.task);
    const imageError = validateImagePayload(request, env, body, {
        maxBytes: getDoubaoMaxImageBytes(env),
        missingMessage: '摄像头画面为空，请重新打开摄像头。',
        tooLargeMessage: `图片太大，请选择 ${env.DOUBAO_MAX_IMAGE_MB || DEFAULT_DOUBAO_MAX_IMAGE_MB}MB 以内的图片。`
    });
    if (imageError) return imageError;
    const limited = isRealtimeVisionAnalyze(body) ?
        await limitRealtimeVisionUsage(request, env, user.id) :
        await limitUsage(request, env, user.id);
    if (limited) return limited;

    if (providerName(env) === 'mock') {
        return jsonResponse(request, env, toLegacyVisionShape(mockAnalyzeResult(task, env, startedAt)));
    }

    try {
        const rawText = await callDoubaoVision(getDoubaoConfig(env), task, body);
        const parsed = parseVisionJson(rawText);
        const result = normalizeVisionResult(parsed, {
            provider: 'doubao',
            model: doubaoModel(env),
            taskType: task,
            rawText,
            startedAt
        });
        console.log(JSON.stringify({
            createdAt: nowIso(),
            elapsedMs: result.elapsedMs,
            provider: 'doubao',
            status: 'ok',
            taskType: task,
            type: 'doubao_vision_analyze',
            userId: user.id
        }));
        return jsonResponse(request, env, toLegacyVisionShape(result));
    } catch (e) {
        const status = e instanceof DoubaoClientError ? e.status : 500;
        const code = e instanceof DoubaoClientError ? e.code : 'MODEL_ERROR';
        console.log(JSON.stringify({
            createdAt: nowIso(),
            elapsedMs: Date.now() - startedAt,
            provider: 'doubao',
            status: code,
            taskType: task,
            type: 'doubao_vision_analyze',
            userId: user.id
        }));
        return visionErrorResponse(request, env, code, 'AI 分析失败，请稍后再试', status);
    }
};

const handleRealtimeAnalyzeFrame = async (request: Request, env: Env) => {
    const startedAt = Date.now();
    const user = await requireUser(request, env);
    const body = await readJson<RealtimeAnalyzeFrameBody>(request);
    const task = normalizeAllowedTask(body.task);
    const seq = Number.isFinite(Number(body.seq)) ? Number(body.seq) : 0;
    if (!task) {
        logRealtimeFrame(user.id, String(body.task || ''), seq, 'invalid_task', Date.now() - startedAt);
        return errorResponse(request, env, '这个 AI 任务类型暂时不支持。');
    }
    const imageError = validateImagePayload(request, env, body, {
        maxBytes: MAX_REALTIME_FRAME_BYTES,
        missingMessage: '摄像头画面为空，请重新打开摄像头。',
        tooLargeMessage: '摄像头画面太大，请把分析间隔调大后再试。'
    });
    if (imageError) {
        logRealtimeFrame(user.id, task, seq, 'invalid_image', Date.now() - startedAt);
        return imageError;
    }
    const limited = await limitRealtimeUsage(request, env, user.id);
    if (limited) {
        logRealtimeFrame(user.id, task, seq, 'rate_limited', Date.now() - startedAt);
        return limited;
    }
    const result = {
        ...mockRealtimeVision(task, env),
        analyzedAt: Date.now(),
        seq
    };
    logRealtimeFrame(user.id, task, seq, 'ok', Date.now() - startedAt);
    return jsonResponse(request, env, result);
};

const handleChat = async (request: Request, env: Env) => {
    const user = await requireUser(request, env);
    const limited = await limitUsage(request, env, user.id);
    if (limited) return limited;
    const body = await readJson<ChatBody>(request);
    const message = safeText(body.message);
    try {
        assertSafePrompt(message);
    } catch (e) {
        return errorResponse(request, env, e instanceof Error ? e.message : '内容不适合。');
    }
    return jsonResponse(request, env, {
        provider: providerName(env),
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
        provider: providerName(env)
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
        provider: providerName(env)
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
        provider: providerName(env)
    });
};

const handleReportGenerate = async (request: Request, env: Env) => {
    const user = await requireUser(request, env);
    const limited = await limitUsage(request, env, user.id);
    if (limited) return limited;
    const body = await readJson<ReportBody>(request);
    const task = normalizeTask(body.task);
    const result = body.result || mockVision(task, env);
    const notes = safeText(body.notes || '');
    try {
        assertSafePrompt(notes);
    } catch (e) {
        return errorResponse(request, env, e instanceof Error ? e.message : '内容不适合。');
    }
    return jsonResponse(request, env, {
        provider: providerName(env),
        report: `${result.report || mockVision(task, env).report}${notes ? ` 补充说明：${notes}` : ''}`
    });
};

export const handleAi = async (request: Request, env: Env, path: string) => {
    if (path === '/api/ai/providers' && request.method === 'GET') {
        return jsonResponse(request, env, {
            active: providerName(env),
            providers: ['doubao', 'mock']
        });
    }
    if (path === '/api/ai/tasks' && request.method === 'GET') {
        return jsonResponse(request, env, {
            tasks: aiTasks
        });
    }
    if (path === '/api/ai/vision/analyze' && request.method === 'POST') {
        return handleVisionAnalyze(request, env);
    }
    if (path === '/api/ai/realtime/analyze-frame' && request.method === 'POST') {
        return handleRealtimeAnalyzeFrame(request, env);
    }
    if (path === '/api/ai/text/chat' && request.method === 'POST') {
        return handleChat(request, env);
    }
    if (path === '/api/ai/report/generate' && request.method === 'POST') {
        return handleReportGenerate(request, env);
    }
    if (path === '/api/ai/chat' && request.method === 'POST') return handleChat(request, env);
    if (path === '/api/ai/classify' && request.method === 'POST') return handleClassify(request, env);
    if (path === '/api/ai/story-idea' && request.method === 'POST') return handleStoryIdea(request, env);
    if (path === '/api/ai/dialogue' && request.method === 'POST') return handleDialogue(request, env);
    return null;
};
