import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.45';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.45 · NAI 旧参数兼容修复';
export const MI_RELEASE_ITEMS=[
 ['旧参数自动清理','自动移除旧版本 PNG 导入时保存的 extra_passthrough_testing 字段，解决 NAI HTTP 400。'],
 ['发送前双重保护','读取配置和正式生成前都会清理 NAI 不接受的内部测试字段，不需要重新导入图片。'],
 ['原有功能保持','不改画师组合、随机 Seed、移动端滚动和记忆宫殿数据。'],
] as const;
