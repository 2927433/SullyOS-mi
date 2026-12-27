import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.36';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.36 · 解梦收藏';
export const MI_RELEASE_ITEMS=[
 ['收藏解梦','解梦结果可以收藏到本机，保留梦境原文、解读角色和完整笔记。'],
 ['历史恢复','从解梦收藏中重新打开后，可以继续查看、分享或再次整理。'],
 ['本机保存','最多保留最近 30 条解梦记录，不上传到 GitHub 或云端。'],
] as const;
