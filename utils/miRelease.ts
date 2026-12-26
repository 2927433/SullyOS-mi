import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.33';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.33 · 星梦集记忆归档修复';
export const MI_RELEASE_ITEMS=[
 ['塔罗记忆归档','记忆宫殿现在能读取塔罗卡片的问题、牌面和完整解读，再压缩成星梦集记忆。'],
 ['解梦记忆归档','记忆宫殿现在能读取解梦卡片的梦境原文和解梦笔记，再压缩成星梦集记忆。'],
 ['原卡片按水位线隐藏','压缩成功后继续使用现有记忆水位线，已处理的星梦集原卡片不再反复进入聊天上下文。'],
] as const;
