import {
    Env,
    MAX_PROJECT_BYTES,
    SessionUser,
    canEditProject,
    canReadProject,
    corsHeaders,
    errorResponse,
    getSessionUser,
    jsonResponse,
    nowIso,
    randomId,
    readJson,
    requireUser
} from './security';
import {putProjectVersion, putThumbnail} from './r2';

interface ProjectRow {
    id: string;
    owner_id: string;
    title: string;
    description: string;
    visibility: string;
    source_type: string;
    forked_from_project_id: string | null;
    latest_version_id: string | null;
    thumbnail_key: string | null;
    created_at: string;
    updated_at: string;
    deleted_at: string | null;
}

interface VersionRow {
    id: string;
    project_id: string;
    version_no: number;
    r2_key: string;
    size_bytes: number;
    sha256: string;
    created_at: string;
}

const addThumbnailUrl = (project: ProjectRow) => ({
    ...project,
    thumbnail_url: project.thumbnail_key ? `/api/projects/${project.id}/thumbnail` : null
});

const getProject = (env: Env, id: string) =>
    env.DB.prepare('select * from projects where id = ? and deleted_at is null')
        .bind(id)
        .first<ProjectRow>();

const getLatestVersion = (env: Env, project: ProjectRow) => {
    if (project.latest_version_id) {
        return env.DB.prepare('select * from project_versions where id = ?')
            .bind(project.latest_version_id)
            .first<VersionRow>();
    }
    return env.DB.prepare('select * from project_versions where project_id = ? order by version_no desc limit 1')
        .bind(project.id)
        .first<VersionRow>();
};

const getNextVersionNo = async (env: Env, projectId: string) => {
    const row = await env.DB.prepare('select max(version_no) as version_no from project_versions where project_id = ?')
        .bind(projectId)
        .first<{version_no: number | null}>();
    return (row && row.version_no ? row.version_no : 0) + 1;
};

const getProjectFile = (form: FormData) => {
    const file = form.get('file');
    return file instanceof File ? file : null;
};

const readProjectForm = async (request: Request) => {
    const form = await request.formData();
    const file = getProjectFile(form);
    return {
        description: String(form.get('description') || ''),
        file,
        forkedFromProjectId: form.get('forked_from_project_id') ? String(form.get('forked_from_project_id')) : null,
        sourceType: String(form.get('source_type') || 'editor'),
        title: String(form.get('title') || '未命名作品').slice(0, 100),
        visibility: String(form.get('visibility') || 'private')
    };
};

const insertVersion = async (
    env: Env,
    user: SessionUser,
    projectId: string,
    versionNo: number,
    file: File | ArrayBuffer
) => {
    const stored = await putProjectVersion(env, user.id, projectId, versionNo, file);
    const versionId = randomId();
    const now = nowIso();
    await env.DB.prepare(
        'insert into project_versions (id, project_id, version_no, r2_key, size_bytes, sha256, created_at) values (?, ?, ?, ?, ?, ?, ?)'
    ).bind(versionId, projectId, versionNo, stored.key, stored.size, stored.sha256, now).run();
    await env.DB.prepare('update projects set latest_version_id = ?, updated_at = ? where id = ?')
        .bind(versionId, now, projectId)
        .run();
    return versionId;
};

const createProjectFromFile = async (
    env: Env,
    user: SessionUser,
    data: {
        description?: string;
        file: File | ArrayBuffer;
        forkedFromProjectId?: string | null;
        sourceType?: string;
        title?: string;
        visibility?: string;
    }
) => {
    const projectId = randomId();
    const now = nowIso();
    await env.DB.prepare(
        'insert into projects (id, owner_id, title, description, visibility, source_type, forked_from_project_id, latest_version_id, thumbnail_key, created_at, updated_at, deleted_at) values (?, ?, ?, ?, ?, ?, ?, null, null, ?, ?, null)'
    ).bind(
        projectId,
        user.id,
        data.title || '未命名作品',
        data.description || '',
        data.visibility || 'private',
        data.sourceType || 'editor',
        data.forkedFromProjectId || null,
        now,
        now
    ).run();
    await insertVersion(env, user, projectId, 1, data.file);
    const project = await getProject(env, projectId);
    return project as ProjectRow;
};

const handleListProjects = async (request: Request, env: Env) => {
    const user = await requireUser(request, env);
    const {results} = await env.DB.prepare(
        'select * from projects where owner_id = ? and deleted_at is null order by updated_at desc'
    ).bind(user.id).all<ProjectRow>();
    return jsonResponse(request, env, {
        projects: results.map(addThumbnailUrl)
    });
};

