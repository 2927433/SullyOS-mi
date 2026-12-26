import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.32';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.32 · 星梦集牌面美化';
export const MI_RELEASE_ITEMS=[
 ['猫咪图标简化','移除猫咪后面的粉色圆底、边框和阴影，只保留猫咪本身作为图标。'],
 ['自定义塔罗牌面','新增牌堆封面和逐张牌面设置，可以上传自己的牌背封面与塔罗正面图片。'],
 ['本机压缩保存','牌面图片会自动压缩并保存到本机 IndexedDB，只在设置中保存短引用，不上传 GitHub 或云端。'],
] as const;
