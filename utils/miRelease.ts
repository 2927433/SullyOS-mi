import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.25';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.25 · 星梦集长篇解读修复';
export const MI_RELEASE_ITEMS=[
 ['星梦集三类解读','解梦、塔罗和星测都不再由客户端发送 max_tokens 或 maxOutputTokens，输出长度交给服务商和模型自行决定。'],
 ['二改功能保留','拾集 API 设置、数据库保护和其他 km1.24 功能继续保留。'],
] as const;
