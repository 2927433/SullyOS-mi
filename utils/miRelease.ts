import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.79';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_stellar_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.79 · 星测，搬去独立的观星台';
export const MI_RELEASE_ITEMS=[
 ['桌面见','星梦集保留塔罗和解梦馆。星测有了独立入口，继续使用原有生日和仍在本机的星测记录。'],
 ['今日星笺','先在右上角选择独立 API 和星测预设，拆开今天的星笺。重读时不再请求。'],
 ['我的星盘','按出生资料在本机排盘。只记得月日也能建档，资料不足的星位会留空。'],
 ['双人合盘','六个相处话题，搭配彼此的星位和相处片段。星座小测试可以选题，也可以自己出题。'],
 ['星光收藏册','按日期、角色和类型回看，收藏喜欢的解读。只有你确认分享后，才会从你这边发出卡片。'],
 ['TA 偷偷测','在「TA 的观星记录」里为角色单独开启。TA 偶尔会在私聊时悄悄写一封手记，不额外调用 API。'],
] as const;
