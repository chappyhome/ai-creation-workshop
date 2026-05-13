import {Env, sha256Hex} from './security';

export interface StoredVersion {
    key: string;
    sha256: string;
    size: number;
}

export const readFileBuffer = async (file: File) => {
    const buffer = await file.arrayBuffer();
    return buffer;
};

export const putProjectVersion = async (
    env: Env,
    userId: string,
    projectId: string,
    versionNo: number,
    file: File | ArrayBuffer
): Promise<StoredVersion> => {
    const buffer = file instanceof ArrayBuffer ? file : await readFileBuffer(file);
    const sha256 = await sha256Hex(buffer);
    const key = `users/${userId}/projects/${projectId}/versions/${versionNo}.sb3`;
    await env.PROJECT_BUCKET.put(key, buffer, {
        httpMetadata: {
            contentType: 'application/octet-stream'
        },
        customMetadata: {
            sha256
        }
    });
    return {
        key,
        sha256,
        size: buffer.byteLength
    };
};

export const putThumbnail = async (
    env: Env,
    userId: string,
    projectId: string,
    file: File
) => {
    const key = `users/${userId}/projects/${projectId}/thumbnail.png`;
    await env.PROJECT_BUCKET.put(key, await file.arrayBuffer(), {
        httpMetadata: {
            contentType: file.type || 'image/png'
        }
    });
    return key;
};
