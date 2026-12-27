import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.43';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.43 · NAI PNG 请求兼容修复';
export const MI_RELEASE_ITEMS=[
 ['NAI PNG 生成修复','导入 PNG 时移除 NAI 不接受的内部测试字段，避免生成请求被 HTTP 400 拒绝。'],
 ['随机 Seed','PNG 导入后不沿用原图固定 Seed，界面恢复为 -1（随机），每次生成都能得到新的随机种子。'],
 ['画师组合继续可用','PNG 解析出的正面和负面提示词仍会保存为本机画师组合，不上传图片，不修改聊天、相册和记忆宫殿数据。'],
] as const;
