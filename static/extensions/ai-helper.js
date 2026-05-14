/* eslint-disable */
(function (Scratch) {
    'use strict';

    let workingApiBase = null;
    let lastImage = null;
    let lastVisionResult = {
        analyzedAt: 0,
        broadcastText: '',
        createdAt: 0,
        dangerLevel: 0,
        error: '',
        labels: [],
        level: 0,
        ok: false,
        report: '',
        risk: '',
        riskReasons: [],
        scene: '',
        score: 0,
        seq: 0,
        speech: '',
        suggestion: '',
        task: ''
    };

    const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
    const MAX_FRAME_WIDTH = 512;
    const FRAME_JPEG_QUALITY = 0.6;
    const MIN_INTERVAL_SECONDS = 8;
    const MAX_INTERVAL_SECONDS = 60;
    const DEFAULT_INTERVAL_SECONDS = 12;
    const MAX_CONSECUTIVE_FAILURES = 3;
    const STALE_RESULT_MS = 30 * 1000;
    const SUPPORTED_IMAGE_TYPES = [
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif'
    ];

    const TASKS = [
        {text: '校园安全', value: 'campus_safety'},
        {text: '垃圾分类', value: 'garbage_sorting'},
        {text: '植物医生', value: 'plant_doctor'},
        {text: '文明校园', value: 'civilized_campus'},
        {text: '运动教练', value: 'sports_coach'},
        {text: '智能NPC', value: 'npc_story'}
    ];

    const TASK_ALIASES = {
        campus_civilization: 'civilized_campus',
        civil_campus: 'civilized_campus',
        garbage_classify: 'garbage_sorting',
        npc_dialogue: 'npc_story',
        '垃圾分类': 'garbage_sorting',
        '校园安全': 'campus_safety',
        '文明校园': 'civilized_campus',
        '植物医生': 'plant_doctor',
        '运动教练': 'sports_coach',
        '智能NPC': 'npc_story',
        smart_npc: 'npc_story',
        waste_sorting: 'garbage_sorting'
    };

    const state = {
        canvas: null,
        consecutiveFailures: 0,
        inFlight: false,
        intervalMs: DEFAULT_INTERVAL_SECONDS * 1000,
        lastError: '',
        lastFrame: null,
        lastResult: null,
        lastUpdatedAt: 0,
        preview: null,
        previewStatus: null,
        rateLimitedUntil: 0,
        resultVersion: 0,
        seenResultVersion: 0,
        running: false,
        runToken: 0,
        seq: 0,
        stream: null,
        task: 'campus_safety',
        timer: null,
        video: null
    };

    const normalizeBase = base => String(base || '').replace(/\/$/, '');

    const getConfiguredApiBase = () => {
        try {
            return normalizeBase(window.AI_CREATION_API_BASE || window.localStorage.getItem('aiw:apiBase') || '');
        } catch (e) {
            return '';
        }
    };

    const getLocalDevApiBases = () => {
        if (!['localhost', '127.0.0.1'].includes(window.location.hostname)) {
            return [];
        }
        const sameHostBase = `http://${window.location.hostname}`;
        return [
            `${sameHostBase}:8787`,
            `${sameHostBase}:8788`,
            'http://127.0.0.1:8787',
            'http://127.0.0.1:8788',
            'http://localhost:8787',
            'http://localhost:8788'
        ];
    };

    const getApiBaseCandidates = () => {
        const configured = getConfiguredApiBase();
        if (configured) {
            return [configured];
        }
        return Array.from(new Set([
            workingApiBase,
            ...getLocalDevApiBases(),
            ''
        ].filter(base => typeof base === 'string').map(normalizeBase)));
    };

    const apiCall = async (path, body, method) => {
        const candidates = getApiBaseCandidates();
        let lastError = null;
        for (const base of candidates) {
            try {
                const response = await fetch(`${base}${path}`, {
                    method: method || 'POST',
                    credentials: 'include',
                    headers: body ? {
                        'Content-Type': 'application/json'
                    } : void 0,
                    body: body ? JSON.stringify(body) : void 0
                });
                let data = null;
                try {
                    data = await response.json();
                } catch (e) {
                    data = null;
                }
                if (!response.ok) {
                    const message = data && data.error ?
                        (typeof data.error === 'string' ? data.error : data.error.message) :
                        'AI 小助手暂时没有回答，请稍后再试。';
                    const error = new Error(message || 'AI 小助手暂时没有回答，请稍后再试。');
                    error.status = response.status;
                    throw error;
                }
                workingApiBase = base;
                return data;
            } catch (e) {
                lastError = e;
                if (getConfiguredApiBase()) {
                    break;
                }
                if (e && e.status && !(base === '' && e.status === 404)) {
                    break;
                }
            }
        }
        throw lastError || new Error('AI 小助手暂时没有回答，请稍后再试。');
    };

    const splitCategories = text => String(text || '')
        .split(/[,\n，、]/)
        .map(item => item.trim())
        .filter(Boolean);

    const normalizeTask = task => {
        const value = String(task || 'campus_safety');
        return TASK_ALIASES[value] || value;
    };

    const stringifyLabels = labels => Array.isArray(labels) ? labels.join('，') : String(labels || '');
    const defaultResultText = value => value || '还没有识别结果';

    const formatTimestamp = value => {
        const time = Number(value || state.lastUpdatedAt || 0);
        if (!time) return '还没有识别结果';
        try {
            return new Date(time).toLocaleTimeString('zh-CN', {
                hour12: false,
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            });
        } catch (e) {
            return '还没有识别结果';
        }
    };

    const clearResultWithError = error => {
        const now = Date.now();
        lastVisionResult = {
            analyzedAt: now,
            broadcastText: error,
            createdAt: now,
            dangerLevel: 0,
            error,
            labels: [],
            level: 0,
            ok: false,
            report: error,
            risk: error,
            riskReasons: [error],
            scene: '',
            score: 0,
            seq: state.seq || 0,
            speech: error,
            suggestion: error,
            task: state.task || ''
        };
        state.lastError = error;
        state.lastResult = lastVisionResult;
        state.lastUpdatedAt = lastVisionResult.analyzedAt;
    };

    const setErrorWithoutClearingResult = error => {
        state.lastError = error;
        if (lastVisionResult && lastVisionResult.ok) {
            lastVisionResult.error = error;
            return;
        }
        clearResultWithError(error);
    };

    const normalizeVisionResult = data => {
        const result = (data && data.result) || data || {};
        const analyzedAt = Number(result.createdAt || result.analyzedAt || Date.now());
        const riskReasons = Array.isArray(result.riskReasons) ?
            result.riskReasons.map(item => String(item)) :
            (result.risk ? [String(result.risk)] : []);
        const report = typeof result.report === 'string' ?
            result.report :
            (result.report ? JSON.stringify(result.report) : '');
        lastVisionResult = {
            analyzedAt,
            broadcastText: String(result.broadcastText || result.speech || ''),
            createdAt: analyzedAt,
            dangerLevel: Number(result.dangerLevel || result.level || 0),
            error: '',
            labels: Array.isArray(result.labels) ? result.labels.map(item => String(item)) : [],
            level: Number(result.level || result.dangerLevel || 0),
            ok: Boolean(result.ok),
            report,
            risk: riskReasons.join('，'),
            riskReasons,
            scene: String(result.scene || ''),
            score: Number(result.score || 0),
            seq: Number(result.seq || state.seq || 0),
            speech: String(result.speech || result.broadcastText || ''),
            suggestion: String(result.suggestion || ''),
            task: String(result.taskType || result.task || state.task || '')
        };
        state.lastError = '';
        state.lastResult = lastVisionResult;
        state.lastUpdatedAt = analyzedAt;
        state.resultVersion += 1;
        return lastVisionResult;
    };

    const ensureCameraPreview = () => {
        if (state.preview && state.video && state.canvas) {
            return;
        }

        const styleId = 'ai-helper-camera-style';
        if (!document.getElementById(styleId)) {
            const style = document.createElement('style');
            style.id = styleId;
            style.textContent = `
.ai-helper-camera-preview {
    background: rgba(255, 255, 255, 0.96);
    border: 1px solid rgba(55, 65, 81, 0.18);
    border-radius: 10px;
    bottom: 18px;
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
    color: #1f2937;
    font: 12px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    overflow: hidden;
    position: fixed;
    right: 18px;
    width: 220px;
    z-index: 2147483646;
}
.ai-helper-camera-preview__status {
    background: #f8fafc;
    border-bottom: 1px solid rgba(55, 65, 81, 0.12);
    color: #475569;
    font-weight: 700;
    padding: 8px 10px;
}
.ai-helper-camera-preview__status.is-running {
    background: #fff1f2;
    color: #e11d48;
}
.ai-helper-camera-preview video {
    background: #111827;
    display: block;
    height: 132px;
    object-fit: cover;
    width: 100%;
}
`;
            document.head.appendChild(style);
        }

        const preview = document.createElement('div');
        preview.className = 'ai-helper-camera-preview';
        preview.style.display = 'none';

        const status = document.createElement('div');
        status.className = 'ai-helper-camera-preview__status';
        status.textContent = 'AI 摄像头已关闭';

        const video = document.createElement('video');
        video.autoplay = true;
        video.muted = true;
        video.playsInline = true;

        const canvas = document.createElement('canvas');
        canvas.style.display = 'none';

        preview.appendChild(status);
        preview.appendChild(video);
        document.body.appendChild(preview);
        document.body.appendChild(canvas);

        state.preview = preview;
        state.previewStatus = status;
        state.video = video;
        state.canvas = canvas;
    };

    const updatePreviewStatus = message => {
        if (!state.previewStatus) return;
        state.previewStatus.textContent = message || (state.running ? 'AI 正在慢速观察摄像头画面' : 'AI 摄像头已打开');
        state.previewStatus.classList.toggle('is-running', Boolean(state.running));
    };

    const showPreview = () => {
        if (state.preview) {
            state.preview.style.display = 'block';
        }
        updatePreviewStatus();
    };

    const hidePreview = () => {
        if (state.preview) {
            state.preview.style.display = 'none';
        }
    };

    const openCameraInternal = async () => {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            clearResultWithError('当前浏览器不支持摄像头');
            return {ok: false, message: '当前浏览器不支持摄像头'};
        }

        if (typeof window !== 'undefined' && !window.isSecureContext &&
                !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
            clearResultWithError('摄像头需要 HTTPS 或 localhost 才能使用');
            return {ok: false, message: '摄像头需要 HTTPS 或 localhost 才能使用'};
        }

        ensureCameraPreview();

        if (state.stream && state.video && state.video.srcObject === state.stream) {
            showPreview();
            return {ok: true, message: 'AI 摄像头已打开'};
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: true
            });
            state.stream = stream;
            state.video.srcObject = stream;
            showPreview();
            await new Promise(resolve => {
                const done = () => resolve();
                state.video.onloadedmetadata = done;
                setTimeout(done, 800);
            });
            try {
                await state.video.play();
            } catch (e) {
                // Some browsers autoplay muted video after metadata without needing play().
            }
            updatePreviewStatus('AI 摄像头已打开');
            return {ok: true, message: 'AI 摄像头已打开'};
        } catch (e) {
            clearResultWithError('没有获得摄像头权限');
            return {ok: false, message: '没有获得摄像头权限'};
        }
    };

    const stopRealtimeInternal = () => {
        state.running = false;
        state.runToken += 1;
        if (state.timer) {
            clearInterval(state.timer);
            state.timer = null;
        }
        state.inFlight = false;
        updatePreviewStatus('AI 慢速观察已停止');
    };

    const closeCameraInternal = () => {
        stopRealtimeInternal();
        if (state.stream) {
            state.stream.getTracks().forEach(track => track.stop());
            state.stream = null;
        }
        if (state.video) {
            state.video.pause();
            state.video.srcObject = null;
        }
        hidePreview();
    };

    const clampIntervalSeconds = value => {
        const number = Number(value);
        const seconds = Number.isFinite(number) && number > 0 ? number : DEFAULT_INTERVAL_SECONDS;
        return Math.min(MAX_INTERVAL_SECONDS, Math.max(MIN_INTERVAL_SECONDS, seconds));
    };

    const captureFrame = () => {
        const video = state.video;
        const canvas = state.canvas;
        if (!video || !canvas || !state.stream) {
            throw new Error('请先打开 AI 摄像头');
        }
        const sourceWidth = video.videoWidth || 0;
        const sourceHeight = video.videoHeight || 0;
        if (!sourceWidth || !sourceHeight) {
            throw new Error('摄像头画面还没有准备好');
        }
        const scale = Math.min(1, MAX_FRAME_WIDTH / sourceWidth);
        const width = Math.max(1, Math.round(sourceWidth * scale));
        const height = Math.max(1, Math.round(sourceHeight * scale));
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        context.drawImage(video, 0, 0, width, height);
        state.seq += 1;
        const frame = {
            capturedAt: Date.now(),
            dataUrl: canvas.toDataURL('image/jpeg', FRAME_JPEG_QUALITY),
            height,
            seq: state.seq,
            width
        };
        state.lastFrame = frame;
        return frame;
    };

    const getCurrentProjectId = () => {
        try {
            const hash = String(window.location.hash || '');
            const match = hash.match(/[?&]projectId=([^&]+)/);
            return match ? decodeURIComponent(match[1]) : '';
        } catch (e) {
            return '';
        }
    };

    const analyzeLoop = async () => {
        if (!state.running || state.inFlight) {
            return;
        }
        if (state.rateLimitedUntil && Date.now() < state.rateLimitedUntil) {
            const seconds = Math.ceil((state.rateLimitedUntil - Date.now()) / 1000);
            updatePreviewStatus(`AI 慢速观察冷却中，${seconds} 秒后继续`);
            return;
        }
        const runToken = state.runToken;
        state.inFlight = true;
        updatePreviewStatus('AI 正在分析当前画面...');
        try {
            const frame = captureFrame();
            const data = await apiCall('/api/ai/vision/analyze', {
                clientTime: frame.capturedAt,
                imageBase64: frame.dataUrl,
                intervalSec: state.intervalMs / 1000,
                projectId: getCurrentProjectId(),
                taskType: state.task,
                templateId: ''
            });
            if (!state.running || runToken !== state.runToken) {
                return;
            }
            normalizeVisionResult(data);
            state.consecutiveFailures = 0;
            state.rateLimitedUntil = 0;
            updatePreviewStatus(`AI 已更新结果，约 ${Math.round(state.intervalMs / 1000)} 秒后继续观察`);
        } catch (e) {
            if (!state.running || runToken !== state.runToken) {
                return;
            }
            state.consecutiveFailures += 1;
            state.lastError = e && e.message ? e.message : 'AI 识别失败，请稍后再试';
            if (e && e.status === 429) {
                state.rateLimitedUntil = Date.now() + Math.max(state.intervalMs * 2, 30000);
                state.consecutiveFailures = 0;
                setErrorWithoutClearingResult(state.lastError);
                updatePreviewStatus('AI 请求太频繁，已自动放慢观察');
            } else if (state.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
                stopRealtimeInternal();
                setErrorWithoutClearingResult('AI 慢速观察暂时不可用，请稍后再试。');
            } else {
                setErrorWithoutClearingResult(state.lastError);
                updatePreviewStatus('AI 观察遇到问题，下轮继续尝试');
            }
        } finally {
            state.inFlight = false;
        }
    };

    const chooseImageFile = () => new Promise(resolve => {
        if (typeof document === 'undefined') {
            resolve('当前环境不能选择图片');
            return;
        }
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/png,image/jpeg,image/webp,image/gif';
        input.style.display = 'none';
        document.body.appendChild(input);

        let settled = false;
        const cleanup = () => {
            if (input.parentNode) {
                document.body.removeChild(input);
            }
        };
        const finish = message => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(message);
        };

        input.onchange = () => {
            const file = input.files && input.files[0];
            if (!file) {
                finish('未选择图片');
                return;
            }
            if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) {
                lastImage = null;
                finish('请上传 png、jpg、webp 或 gif 图片');
                return;
            }
            if (file.size > MAX_IMAGE_BYTES) {
                lastImage = null;
                finish('图片太大，请选择 5MB 以内的图片');
                return;
            }
            const reader = new FileReader();
            reader.onload = () => {
                lastImage = {
                    dataUrl: String(reader.result || ''),
                    name: file.name || '未命名图片',
                    size: file.size,
                    type: file.type
                };
                finish(`已选择：${lastImage.name}`);
            };
            reader.onerror = () => {
                lastImage = null;
                finish('图片读取失败，请重新选择');
            };
            reader.readAsDataURL(file);
        };
        if ('oncancel' in input) {
            input.oncancel = () => finish('未选择图片');
        }
        input.click();
    });

    if (typeof window !== 'undefined') {
        window.addEventListener('beforeunload', closeCameraInternal);
    }

    class AIHelperExtension {
        getInfo () {
            return {
                id: 'aiHelper',
                name: 'AI 小助手',
                color1: '#4c97ff',
                color2: '#3373cc',
                blocks: [
                    {
                        opcode: 'openCamera',
                        blockType: Scratch.BlockType.COMMAND,
                        text: '打开 AI 摄像头'
                    },
                    {
                        opcode: 'startRealtimeObservation',
                        blockType: Scratch.BlockType.COMMAND,
                        text: '开始慢速 AI 观察，任务为 [TASK]，每 [SECONDS] 秒分析一次',
                        arguments: {
                            TASK: {
                                type: Scratch.ArgumentType.STRING,
                                menu: 'tasks',
                                defaultValue: 'campus_safety'
                            },
                            SECONDS: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: DEFAULT_INTERVAL_SECONDS
                            }
                        }
                    },
                    {
                        opcode: 'stopRealtimeObservation',
                        blockType: Scratch.BlockType.COMMAND,
                        text: '停止慢速 AI 观察'
                    },
                    {
                        opcode: 'closeCamera',
                        blockType: Scratch.BlockType.COMMAND,
                        text: '关闭 AI 摄像头'
                    },
                    {
                        opcode: 'isObserving',
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: 'AI 是否正在观察'
                    },
                    {
                        opcode: 'isAnalyzing',
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: 'AI 是否正在分析'
                    },
                    {
                        opcode: 'currentFrameSeq',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 当前帧编号'
                    },
                    {
                        opcode: 'resultVersion',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 结果编号'
                    },
                    {
                        opcode: 'resultUpdated',
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: 'AI 结果是否更新'
                    },
                    {
                        opcode: 'resultExpired',
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: 'AI 结果是否过期'
                    },
                    {
                        opcode: 'secondsSinceLastResult',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 距离上次识别多少秒'
                    },
                    {
                        opcode: 'aiLevel',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 危险等级'
                    },
                    {
                        opcode: 'aiScore',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 分数'
                    },
                    {
                        opcode: 'aiScene',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 场景'
                    },
                    {
                        opcode: 'aiLabels',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 标签'
                    },
                    {
                        opcode: 'aiRisk',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 风险原因'
                    },
                    {
                        opcode: 'aiSuggestion',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 建议'
                    },
                    {
                        opcode: 'aiSpeech',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 播报词'
                    },
                    {
                        opcode: 'aiReport',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 报告'
                    },
                    {
                        opcode: 'latestRecognizedTime',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'AI 最新识别时间'
                    },
                    {
                        opcode: 'isLevelGreaterThan',
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: 'AI 危险等级是否大于 [VALUE]',
                        arguments: {
                            VALUE: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 3
                            }
                        }
                    },
                    {
                        opcode: 'labelsContain',
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: 'AI 标签是否包含 [TEXT]',
                        arguments: {
                            TEXT: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: '奔跑'
                            }
                        }
                    },
                    {
                        opcode: 'isScoreHigherThan',
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: 'AI 分数是否高于 [VALUE]',
                        arguments: {
                            VALUE: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 80
                            }
                        }
                    },
                    {
                        opcode: 'recognitionSucceeded',
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: 'AI 识别成功了吗'
                    },
                    {
                        opcode: 'chooseImage',
                        blockType: Scratch.BlockType.REPORTER,
                        text: '选择一张图片'
                    },
                    {
                        opcode: 'currentImageName',
                        blockType: Scratch.BlockType.REPORTER,
                        text: '当前图片名称'
                    },
                    {
                        opcode: 'analyzeImage',
                        blockType: Scratch.BlockType.REPORTER,
                        text: '用 AI 识别图片，任务为 [TASK]',
                        arguments: {
                            TASK: {
                                type: Scratch.ArgumentType.STRING,
                                menu: 'tasks',
                                defaultValue: 'campus_safety'
                            }
                        }
                    },
                    {
                        opcode: 'ask',
                        blockType: Scratch.BlockType.REPORTER,
                        text: '问 AI [TEXT]',
                        arguments: {
                            TEXT: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: '帮我想一个太空冒险故事'
                            }
                        }
                    },
                    {
                        opcode: 'roleChat',
                        blockType: Scratch.BlockType.REPORTER,
                        text: '让 AI 扮演 [ROLE] 回答 [QUESTION]',
                        arguments: {
                            ROLE: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: '科学老师'
                            },
                            QUESTION: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: '为什么月亮会发光？'
                            }
                        }
                    }
                ],
                menus: {
                    tasks: {
                        acceptReporters: true,
                        items: TASKS
                    }
                }
            };
        }

        openCamera () {
            return openCameraInternal().then(result => result.message);
        }

        async startRealtimeObservation (args) {
            const camera = await openCameraInternal();
            if (!camera.ok) {
                return camera.message;
            }
            state.task = normalizeTask(args.TASK);
            state.intervalMs = clampIntervalSeconds(args.SECONDS) * 1000;
            state.running = true;
            state.runToken += 1;
            state.consecutiveFailures = 0;
            state.rateLimitedUntil = 0;
            state.seenResultVersion = state.resultVersion;
            if (state.timer) {
                clearInterval(state.timer);
            }
            updatePreviewStatus('AI 正在慢速观察，结果可能需要几秒');
            state.timer = setInterval(analyzeLoop, state.intervalMs);
            analyzeLoop();
            return `AI 慢速观察已开始，每 ${Math.round(state.intervalMs / 1000)} 秒分析一次`;
        }

        stopRealtimeObservation () {
            stopRealtimeInternal();
            return 'AI 慢速观察已停止';
        }

        closeCamera () {
            closeCameraInternal();
            return 'AI 摄像头已关闭';
        }

        isObserving () {
            return Boolean(state.running);
        }

        isAnalyzing () {
            return Boolean(state.inFlight);
        }

        currentFrameSeq () {
            return lastVisionResult.seq || state.seq || 0;
        }

        resultVersion () {
            return state.resultVersion || 0;
        }

        resultUpdated () {
            if (!state.resultVersion || state.resultVersion <= state.seenResultVersion) {
                return false;
            }
            state.seenResultVersion = state.resultVersion;
            return true;
        }

        resultExpired () {
            if (!state.lastUpdatedAt || !lastVisionResult.ok) {
                return true;
            }
            return Date.now() - state.lastUpdatedAt > STALE_RESULT_MS;
        }

        secondsSinceLastResult () {
            if (!state.lastUpdatedAt || !lastVisionResult.ok) {
                return 999;
            }
            return Math.max(0, Math.floor((Date.now() - state.lastUpdatedAt) / 1000));
        }

        chooseImage () {
            return chooseImageFile();
        }

        currentImageName () {
            return lastImage ? lastImage.name : '还没有选择图片';
        }

        analyzeImage (args) {
            if (!lastImage || !lastImage.dataUrl) {
                clearResultWithError('请先选择一张图片');
                return '请先选择一张图片';
            }
            return apiCall('/api/ai/vision/analyze', {
                imageBase64: lastImage.dataUrl,
                imageName: lastImage.name,
                imageSize: lastImage.size,
                imageType: lastImage.type,
                projectId: getCurrentProjectId(),
                taskType: normalizeTask(args.TASK)
            }).then(data => {
                normalizeVisionResult(data);
                return 'AI 识别完成';
            }).catch(() => {
                clearResultWithError('AI 识别失败，请稍后再试');
                return 'AI 识别失败，请稍后再试';
            });
        }

        aiLevel () {
            return lastVisionResult.level || 0;
        }

        aiScore () {
            return lastVisionResult.score || 0;
        }

        aiScene () {
            return defaultResultText(lastVisionResult.scene);
        }

        aiLabels () {
            return defaultResultText(stringifyLabels(lastVisionResult.labels));
        }

        aiRisk () {
            return defaultResultText(
                Array.isArray(lastVisionResult.riskReasons) && lastVisionResult.riskReasons.length ?
                    lastVisionResult.riskReasons.join('，') :
                    lastVisionResult.risk
            );
        }

        aiSuggestion () {
            return defaultResultText(lastVisionResult.suggestion);
        }

        aiSpeech () {
            return defaultResultText(lastVisionResult.broadcastText || lastVisionResult.speech);
        }

        aiReport () {
            return defaultResultText(lastVisionResult.report);
        }

        latestRecognizedTime () {
            return formatTimestamp(lastVisionResult.analyzedAt);
        }

        isLevelGreaterThan (args) {
            return Number(lastVisionResult.level || 0) > Number(args.VALUE || 0);
        }

        labelsContain (args) {
            const text = String(args.TEXT || '');
            if (!text) return false;
            return [
                stringifyLabels(lastVisionResult.labels),
                lastVisionResult.scene,
                lastVisionResult.suggestion,
                lastVisionResult.broadcastText || lastVisionResult.speech
            ].join('，').indexOf(text) !== -1;
        }

        isScoreHigherThan (args) {
            return Number(lastVisionResult.score || 0) > Number(args.VALUE || 0);
        }

        recognitionSucceeded () {
            return Boolean(lastVisionResult && lastVisionResult.ok);
        }

        ask (args) {
            return apiCall('/api/ai/text/chat', {
                message: String(args.TEXT || '')
            }).then(data => data.reply || '');
        }

        roleChat (args) {
            return apiCall('/api/ai/text/chat', {
                role: String(args.ROLE || ''),
                message: String(args.QUESTION || '')
            }).then(data => data.reply || '');
        }

        classify (args) {
            return apiCall('/api/ai/classify', {
                text: String(args.TEXT || ''),
                categories: splitCategories(args.CATEGORIES)
            }).then(data => data.category || '');
        }

        storyIdea (args) {
            return apiCall('/api/ai/story-idea', {
                idea: String(args.TEXT || '')
            }).then(data => data.idea || data.reply || '');
        }

        dialogue (args) {
            return apiCall('/api/ai/dialogue', {
                character: String(args.NAME || '')
            }).then(data => data.dialogue || data.reply || '');
        }
    }

    Scratch.extensions.register(new AIHelperExtension());
}(Scratch));
