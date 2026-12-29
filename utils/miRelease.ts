import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.59';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_meal_archive_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.59 · 吃咩的小羊食记';
export const MI_RELEASE_ITEMS=[
 ['TA 的昨日餐桌','过了零点也能看昨天的餐点。点「请 TA 补记昨天」补上漏记的餐点，更早的日期可以从饮食日历选择。翻看不调用 API，补记只用吃咩的独立方案。'],
 ['月度食记','翻看这个月常吃的一餐、最晚的一餐和最爱的奶茶。看看你和 TA 哪天吃了同款，点时间就能回到那一餐。'],
 ['美味收藏','点餐点旁的小爱心，收藏你或 TA 的记录。按餐桌、日期和食物查找，收藏的记录和照片都不会被清理。'],
 ['按月归档','最近 30 天之前的记录按月收好，照常在饮食日历查看。默认完整保留所有记录和照片，不自动删除。'],
 ['小羊的储藏室','从吃咩右上角的设置进入。按餐桌查看占用、导出或预览清理范围。也可以单独设置满 90 天的非收藏照片如何保存。'],
] as const;
