import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.35';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.35 · 更新塔罗牌堆封面';
export const MI_RELEASE_ITEMS=[
 ['更新牌堆封面','更换为新的猫咪星月牌堆封面，默认牌背显示更统一。'],
 ['移除旧封面','默认资源已替换为新图片，旧牌堆封面不再随项目提供。'],
 ['保留自定义牌面','已保存的自定义牌面设置继续保留，不影响 22 张大阿尔卡那。'],
] as const;
