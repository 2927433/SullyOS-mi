import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.73';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_moments_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.73 · 朋友圈';
export const MI_RELEASE_ITEMS=[
 ['和熟悉的人分享','桌面打开「朋友圈」，点相机发文字或照片，选好谁可以看。点封面可以换图，点头像可以翻看个人动态。'],
 ['各自的朋友圈','你可以在首页看大家的近况。每位角色只看到自己圈里的互动。私聊顶部点头像或姓名，也能直接去 TA 的朋友圈。'],
 ['按自己的节奏更新','在朋友圈设置里为角色选择独立的 API 方案，勾选想加入的 Spark 好友。默认手动更新，也能分别开启聊天联动或自主更新。'],
] as const;
