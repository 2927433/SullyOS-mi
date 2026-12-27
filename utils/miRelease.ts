import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.38';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.38 · 预设多选叠加';
export const MI_RELEASE_ITEMS=[
 ['多条预设叠加','同一模块现在可以同时启用多条预设，按各自内容一起注入。'],
 ['模块选择保持独立','每条预设仍然只会进入自己勾选的模块，不会扩散到其它功能。'],
 ['记忆宫殿独立','记忆宫殿没有接入预设，原有记忆整理和注入流程保持不变。'],
] as const;
