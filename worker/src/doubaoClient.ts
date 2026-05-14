import {getVisionSystemPrompt, getVisionUserPrompt} from './prompts';
import {DoubaoConfig, VisionAnalyzeRequest, VisionTaskType} from './types';

export class DoubaoClientError extends Error {
    code: string;
    status: number;

    constructor (code: string, message: string, status = 500) {
        super(message);
        this.code = code;
        this.status = status;
    }
}

const withTimeout = async (request: Request, timeoutMs: number) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(request, {
            signal: controller.signal
        });
    } finally {
        clearTimeout(timer);
    }
};

export const callDoubaoVision = async (
    config: DoubaoConfig,
    taskType: VisionTaskType,
    body: VisionAnalyzeRequest
) => {
    if (!config.apiKey || !config.baseUrl) {
        throw new DoubaoClientError('MISSING_CONFIG', '豆包视觉服务还没有配置 API Key 或请求地址。', 500);
    }
    if (config.apiFormat === 'anthropic') {
        throw new DoubaoClientError('UNSUPPORTED_FORMAT', 'Anthropic 兼容格式接口已预留，当前请使用 openai 格式。', 500);
    }

    const imageBase64 = body.imageBase64 || body.image || '';
    const payload = {
        model: config.model,
        temperature: 0.2,
        max_tokens: 500,
        response_format: {
            type: 'json_object'
        },
        messages: [
            {
                role: 'system',
                content: getVisionSystemPrompt(taskType)
            },
            {
                role: 'user',
                content: [
                    {
                        type: 'text',
                        text: getVisionUserPrompt(taskType, body.templateId)
                    },
                    {
                        type: 'image_url',
                        image_url: {
                            url: imageBase64
                        }
                    }
                ]
            }
        ]
    };

    let response: Response;
    try {
        response = await withTimeout(new Request(config.baseUrl, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${config.apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        }), config.timeoutMs);
    } catch (e) {
        throw new DoubaoClientError('TIMEOUT', 'AI 分析超时，请稍后再试。', 504);
    }

    const text = await response.text();
    if (!response.ok) {
        console.log(JSON.stringify({
            createdAt: new Date().toISOString(),
            provider: 'doubao',
            status: response.status,
            type: 'doubao_vision_error'
        }));
        throw new DoubaoClientError('MODEL_ERROR', 'AI 分析失败，请稍后再试。', response.status);
    }

    try {
        const data = JSON.parse(text);
        const content = data && data.choices && data.choices[0] && data.choices[0].message ?
            data.choices[0].message.content :
            '';
        if (typeof content === 'string') return content;
        if (Array.isArray(content)) {
            const textItem = content.find((item: {type?: string; text?: string}) => item.type === 'text' && item.text);
            return textItem ? textItem.text : JSON.stringify(content);
        }
        return JSON.stringify(content || data);
    } catch (e) {
        return text;
    }
};
