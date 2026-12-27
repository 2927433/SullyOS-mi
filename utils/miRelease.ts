import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.41';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.41 · NAI 与 GPT 生图分离';
export const MI_RELEASE_ITEMS=[
 ['生图入口分离','NAI 生图和 GPT 生图在设置页与聊天加号中分别进入、分别配置，不再共用一个切换入口。'],
 ['NAI 原始 PNG 一键导入','读取原始 PNG 的 Comment、模型、Seed、尺寸、采样、负面词和提示词，并填入 NAI 生图表单。'],
 ['本机元数据解析','NAI 图片元数据只在本机解析，不上传图片，不修改已有聊天、相册和记忆宫殿数据。'],
] as const;