const handleCreateProject = async (request: Request, env: Env) => {
    const user = await requireUser(request, env);
    const data = await readProjectForm(request);
    if (!data.file) return errorResponse(request, env, '请上传真实的 .sb3 项目文件。');
    if (data.file.size > MAX_PROJECT_BYTES) return errorResponse(request, env, '项目太大了，最大支持 50MB。', 413);
    const project = await createProjectFromFile(env, user, {
        description: data.description,
        file: data.file,
        forkedFromProjectId: data.forkedFromProjectId,
        sourceType: data.sourceType,
        title: data.title,
        visibility: data.visibility
    });
    return jsonResponse(request, env, {project: addThumbnailUrl(project)});
};

const handleGetProject = async (request: Request, env: Env, id: string) => {
    const user = await getSessionUser(request, env);
    const project = await getProject(env, id);
    if (!project) return errorResponse(request, env, '作品不存在。', 404);
    if (!canReadProject(project, user)) return errorResponse(request, env, '没有权限查看这个作品。', 403);
    return jsonResponse(request, env, {project: addThumbnailUrl(project)});
};

const handleUpdateProject = async (request: Request, env: Env, id: string) => {
    const user = await requireUser(request, env);
    const project = await getProject(env, id);
    if (!project) return errorResponse(request, env, '作品不存在。', 404);
    if (!canEditProject(project, user)) return errorResponse(request, env, '只能修改自己的作品。', 403);

    const contentType = request.headers.get('Content-Type') || '';
    const now = nowIso();
    if (contentType.includes('application/json')) {
        const body = await readJson<{
            title?: string;
            description?: string;
            visibility?: string;
        }>(request);
        await env.DB.prepare(
            'update projects set title = coalesce(?, title), description = coalesce(?, description), visibility = coalesce(?, visibility), updated_at = ? where id = ?'
        ).bind(
            body.title ? body.title.slice(0, 100) : null,
            typeof body.description === 'string' ? body.description : null,
            body.visibility || null,
            now,
            id
        ).run();
    } else {
        const data = await readProjectForm(request);
        if (!data.file) return errorResponse(request, env, '请上传真实的 .sb3 项目文件。');
        if (data.file.size > MAX_PROJECT_BYTES) return errorResponse(request, env, '项目太大了，最大支持 50MB。', 413);
        await env.DB.prepare(
            'update projects set title = ?, description = ?, visibility = ?, source_type = ?, updated_at = ? where id = ?'
        ).bind(data.title, data.description, data.visibility, data.sourceType, now, id).run();
        await insertVersion(env, user, id, await getNextVersionNo(env, id), data.file);
    }
    const updated = await getProject(env, id);
    return jsonResponse(request, env, {project: addThumbnailUrl(updated as ProjectRow)});
};

const handleDeleteProject = async (request: Request, env: Env, id: string) => {
    const user = await requireUser(request, env);
    const project = await getProject(env, id);
    if (!project) return errorResponse(request, env, '作品不存在。', 404);
    if (!canEditProject(project, user)) return errorResponse(request, env, '只能删除自己的作品。', 403);
    await env.DB.prepare('update projects set deleted_at = ?, updated_at = ? where id = ?')
        .bind(nowIso(), nowIso(), id)
        .run();
    return jsonResponse(request, env, {ok: true});
};

const handleForkProject = async (request: Request, env: Env, id: string) => {
    const user = await requireUser(request, env);
    const source = await getProject(env, id);
    if (!source) return errorResponse(request, env, '作品不存在。', 404);
    if (!canReadProject(source, user)) return errorResponse(request, env, '没有权限复制这个作品。', 403);
    const version = await getLatestVersion(env, source);
    if (!version) return errorResponse(request, env, '这个作品还没有可复制的版本。', 404);
    const object = await env.PROJECT_BUCKET.get(version.r2_key);
    if (!object) return errorResponse(request, env, '项目文件不存在。', 404);
    const project = await createProjectFromFile(env, user, {
        description: source.description,
        file: await object.arrayBuffer(),
        forkedFromProjectId: source.id,
        sourceType: 'fork',
        title: `${source.title} 副本`,
        visibility: 'private'
    });
    return jsonResponse(request, env, {project: addThumbnailUrl(project)});
};

