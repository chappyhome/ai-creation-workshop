import JSZip from '@turbowarp/jszip';

const AI_HELPER_EXTENSION_ID = 'aiHelper';
const AI_HELPER_EXTENSION_PATH = '/extensions/ai-helper.js';
const AI_HELPER_OPCODE_PREFIX = `${AI_HELPER_EXTENSION_ID}_`;

const getAIHelperExtensionURL = () => {
    if (typeof window === 'undefined' || !window.location) {
        return AI_HELPER_EXTENSION_PATH;
    }
    return new URL(AI_HELPER_EXTENSION_PATH, window.location.origin).href;
};

const hasAIHelperOpcode = blocks => {
    if (!blocks || typeof blocks !== 'object') return false;
    return Object.keys(blocks).some(blockId => {
        const block = blocks[blockId];
        return block && typeof block.opcode === 'string' &&
            block.opcode.indexOf(AI_HELPER_OPCODE_PREFIX) === 0;
    });
};

const projectUsesAIHelper = project => {
    if (!project || typeof project !== 'object') return false;
    if (Array.isArray(project.extensions) && project.extensions.indexOf(AI_HELPER_EXTENSION_ID) !== -1) {
        return true;
    }
    if (project.extensionURLs && project.extensionURLs[AI_HELPER_EXTENSION_ID]) {
        return true;
    }
    if (Array.isArray(project.targets) && project.targets.some(target => hasAIHelperOpcode(target.blocks))) {
        return true;
    }
    if (Array.isArray(project.monitors) && project.monitors.some(monitor => (
        monitor && typeof monitor.opcode === 'string' &&
        monitor.opcode.indexOf(AI_HELPER_OPCODE_PREFIX) === 0
    ))) {
        return true;
    }
    return false;
};

const ensureAIHelperExtensionURL = async projectData => {
    let zip;
    try {
        zip = await JSZip.loadAsync(projectData);
    } catch (e) {
        return projectData;
    }

    const projectFile = zip.file('project.json');
    if (!projectFile) return projectData;

    let project;
    try {
        project = JSON.parse(await projectFile.async('string'));
    } catch (e) {
        return projectData;
    }
    if (!projectUsesAIHelper(project)) return projectData;

    const extensionURL = getAIHelperExtensionURL();
    if (project.extensionURLs &&
            project.extensionURLs[AI_HELPER_EXTENSION_ID] === extensionURL) {
        return projectData;
    }

    project.extensionURLs = {
        ...(project.extensionURLs || {}),
        [AI_HELPER_EXTENSION_ID]: extensionURL
    };
    zip.file('project.json', JSON.stringify(project));
    return zip.generateAsync({
        type: 'arraybuffer',
        compression: 'DEFLATE'
    });
};

export {
    ensureAIHelperExtensionURL,
    getAIHelperExtensionURL
};
