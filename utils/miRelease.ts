import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.25';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.25 · 解梦馆长篇解读修复';
export const MI_RELEASE_ITEMS=[
 ['解梦馆长篇解读','解梦请求的输出上限从 1100 提高到 3000 tokens，较长的梦境分析不会因为共用短文本限制而提前截断。'],
 ['其他功能保持原样','塔罗和星测仍使用原有输出长度，拾集 API 设置、数据库保护和其他 km1.24 功能继续保留。'],
] as const;