const handleThumbnail = async (request: Request, env: Env, id: string) => {
    const user = request.method === 'POST' ? await requireUser(request, env) : await getSessionUser(request, env);
    const project = await getProject(env, id);
    if (!project) return errorResponse(request, env, '作品不存在。', 404);
    if (request.method === 'GET') {
        if (!canReadProject(project, user)) return errorResponse(request, env, '没有权限查看缩略图。', 403);
        if (!project.thumbnail_key) return errorResponse(request, env, '还没有缩略图。', 404);
        const object = await env.PROJECT_BUCKET.get(project.thumbnail_key);
        if (!object) return errorResponse(request, env, '缩略图不存在。', 404);
        return new Response(object.body, {
            headers: {
                'Content-Type': object.httpMetadata?.contentType || 'image/png',
                ...corsHeaders(request, env)
            }
        });
    }
    if (!user || !canEditProject(project, user)) return errorResponse(request, env, '只能修改自己的作品。', 403);
    const form = await request.formData();
    const file = getProjectFile(form);
    if (!file) return errorResponse(request, env, '请上传缩略图。');
    const key = await putThumbnail(env, user.id, id, file);
    await env.DB.prepare('update projects set thumbnail_key = ?, updated_at = ? where id = ?')
        .bind(key, nowIso(), id)
        .run();
    return jsonResponse(request, env, {ok: true, thumbnail_key: key});
};

const handleDownload = async (request: Request, env: Env, id: string) => {
    const user = await getSessionUser(request, env);
    const project = await getProject(env, id);
    if (!project) return errorResponse(request, env, '作品不存在。', 404);
    if (!canReadProject(project, user)) return errorResponse(request, env, '没有权限下载这个作品。', 403);
    const version = await getLatestVersion(env, project);
    if (!version) return errorResponse(request, env, '这个作品还没有保存版本。', 404);
    const object = await env.PROJECT_BUCKET.get(version.r2_key);
    if (!object) return errorResponse(request, env, '项目文件不存在。', 404);
    return new Response(object.body, {
        headers: {
            'Content-Disposition': `attachment; filename="${encodeURIComponent(project.title)}.sb3"`,
            'Content-Type': 'application/octet-stream',
            ...corsHeaders(request, env)
        }
    });
};

const handleSubmit = async (request: Request, env: Env, id: string) => {
    const user = await requireUser(request, env);
    const project = await getProject(env, id);
    if (!project) return errorResponse(request, env, '作品不存在。', 404);
    if (!canEditProject(project, user)) return errorResponse(request, env, '只能提交自己的作品。', 403);
    if (!project.latest_version_id) return errorResponse(request, env, '请先保存到云端，再提交比赛。');
    const body = await readJson<{
        title?: string;
        summary?: string;
        ai_usage?: string;
    }>(request);
    const submissionId = randomId();
    const now = nowIso();
    await env.DB.prepare(
        'insert into competition_submissions (id, project_id, user_id, title, summary, ai_usage, version_id, status, submitted_at, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
        submissionId,
        project.id,
        user.id,
        (body.title || project.title).slice(0, 100),
        body.summary || '',
        body.ai_usage || '',
        project.latest_version_id,
        'submitted',
        now,
        now
    ).run();
    return jsonResponse(request, env, {id: submissionId, status: 'submitted'});
};

const handleGetSubmission = async (request: Request, env: Env, id: string) => {
    const user = await requireUser(request, env);
    const row = await env.DB.prepare('select * from competition_submissions where id = ?')
        .bind(id)
        .first<{
            id: string;
            user_id: string;
        }>();
    if (!row) return errorResponse(request, env, '提交记录不存在。', 404);
    if (row.user_id !== user.id && user.role !== 'admin') return errorResponse(request, env, '没有权限查看这个提交。', 403);
    return jsonResponse(request, env, {submission: row});
};

export const handleProjects = async (request: Request, env: Env, path: string) => {
    if (path === '/api/projects' && request.method === 'GET') {
        return handleListProjects(request, env);
    }
    if (path === '/api/projects' && request.method === 'POST') {
        return handleCreateProject(request, env);
    }

    const projectMatch = path.match(/^\/api\/projects\/([^/]+)$/);
    if (projectMatch) {
        const id = decodeURIComponent(projectMatch[1]);
        if (request.method === 'GET') return handleGetProject(request, env, id);
        if (request.method === 'PUT') return handleUpdateProject(request, env, id);
        if (request.method === 'DELETE') return handleDeleteProject(request, env, id);
    }

    const actionMatch = path.match(/^\/api\/projects\/([^/]+)\/(fork|thumbnail|download|submit)$/);
    if (actionMatch) {
        const id = decodeURIComponent(actionMatch[1]);
        const action = actionMatch[2];
        if (action === 'fork' && request.method === 'POST') return handleForkProject(request, env, id);
        if (action === 'thumbnail' && (request.method === 'GET' || request.method === 'POST')) {
            return handleThumbnail(request, env, id);
        }
        if (action === 'download' && request.method === 'GET') return handleDownload(request, env, id);
        if (action === 'submit' && request.method === 'POST') return handleSubmit(request, env, id);
    }

    const submissionMatch = path.match(/^\/api\/submissions\/([^/]+)$/);
    if (submissionMatch && request.method === 'GET') {
        return handleGetSubmission(request, env, decodeURIComponent(submissionMatch[1]));
    }

    return null;
};
