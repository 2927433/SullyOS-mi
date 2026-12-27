import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.51';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.51 · 监控回放分享';
export const MI_RELEASE_ITEMS=[
 ['监控 APP','新增浅色家用监控界面，按角色区分监控空间，提供监控、回放和设置三个区域。'],
 ['日程与关键词推断','刷新抓拍时结合当天日程、计划位置和最近聊天关键词判断角色所在房间，也支持手动选房间。'],
 ['生图抓拍','沿用现有 NAI/GPT 生图配置，仅在点击“刷新抓拍”时生成一张角色场景画面，不会随聊天自动烧调用。'],
 ['回放与分享','抓拍先保存在本机回放，点击“发送到聊天”后才会生成互动卡片发给角色。'],
 ['桌面整理','监控放到第二页，彼方放到第三页，使用帮助放到第四页，保留原有计划和时光契约。'],
 ['原有功能保持','不改记忆宫殿，也不影响其他应用。'],
] as const;
