import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.63';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_plan_life_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.63 · 小熊手帐里的自主生活';
export const MI_RELEASE_ITEMS=[
 ['每个人都有自己的节奏','打开「计划」，选好角色，点小熊封面下的「自主生活」。默认保留聊天推进，不额外调用 API。'],
 ['日程联动','开启角色的「日程/情绪」后，TA 可以把长期计划排进日程。等关联时段过去，再回顾实际做了什么。'],
 ['后台自主推进','不用特地找 TA 聊天。角色当地晚上 9 点后，即使没有日程也可以回顾。TA 可以休息、推迟或提前完成。有进展才写进手帐，私聊里的旧卡片也会更新。'],
 ['独立方案，按需开启','后两种模式只用你选的系统 API 方案。小手机运行时检查，重新打开最多补看昨天。每位角色每天最多额外判断一次，补看也算一次。'],
] as const;
