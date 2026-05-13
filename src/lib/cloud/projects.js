import {buildUrl, cloudFetch} from './api';

const withAssetUrls = project => {
    if (!project || !project.thumbnail_url || /^[a-z]+:/i.test(project.thumbnail_url)) {
        return project;
    }
    return {
        ...project,
        thumbnail_url: buildUrl(project.thumbnail_url)
    };
};

const withListAssetUrls = response => {
    if (Array.isArray(response)) {
        return response.map(withAssetUrls);
    }
    if (response && Array.isArray(response.projects)) {
        return {
            ...response,
            projects: response.projects.map(withAssetUrls)
        };
    }
    return response;
};

const appendProjectForm = (form, options) => {
    form.append('title', options.title || '未命名作品');
    form.append('description', options.description || '');
    form.append('visibility', options.visibility || 'private');
    form.append('source_type', options.sourceType || 'editor');
    if (options.forkedFromProjectId) {
        form.append('forked_from_project_id', options.forkedFromProjectId);
    }
    if (options.file) {
        form.append('file', options.file, options.filename || 'project.sb3');
    }
};

const listProjects = () => cloudFetch('/api/projects')
    .then(withListAssetUrls);

const createProject = options => {
    const form = new FormData();
    appendProjectForm(form, options);
    return cloudFetch('/api/projects', {
        method: 'POST',
        body: form
    });
};

const updateProject = (id, options) => {
    const form = new FormData();
    appendProjectForm(form, options);
    return cloudFetch(`/api/projects/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: form
    });
};

const updateProjectMetadata = (id, metadata) => cloudFetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
        'Content-Type': 'application/json'
    },
    body: JSON.stringify(metadata)
});

const deleteProject = id => cloudFetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE'
});

const forkProject = id => cloudFetch(`/api/projects/${encodeURIComponent(id)}/fork`, {
    method: 'POST'
});

const uploadThumbnail = (id, blob) => {
    const form = new FormData();
    form.append('file', blob, 'thumbnail.png');
    return cloudFetch(`/api/projects/${encodeURIComponent(id)}/thumbnail`, {
        method: 'POST',
        body: form
    });
};

const downloadProject = async id => {
    const response = await fetch(buildUrl(`/api/projects/${encodeURIComponent(id)}/download`), {
        credentials: 'include'
    });
    if (!response.ok) {
        let message = '作品下载失败，请稍后再试。';
        const details = await response.json().catch(() => null);
        if (details && details.error) {
            message = details.error;
        }
        throw new Error(message);
    }
    return response.arrayBuffer();
};

const getDownloadUrl = id => buildUrl(`/api/projects/${encodeURIComponent(id)}/download`);

const submitProject = (id, payload) => cloudFetch(`/api/projects/${encodeURIComponent(id)}/submit`, {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
});

export {
    createProject,
    deleteProject,
    downloadProject,
    forkProject,
    getDownloadUrl,
    listProjects,
    submitProject,
    updateProject,
    updateProjectMetadata,
    uploadThumbnail
};
