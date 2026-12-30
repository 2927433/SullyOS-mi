import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.80';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_nest_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.80 · 小小窝，窗边留着灯';
export const MI_RELEASE_ITEMS=[
 ['公寓门牌','按住户当地的时间和日程显示近况。原来的装修、家园和 3D 拜访都还在。'],
 ['桌上的生活','翻翻 TA 的计划、餐桌、交换日记和随笔。送给 TA 的拾集实物签收后，还可以摆进房间。'],
 ['偷偷来过','日程确认 TA 外出时，可以留便签、放水果捞、整理书桌或把咖啡换成牛奶。回家后 TA 未必会发现。'],
 ['悄悄联系','每位住户的「发现后可以主动私聊」默认关闭。留痕前可单独开启。判断随小屋更新准备，回家时在本机揭晓。'],
 ['梦境剧场','给梦留个意象，听听偶尔的梦呓，也能按关键词找回喜欢的梦、收藏梦的残页。'],
 ['小屋设置','小屋和梦境分别选择独立 API 和预设。只有手动更新小屋或开启新梦时才请求，留痕、查看记录和重温旧梦都不另调 API。'],
] as const;
