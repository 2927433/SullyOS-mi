import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.27';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.27 · 解梦馆详细分析更新';
export const MI_RELEASE_ITEMS=[
 ['四部分展开解梦','解梦馆现在要求分别展开梦境细节、情绪与压力、传统梦象联想、继续聊天与自我观察，减少过早结束和几句带过。'],
 ['保留角色语气','继续使用所选角色的人设和关系边界，并明确区分梦境事实、心理联想与文化解释。'],
 ['输出限制保持开放','客户端继续不发送 max_tokens 或 maxOutputTokens，最终长度交给所选模型和服务商。'],
] as const;
