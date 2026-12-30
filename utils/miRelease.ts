import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.74';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_spark_translation_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.74 · ins';
export const MI_RELEASE_ITEMS=[
 ['看懂外语动态','在 ins 动态、限时动态和评论下点「查看翻译」，可以对照原文看中文。旧帖点「看新回应并补译」，刷新评论时会一起补译。'],
 ['Spark 改名为 ins','点顶部名字切换世界。探索话题、关注博主，看看今天又遇到了谁。原来的动态和账号仍在，推荐在本机排序。'],
 ['认出 TA 了吗？','在「设置 → 账号管理」里允许 TA 悄悄开小号。TA 可以自己决定要不要开，不会通知你。发现眼熟的博主，进主页点「猜身份」，确认后才揭晓。'],
 ['换个身份发动态','大小号分别保存关注和收藏。限时动态可以加投票和音乐，24 小时后去自己的存档翻看。匿名号默认保密，想试探时可以开启掉马，再转发到私聊。'],
 ['决定什么时候刷新','在设置中为每个世界选择独立 API 方案。默认手动刷新、按需配图，也可以选择聊天联动或自主冲浪。没有归属的历史内容收在「旧记录」。'],
] as const;
