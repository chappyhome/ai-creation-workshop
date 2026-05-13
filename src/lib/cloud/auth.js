import {cloudFetch, cloudJson} from './api';

const getMe = () => cloudFetch('/api/auth/me');

const login = (username, password) => cloudJson('/api/auth/login', {
    username,
    password
});

const register = (username, password) => cloudJson('/api/auth/register', {
    username,
    password
});

const logout = () => cloudJson('/api/auth/logout', {});

export {
    getMe,
    login,
    logout,
    register
};
