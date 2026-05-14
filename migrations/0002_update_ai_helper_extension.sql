update extensions
set
    description = '可以在作品里调用 AI 实时摄像头观察、图片识别、危险等级、报告生成和角色对话',
    permissions_json = '["network:api.ai","file:image","camera:video"]',
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
where id = 'ai-helper';
