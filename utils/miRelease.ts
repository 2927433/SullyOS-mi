import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.67';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_journal_squirrel_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.67 · 小松鼠的秘密手记';
export const MI_RELEASE_ITEMS=[
 ['今天，TA 写了什么？','「交换日记」打开就是 TA 的手记。翻开小松鼠守着的布面本，看看最近一页。右边的书架可以换人，想给 TA 写信时点「交换日记」。'],
 ['每个人都有自己的节奏','修复了自动写作没有启动的问题。旧开关暂按手动处理。请先在右上角选好独立 API 方案，再为每个角色选手动、每日一篇或有感而写。'],
 ['有些日子可以留白','有感而写只在本机判断。到 TA 当地收尾时间，结合当天的对话、计划打卡和重要记忆决定是否落笔。错过几天，下次解锁只检查最近一个收尾日。'],
 ['写出自己的口吻','「预设 → 日记」可以给所有角色或某一个人加上文风偏好，手记和交换回页都能用。手记原文和译文一次写好，手记和阅读状态都不会同步到私聊。'],
 ['把喜欢的那页夹起来','点日历补写过去的一天，也能按日期和正文搜索。书签、原文或译文的阅读偏好都会留在本机，往年的今天也能翻到。'],
] as const;
