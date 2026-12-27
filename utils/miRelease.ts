import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.46';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.46 · V4.5 Full 四组 Vibe 适配';
export const MI_RELEASE_ITEMS=[
 ['V4.5 Full 四组 Vibe','一个 Vibe 组合可完整保存并应用 1–4 个 Vibe，四个 Vibe 会一起进入当前角色或独立生图资料。'],
 ['编码键兼容','兼容 v4-5-full、v45full、v4_5_full、v4.5-full 等 V4.5 Full 编码键，统一识别为官方模型 ID。'],
 ['原有功能保持','V5 仍不启用 Vibe Transfer，PNG 导入、画师组合、移动端滚动和记忆宫殿不受影响。'],
] as const;
