import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.29';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.29 · 解梦结果分享更新';
export const MI_RELEASE_ITEMS=[
 ['解梦分享给角色','解梦结果现在可以选择角色分享到聊天，梦境原文和解梦笔记会一起保存。'],
 ['保留 Markdown 渲染','星梦集继续支持粗体、斜体、标题和列表的正常显示。'],
 ['输出限制保持开放','客户端继续不发送 max_tokens 或 maxOutputTokens，最终长度交给所选模型和服务商。'],
] as const;
