import {VisionAnalyzeResult, VisionTaskType} from './types';

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
};

const limitText = (value: unknown, maxLength: number, fallback: string) => {
    const text = String(value || fallback).trim();
    return text.slice(0, maxLength);
};

const stringArray = (value: unknown, maxItems: number) => {
    if (Array.isArray(value)) {
        return value.map(item => String(item).trim()).filter(Boolean).slice(0, maxItems);
    }
    if (typeof value === 'string' && value.trim()) {
        return value.split(/[，,、\n]/).map(item => item.trim()).filter(Boolean).slice(0, maxItems);
    }
    return [];
};

const fallbackLabels = (scene: string, dangerLevel: number, taskType: VisionTaskType) => {
    const labels: string[] = [];
    if (scene.includes('室内')) labels.push('室内');
    if (scene.includes('校园')) labels.push('校园');
    if (scene.includes('单人') || scene.includes('一名')) labels.push('单人');
    if (scene.includes('植物')) labels.push('植物');
    if (scene.includes('垃圾')) labels.push('垃圾分类');
    if (scene.includes('运动')) labels.push('运动');
    if (dangerLevel <= 1) labels.push('安全状态');
    if (taskType === 'npc_story') labels.push('故事线索');
    if (!labels.length && scene && scene !== '还没有识别结果') {
        labels.push(scene.slice(0, 12));
    }
    return Array.from(new Set(labels.length ? labels : ['观察结果'])).slice(0, 8);
};

export const extractJsonText = (text: string) => {
    const raw = String(text || '').trim();
    if (!raw) return '{}';
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) return fenced[1].trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start !== -1 && end > start) {
        return raw.slice(start, end + 1);
    }
    return raw;
};

export const parseVisionJson = (text: string): Record<string, unknown> => {
    try {
        return JSON.parse(extractJsonText(text)) as Record<string, unknown>;
    } catch (e) {
        return {};
    }
};

export const normalizeVisionResult = (
    input: Record<string, unknown>,
    options: {
        provider: 'doubao' | 'mock';
        model: string;
        taskType: VisionTaskType;
        rawText?: string;
        startedAt: number;
    }
): VisionAnalyzeResult => {
    const reportInput = (input.report && typeof input.report === 'object') ?
        input.report as Record<string, unknown> :
        {};
    const labels = stringArray(input.labels, 8);
    const riskReasons = stringArray(input.riskReasons || input.risk || input.risks, 5);
    const scene = limitText(input.scene, 120, '还没有识别结果');
    const dangerLevel = clamp(input.dangerLevel || input.level, 1, 5, 1);
    const suggestion = limitText(input.suggestion, 80, '请继续观察，并在不确定时请老师或同学一起确认。');
    const broadcastText = limitText(
        input.broadcastText || input.speech,
        60,
        suggestion || 'AI 已完成观察。'
    );
    const summary = limitText(
        reportInput.summary || input.summary,
        160,
        scene === '还没有识别结果' ? 'AI 暂时没有识别到清晰结果。' : `AI 观察到：${scene}`
    );
    const evidence = stringArray(reportInput.evidence, 6);
    return {
        ok: true,
        provider: options.provider,
        model: options.model,
        taskType: options.taskType,
        scene,
        dangerLevel,
        score: clamp(input.score, 0, 100, 70),
        labels: labels.length ? labels : fallbackLabels(scene, dangerLevel, options.taskType),
        riskReasons,
        suggestion,
        broadcastText,
        report: {
            summary,
            evidence: evidence.length ? evidence : ['模型根据当前画面给出少儿编程互动结果。'],
            nextAction: limitText(reportInput.nextAction, 80, '继续观察')
        },
        rawText: options.rawText,
        createdAt: Date.now(),
        elapsedMs: Date.now() - options.startedAt
    };
};

export const toLegacyVisionShape = (result: VisionAnalyzeResult) => ({
    ...result,
    analyzedAt: result.createdAt,
    level: result.dangerLevel,
    risk: result.riskReasons.join('，'),
    speech: result.broadcastText,
    task: result.taskType
});
