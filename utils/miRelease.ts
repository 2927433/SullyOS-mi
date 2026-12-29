import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.64';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_plan_goals_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.64 · TA 想做的下一件事';
export const MI_RELEASE_ITEMS=[
 ['让 TA 自己写下目标','在「计划」里选好角色，点「自主生活」→「后台自主推进」，就能打开「允许自主制定计划」。每个角色单独设置，默认关闭。'],
 ['有了打算才动笔','TA 会结合自己的设定、已过的日程、近期可见的私聊和记忆来想一想。可以为你准备惊喜，也可以暂时没有新目标。'],
 ['从第一步开始','有明确的长期目标才会写进手帐，每次最多一项，从 0% 开始。有进展再打卡，原有聊天和日程联动照常。'],
 ['共用一次回顾','开启后，手帐空着也会回顾。新目标和旧计划进展共用所选独立 API，每位角色每天最多一次。重开小手机最多补看昨天，也算当天一次。'],
] as const;
