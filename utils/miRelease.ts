import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.76';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_moments_home_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.76 · 找到同一个世界的人';
export const MI_RELEASE_ITEMS=[
 ['朋友圈搬到首页','默认桌面上，朋友圈和存钱罐互换了位置。第一页右下角就能打开朋友圈，存钱罐移到了第四页。长按图标仍可调整顺序。'],
 ['从原作里找人','在 ins 设置的「社交圈」里，每个角色可单独选仅本地设定、原作补全或联网补全。联网前可改作品、版本和检索范围，点「搜索并提取」才查询 Brave。'],
 ['两份草稿，分开保存','联网结果分为社交圈与世界观，可看来源、改内容、逐项勾选。资料单独追加，保留原设定。在「世界观」还能手动导入世界书。'],
 ['给动态换个画风','ins 和朋友圈都能分别为 NPC 与其他配图、角色自拍选择画师组合。在有配图描述的照片上点「重画」，新图回来再换掉原图。朋友圈可在设置里开启按需配图。'],
 ['外文和中文一起看','外文动态、评论和回复随原文一起请求中文，拿到译文就直接展开。缺译的旧帖可以在查看新回应时一起补译。'],
] as const;
