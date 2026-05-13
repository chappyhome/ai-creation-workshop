import {handleAi} from './ai';
import {handleAuth} from './auth';
import {handleExtensions} from './extensions';
import {handleProjects} from './projects';
import {Env, errorResponse, optionsResponse} from './security';

export const route = async (request: Request, env: Env) => {
    if (request.method === 'OPTIONS') {
        return optionsResponse(request, env);
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '') || '/';

    try {
        const auth = await handleAuth(request, env, path);
        if (auth) return auth;

        const projects = await handleProjects(request, env, path);
        if (projects) return projects;

        const extensions = await handleExtensions(request, env, path);
        if (extensions) return extensions;

        const ai = await handleAi(request, env, path);
        if (ai) return ai;

        return errorResponse(request, env, '接口不存在。', 404);
    } catch (error) {
        if (error instanceof Response) return error;
        const message = error instanceof Error ? error.message : '服务暂时不可用，请稍后再试。';
        return errorResponse(request, env, message, 500);
    }
};
