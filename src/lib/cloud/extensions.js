import {cloudFetch} from './api';

const localPlatformExtensions = [{
    id: 'ai-helper',
    name: 'AI 小助手',
    description: '可以在作品里调用 AI 慢速摄像头观察、图片识别、危险等级、报告生成和角色对话',
    url: '/extensions/ai-helper.js',
    runtime_id: 'aiHelper',
    type: 'sandboxed',
    permissions: ['network:api.ai', 'file:image', 'camera:video'],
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
