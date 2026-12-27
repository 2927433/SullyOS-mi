import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.42';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.42 · NAI PNG 画师组合导入';
export const MI_RELEASE_ITEMS=[
 ['NAI 原始 PNG 一键导入','读取原始 PNG 的 Comment、模型、Seed、尺寸、采样、负面词和提示词。缺少模型字段时使用当前选中的 NAI 模型，避免导入被错误拦截。'],
 ['PNG 转画师组合','导入后自动加入本机画师组合资料库，并打开可编辑的组合内容。可改名、调整提示词，后续在不同角色和聊天中复用。'],
 ['本机元数据解析','NAI 图片元数据只在本机解析，不上传图片，不修改已有聊天、相册和记忆宫殿数据。'],
] as const;
