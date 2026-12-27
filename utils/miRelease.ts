import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.52';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.52 · 角色房间册与监控描述';
export const MI_RELEASE_ITEMS=[
 ['监控 APP','新增浅色家用监控界面，按角色区分监控空间，提供监控、回放和设置三个区域。'],
 ['角色房间册','每个角色独立读取家园房间和专属房间册，发现新房间时可选择保留或仅本次使用。'],
 ['监控文字 API','可跟随系统默认或选择已保存的 API 预设，一次生成监控描述和生图提示词，不需要手动填写模型。'],
 ['生图抓拍','沿用现有 NAI/GPT 生图配置，先由文字模型编排，再调用生图服务生成画面。'],
 ['回放与分享','抓拍先保存在本机回放，点击“发送到聊天”后才会生成互动卡片发给角色。'],
 ['桌面整理','监控放到第二页，彼方放到第三页，使用帮助放到第四页，保留原有计划和时光契约。'],
 ['原有功能保持','不改记忆宫殿，也不影响其他应用。'],
] as const;
