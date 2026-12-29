import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.61';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_meal_habits_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.61 · 吃咩的饮食习惯';
export const MI_RELEASE_ITEMS=[
 ['这个月最爱哪一口','私聊时，TA 能看到你本周和本月的奶茶杯数、本月吃水果的次数。只多提一种常吃或常喝的，单次或并列就略过。记在水果、甜品和零食里的水果捞也能合起来算。'],
 ['午饭吃得晚吗？','TA 能看到近七天记了几次午餐，其中几次晚于下午三点。没记下的日子不算漏餐，聊不聊由 TA 按性格和话题决定。'],
 ['跟谁分享，由你选','在吃咩的「餐桌设置」里，为每个角色单独开关「看见我的餐桌」。习惯在本机统计，私聊只多一行摘要，不额外调用 API。'],
] as const;
