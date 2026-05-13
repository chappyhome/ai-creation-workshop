/* eslint-disable */
(function (Scratch) {
    'use strict';

    let workingApiBase = null;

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
        return [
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
            '',
            ...getLocalDevApiBases()
        ].filter(base => typeof base === 'string').map(normalizeBase)));
    };

    const apiCall = async (path, body) => {
        const candidates = getApiBaseCandidates();
        let lastError = null;
        for (const base of candidates) {
            try {
                const response = await fetch(`${base}${path}`, {
                    method: 'POST',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(body)
                });
                let data = null;
                try {
                    data = await response.json();
                } catch (e) {
                    data = null;
                }
                if (!response.ok) {
                    const error = new Error((data && data.error) || 'AI 小助手暂时没有回答，请稍后再试。');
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

    class AIHelperExtension {
        getInfo () {
            return {
                id: 'aiHelper',
                name: 'AI 小助手',
                color1: '#4c97ff',
                color2: '#3373cc',
                blocks: [
                    {
                        opcode: 'ask',
                        blockType: Scratch.BlockType.REPORTER,
                        text: '问 AI [TEXT] 并返回回答',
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
                    },
                    {
                        opcode: 'classify',
                        blockType: Scratch.BlockType.REPORTER,
                        text: '判断文本 [TEXT] 属于 [CATEGORIES]',
                        arguments: {
                            TEXT: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: '我今天很开心'
                            },
                            CATEGORIES: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: '开心,难过,生气'
                            }
                        }
                    },
                    {
                        opcode: 'storyIdea',
                        blockType: Scratch.BlockType.REPORTER,
                        text: '根据创意 [TEXT] 生成故事点子',
                        arguments: {
                            TEXT: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: '会说话的机器人和校园'
                            }
                        }
                    },
                    {
                        opcode: 'dialogue',
                        blockType: Scratch.BlockType.REPORTER,
                        text: '根据角色名 [NAME] 生成台词',
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: '小小发明家'
                            }
                        }
                    }
                ]
            };
        }

        ask (args) {
            return apiCall('/api/ai/chat', {
                message: String(args.TEXT || '')
            }).then(data => data.reply || '');
        }

        roleChat (args) {
            return apiCall('/api/ai/chat', {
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
