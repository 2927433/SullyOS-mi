import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.53';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.53 · 监控第三视角与时间判断修复';
export const MI_RELEASE_ITEMS=[
 ['监控描述','回放描述固定使用第三视角，只写镜头里角色本人和环境可见的内容，移除“用户”和出戏的推断段落。'],
 ['角色上下文','监控文字生成会读取当前角色人设、角色记忆、用户人设和近期聊天，仅用于保持行为连续性。'],
 ['日程判断','只使用当前时刻适用的日程，凌晨早于当天第一项日程时按夜间休息处理，不提前采用未来安排。'],
 ['自动选房','自动判断开关按角色持久化，开启后主页房间卡由日程、聊天和房间册决定，关闭后才可手动选房。'],
 ['回放查看','监控图片支持点击查看大图，抓拍仍先保存到回放，发送后才进入私聊。'],
 ['原有功能保持','不改记忆宫殿及其他应用。'],
] as const;
