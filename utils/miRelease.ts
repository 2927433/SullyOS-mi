import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.62';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_plan_chat_card_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.62 · 小熊手帐来私聊啦';
export const MI_RELEASE_ITEMS=[
 ['私聊里的手帐卡片','日程卡片会显示写下的日期和时间，长期计划有插画封面和星星进度条。以前发过的卡片也能看到最新进展，点开就能翻到对应的手帐页。'],
 ['翻开 TA 的手帐','小熊在格子纸上陪 TA 写计划。按时间看今天的安排，翻翻正在努力的事。封面可以放自己的照片，也会按内容配上小插画。'],
 ['一页页看见进步','点开长期计划就能读到每次打卡。日历可以翻月，点一天看当天的日程和进展。新打卡按 TA 当地的日期记下。'],
 ['回忆收藏册','完成的计划会盖上 DONE 印章，中途结束的也会留在这里。可以回看起止日期和努力轨迹，也可以恢复进行。原有聊天与日程联动保留，不额外调用 API。'],
] as const;
