import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.56';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_character_plan_life_sync_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.56 · 角色计划联动';
export const MI_RELEASE_ITEMS=[
 ['角色自己的计划','计划本按角色独立保存，聊天中注入轻量的生活规则与当前计划摘要。'],
 ['聊天联动','涉及角色自身安排的聊天会在本地启用计划工具，支持创建、修改、打卡、结束和恢复。'],
 ['日程联动','角色当天的计划日程会作为摘要进入日程上下文，与原有日程一起读取，不复制数据。'],
 ['边界保持','用户日程仍由时光契约管理，记忆宫殿保持不变。'],
] as const;
