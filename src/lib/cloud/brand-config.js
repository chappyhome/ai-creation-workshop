const brandConfig = {
    appName: 'AI 创作工坊',
    appDescription: '面向小学生 AI 创新比赛的图形化创作工具',
    features: {
        competitionSubmission: false
    },
    supportEmail: ''
};

// This file is intentionally CommonJS so webpack.config.js can reuse it at build time.
// eslint-disable-next-line import/no-commonjs
module.exports = brandConfig;
