const competitionTemplates = [
    {
        id: 'campus-safety',
        title: 'AI 校园安全提醒员',
        description: '识别校园走廊、楼梯、操场中的安全风险，并用角色动画提醒同学。',
        grade: '三至六年级',
        aiAbilities: ['图片识别', '危险等级', '播报词'],
        taskType: 'campus_safety',
        sb3Url: '/templates/competition/ai-campus-safety.sb3'
    },
    {
        id: 'waste-sorting',
        title: 'AI 垃圾分类监督员',
        description: '识别垃圾种类，给出分类建议，制作校园环保互动作品。',
        grade: '三至六年级',
        aiAbilities: ['图片识别', '标签', '建议'],
        taskType: 'garbage_sorting',
        sb3Url: '/templates/competition/ai-waste-sorting.sb3'
    },
    {
        id: 'plant-doctor',
        title: 'AI 植物医生',
        description: '观察植物叶片状态，生成照护建议，帮助班级绿植更健康。',
        grade: '四至六年级',
        aiAbilities: ['图片识别', '场景', '报告'],
        taskType: 'plant_doctor',
        sb3Url: '/templates/competition/ai-plant-doctor.sb3'
    },
    {
        id: 'civil-campus',
        title: 'AI 文明校园观察员',
        description: '发现文明行为和需要改进的现象，引导同学一起建设美好校园。',
        grade: '三至六年级',
        aiAbilities: ['图片识别', '标签', '播报词'],
        taskType: 'civilized_campus',
        sb3Url: '/templates/competition/ai-civil-campus.sb3'
    },
    {
        id: 'sports-coach',
        title: 'AI 运动姿态小教练',
        description: '识别运动动作风险，给出简单、安全、积极的运动提醒。',
        grade: '四至六年级',
        aiAbilities: ['图片识别', '分数', '建议'],
        taskType: 'sports_coach',
        sb3Url: '/templates/competition/ai-sports-coach.sb3'
    },
    {
        id: 'smart-npc',
        title: 'AI 智能 NPC 故事游戏',
        description: '让游戏角色根据玩家问题生成回答，制作互动剧情游戏。',
        grade: '三至六年级',
        aiAbilities: ['AI 对话', '角色扮演', '报告'],
        taskType: 'npc_story',
        sb3Url: '/templates/competition/ai-smart-npc.sb3'
    }
];

const resolveTemplateUrl = template => new URL(template.sb3Url, window.location.origin).href;

const loadCompetitionTemplate = async template => {
    const response = await fetch(resolveTemplateUrl(template), {
        credentials: 'same-origin'
    });
    if (!response.ok) {
        throw new Error('模板加载失败，请稍后再试。');
    }
    return response.arrayBuffer();
};

export {
    competitionTemplates,
    loadCompetitionTemplate
};
