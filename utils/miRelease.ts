import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.57';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_character_plan_progress_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.57 · 角色计划进度修正';
export const MI_RELEASE_ITEMS=[
 ['进度归属','移除计划页面的“打卡 +10%”快捷按钮，避免用户替角色推进计划。'],
 ['只读查看','计划卡片继续显示进度百分比、进度条和最近一次角色打卡记录。'],
 ['聊天更新','进度只能由角色在聊天中根据真实进展调用计划工具更新。'],
] as const;
