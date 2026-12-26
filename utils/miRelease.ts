import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.28';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.28 · 星梦集 Markdown 渲染修复';
export const MI_RELEASE_ITEMS=[
 ['格式正常显示','星梦集现在可以渲染模型返回的粗体、斜体、标题和列表，不再直接显示 Markdown 符号。'],
 ['兼容转义标记','兼容模型返回的 \\*\\*、\\_ 等转义标记，并安全处理不完整的格式标记。'],
 ['输出限制保持开放','客户端继续不发送 max_tokens 或 maxOutputTokens，最终长度交给所选模型和服务商。'],
] as const;
