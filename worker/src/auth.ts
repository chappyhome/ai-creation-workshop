import {
    Env,
    clearSessionCookie,
    createSessionCookie,
    errorResponse,
    getSessionUser,
    hashPassword,
    jsonResponse,
    makeSalt,
    nowIso,
    randomId,
    readJson,
    validatePassword,
    validateUsername
} from './security';

interface AuthPayload {
    username?: string;
    password?: string;
}

const publicUser = (row: {id: string; username: string; role: 'student' | 'teacher' | 'admin'; created_at?: string}) => ({
    created_at: row.created_at,
    id: row.id,
    role: row.role,
    username: row.username
});

export const handleAuth = async (request: Request, env: Env, path: string) => {
    if (path === '/api/auth/me' && request.method === 'GET') {
        const user = await getSessionUser(request, env);
        if (!user) return errorResponse(request, env, '请先登录。', 401);
        return jsonResponse(request, env, {user});
    }

    if (path === '/api/auth/logout' && request.method === 'POST') {
        return jsonResponse(request, env, {ok: true}, 200, {
            'Set-Cookie': clearSessionCookie(request, env)
        });
    }

    if ((path === '/api/auth/register' || path === '/api/auth/login') && request.method === 'POST') {
        const body = await readJson<AuthPayload>(request);
        const username = String(body.username || '').trim();
        const password = String(body.password || '');
        if (!validateUsername(username)) {
            return errorResponse(request, env, '用户名需要 3-20 位，可使用中文、英文、数字、下划线和短横线。');
        }
        if (!validatePassword(password)) {
            return errorResponse(request, env, '密码至少需要 6 位。');
        }

        if (path === '/api/auth/register') {
            const exists = await env.DB.prepare('select id from users where username = ?')
                .bind(username)
                .first<{id: string}>();
            if (exists) return errorResponse(request, env, '这个用户名已经被使用。', 409);

            const id = randomId();
            const salt = makeSalt();
            const passwordHash = await hashPassword(password, salt);
            const now = nowIso();
            await env.DB.prepare(
                'insert into users (id, username, password_hash, salt, role, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)'
            ).bind(id, username, passwordHash, salt, 'student', now, now).run();
            const user = {id, username, role: 'student' as const, created_at: now};
            return jsonResponse(request, env, {user: publicUser(user)}, 200, {
                'Set-Cookie': await createSessionCookie(request, env, user)
            });
        }

        const row = await env.DB.prepare(
            'select id, username, password_hash, salt, role, created_at from users where username = ?'
        ).bind(username).first<{
            id: string;
            username: string;
            password_hash: string;
            salt: string;
            role: 'student' | 'teacher' | 'admin';
            created_at: string;
        }>();
        if (!row) return errorResponse(request, env, '用户名或密码不正确。', 401);
        const passwordHash = await hashPassword(password, row.salt);
        if (passwordHash !== row.password_hash) {
            return errorResponse(request, env, '用户名或密码不正确。', 401);
        }
        const user = publicUser(row);
        return jsonResponse(request, env, {user}, 200, {
            'Set-Cookie': await createSessionCookie(request, env, user)
        });
    }

    return null;
};
