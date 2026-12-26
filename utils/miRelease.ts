import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.27';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.27 · 解梦馆自然对话调整';
export const MI_RELEASE_ITEMS=[
 ['自然对话风格','解梦恢复更像角色朋友的自然聊天，减少固定长篇结构和模板化分段。'],
 ['保留四角度参考','仍会关注梦境意象、情绪压力、文化联想和后续问题，由模型自然组织回答。'],
 ['输出限制保持开放','客户端继续不发送 max_tokens 或 maxOutputTokens，最终长度交给所选模型和服务商。'],
] as const;
