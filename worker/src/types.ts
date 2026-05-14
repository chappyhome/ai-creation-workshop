export type VisionTaskType =
    | 'campus_safety'
    | 'garbage_sorting'
    | 'plant_doctor'
    | 'civilized_campus'
    | 'sports_coach'
    | 'npc_story'
    | 'general';

export interface VisionAnalyzeRequest {
    imageBase64?: string;
    image?: string;
    imageName?: string;
    imageSize?: number;
    imageType?: string;
    taskType?: VisionTaskType | string;
    task?: VisionTaskType | string;
    templateId?: string;
    intervalSec?: number;
    clientTime?: number;
    projectId?: string;
}

export interface VisionReport {
    summary: string;
    evidence: string[];
    nextAction: string;
}

export interface VisionAnalyzeResult {
    ok: true;
    provider: 'doubao' | 'mock';
    model: string;
    taskType: VisionTaskType;
    scene: string;
    dangerLevel: number;
    score: number;
    labels: string[];
    riskReasons: string[];
    suggestion: string;
    broadcastText: string;
    report: VisionReport;
    rawText?: string;
    createdAt: number;
    elapsedMs: number;
}

export interface DoubaoConfig {
    apiKey?: string;
    baseUrl?: string;
    model: string;
    apiFormat: 'openai' | 'anthropic';
    timeoutMs: number;
}
