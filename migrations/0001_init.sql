create table if not exists users (
    id text primary key,
    username text not null unique,
    password_hash text not null,
    salt text not null,
    role text not null default 'student' check (role in ('student', 'teacher', 'admin')),
    created_at text not null,
    updated_at text not null
);

create table if not exists projects (
    id text primary key,
    owner_id text not null references users(id),
    title text not null,
    description text not null default '',
    visibility text not null default 'private' check (visibility in ('private', 'unlisted', 'public')),
    source_type text not null default 'editor',
    forked_from_project_id text references projects(id),
    latest_version_id text,
    thumbnail_key text,
    created_at text not null,
    updated_at text not null,
    deleted_at text
);

create table if not exists project_versions (
    id text primary key,
    project_id text not null references projects(id),
    version_no integer not null,
    r2_key text not null,
    size_bytes integer not null,
    sha256 text not null,
    created_at text not null,
    unique (project_id, version_no)
);

create table if not exists extensions (
    id text primary key,
    name text not null,
    description text not null default '',
    url text not null,
    icon_url text,
    type text not null default 'sandboxed' check (type in ('sandboxed', 'unsandboxed')),
    status text not null default 'pending' check (status in ('pending', 'enabled', 'disabled', 'rejected')),
    permissions_json text not null default '[]',
    author text,
    created_by text references users(id),
    created_at text not null,
    updated_at text not null
);

create table if not exists competition_submissions (
    id text primary key,
    project_id text not null references projects(id),
    user_id text not null references users(id),
    title text not null,
    summary text not null default '',
    ai_usage text not null default '',
    version_id text not null references project_versions(id),
    status text not null default 'submitted',
    submitted_at text not null,
    created_at text not null
);

create table if not exists ai_usage_daily (
    user_id text not null references users(id),
    day text not null,
    count integer not null default 0,
    updated_at text not null,
    primary key (user_id, day)
);

create index if not exists idx_projects_owner_updated on projects(owner_id, updated_at desc);
create index if not exists idx_project_versions_project on project_versions(project_id, version_no desc);
create index if not exists idx_competition_submissions_user on competition_submissions(user_id, submitted_at desc);
create index if not exists idx_extensions_status on extensions(status);

insert or ignore into extensions (
    id,
    name,
    description,
    url,
    icon_url,
    type,
    status,
    permissions_json,
    author,
    created_by,
    created_at,
    updated_at
) values (
    'ai-helper',
    'AI 小助手',
    '可以在作品里调用 AI 实时摄像头观察、图片识别、危险等级、报告生成和角色对话',
    '/extensions/ai-helper.js',
    '/extensions/ai-helper.svg',
    'sandboxed',
    'enabled',
    '["network:api.ai","file:image","camera:video"]',
    'AI 创作工坊',
    null,
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);
