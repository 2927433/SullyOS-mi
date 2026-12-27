import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.48';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.49 · 角色计划本';
export const MI_RELEASE_ITEMS=[
 ['角色约定本','新增独立的“约定”应用，记录每个角色自己的日程和长期计划，与“时光契约”的个人安排分开保存。'],
 ['聊天联动','角色可在聊天中创建、修改、打卡、结束或恢复自己的约定，进行中的日程和计划会自然进入角色背景。'],
 ['计划卡片与归档','每次创建或推进都会落一张可点击卡片，进度实时更新，达到 100% 自动归档，也支持日历查看和封面。'],
 ['桌面整理','修复桌面图标长按拖动，并将“约定”放到第二页、TRPG 放到第三页。'],
 ['原有功能保持','不改记忆宫殿，也不改变“时光契约”的个人记录。'],
] as const;
