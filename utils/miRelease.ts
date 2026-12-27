import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.37';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.37 · 预设接入';
export const MI_RELEASE_ITEMS=[
 ['模块化注入','预设 App 中启用的规则，现在只会注入到你勾选的模块：普通聊天、查手机心声、日程、情绪或线下见面。'],
 ['角色专属','支持全局规则和当前角色规则，生成请求会按启用状态和角色匹配。'],
 ['记忆宫殿独立','记忆宫殿没有接入预设，原有记忆整理和注入流程保持不变。'],
] as const;
