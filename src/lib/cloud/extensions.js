import {cloudFetch} from './api';

const localPlatformExtensions = [{
    id: 'ai-helper',
    name: 'AI 小助手',
    description: '可以在作品里调用 AI 对话、分类、生成台词和故事点子',
    url: '/extensions/ai-helper.js',
    runtime_id: 'aiHelper',
    type: 'sandboxed',
    permissions: ['network:api.ai'],
    icon: '/extensions/ai-helper.svg',
    enabled: true
}];

const getExtensionManifest = () => cloudFetch('/api/extensions/manifest')
    .then(data => {
        const remoteExtensions = (data && data.extensions) || [];
        const seen = new Set(remoteExtensions.map(extension => extension.id));
        return remoteExtensions.concat(localPlatformExtensions.filter(extension => !seen.has(extension.id)));
    })
    .catch(() => localPlatformExtensions);

export {
    getExtensionManifest,
    localPlatformExtensions
};
