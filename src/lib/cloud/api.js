let workingApiBase = null;

const normalizeBase = base => (base || '').replace(/\/$/, '');

const getConfiguredApiBase = () => normalizeBase(
    window.AI_CREATION_API_BASE ||
    localStorage.getItem('aiw:apiBase') ||
    ''
);

const getLocalDevApiBases = () => {
    if (!['localhost', '127.0.0.1'].includes(window.location.hostname)) {
        return [];
    }
    const sameHostBase = `http://${window.location.hostname}`;
    return [
        `${sameHostBase}:8787`,
        `${sameHostBase}:8788`,
        'http://127.0.0.1:8787',
        'http://127.0.0.1:8788',
        'http://localhost:8787',
        'http://localhost:8788'
    ];
};

const getApiBase = () => workingApiBase || getConfiguredApiBase();

const getApiBaseCandidates = () => {
    const configured = getConfiguredApiBase();
    if (configured) {
        return [configured];
    }
    const localDevBases = getLocalDevApiBases();
    const candidates = [
        workingApiBase,
        ...localDevBases,
        ''
    ].filter(base => typeof base === 'string');
    return Array.from(new Set(candidates.map(normalizeBase)));
};

const buildUrl = path => `${getApiBase()}${path}`;

class CloudApiError extends Error {
    constructor (message, status, details) {
        super(message);
        this.name = 'CloudApiError';
        this.status = status;
        this.details = details;
    }
}

const parseResponse = async response => {
    const contentType = response.headers.get('content-type') || '';
    if (response.ok) {
        if (contentType.includes('application/json')) {
            return response.json();
        }
        if (response.status === 204) {
            return {};
        }
        throw new CloudApiError('云端服务没有返回正确的数据，请确认后端 API 已启动。', response.status, null);
    }

    let details = null;
    let message = '请求没有成功，请稍后再试。';
    if (contentType.includes('application/json')) {
        details = await response.json().catch(() => null);
        if (details && details.error) {
            message = details.error;
        }
    } else {
        const text = await response.text().catch(() => '');
        if (text) {
            message = text;
        }
    }
    throw new CloudApiError(message, response.status, details);
};

const shouldTryNextBase = (error, base) => {
    if (getConfiguredApiBase()) return false;
    if (!base && error instanceof CloudApiError && error.status === 404) return true;
    if (!base && error instanceof CloudApiError && error.status === 200) return true;
    return !(error instanceof CloudApiError);
};

const cloudFetch = async (path, options) => {
    const candidates = getApiBaseCandidates();
    let lastError = null;
    for (const base of candidates) {
        try {
            const response = await fetch(`${base}${path}`, {
                credentials: 'include',
                ...options,
                headers: {
                    ...(options && options.headers ? options.headers : {})
                }
            });
            const parsed = await parseResponse(response);
            workingApiBase = base;
            return parsed;
        } catch (error) {
            lastError = error;
            if (!shouldTryNextBase(error, base)) {
                throw error;
            }
        }
    }
    throw lastError;
};

const cloudJson = (path, body, options) => cloudFetch(path, {
    method: body ? 'POST' : 'GET',
    ...options,
    headers: {
        'Content-Type': 'application/json',
        ...(options && options.headers ? options.headers : {})
    },
    body: body ? JSON.stringify(body) : void 0
});

export {
    CloudApiError,
    buildUrl,
    cloudFetch,
    cloudJson,
    getApiBase
};
