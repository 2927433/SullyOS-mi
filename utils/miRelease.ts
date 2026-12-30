import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.81';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_desktop_links_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.81 · 桌面整理与记忆宫殿修复';
export const MI_RELEASE_ITEMS=[
 ['记忆宫殿','修复「一键优化」漏掉记忆关联分数整理的问题。保留记忆原文和所有关联，恢复旧备份时保留原始分数。'],
 ['桌面扩容','常规桌面保留前两页的小组件布局。从第三页开始，根据可用空间自动排列，每页最多五行。'],
 ['桌面密度','在「外观 → 系统主题 → 桌面密度」里，可以选自动或每页最多 2 至 5 行。第三页有贴纸时，自动模式会为装饰留出空间。'],
 ['新建文件夹','长按桌面图标，点「新建文件夹」，选好应用、写下名字。可以上传本地图片做封面，也可以直接用应用图标预览。'],
 ['随心整理','打开文件夹，点右上角的笔就能改名、换封面、增减应用或调整顺序。解散后应用会回到桌面。长按拖到屏幕边缘可以跨页换位。'],
 ['常用位置','第二页的拾集和自习室交换了位置。只调整一次，之后可以自由移动。'],
] as const;
