import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.44';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.44 · NAI 生图移动端滚动修复';
export const MI_RELEASE_ITEMS=[
 ['移动端滚动修复','NAI 生图工作区在手机上可以正常上下滑动，键盘弹出时也不会锁住内容区域。'],
 ['滚动区域稳定','明确设置内容区高度、纵向触摸手势和 iOS 惯性滚动，长参数表单可以继续下滑。'],
 ['原有功能保持','不改 PNG 解析、画师组合、随机 Seed 和记忆宫殿数据。'],
] as const;
