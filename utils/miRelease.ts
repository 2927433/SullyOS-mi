import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.24';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.24 · 拾集 API 预设与模型自动选择';
export const MI_RELEASE_ITEMS=[
 ['数据库保护','检测本机 IndexedDB 被浏览器清空或损坏的情况，先展示恢复提示，避免空白数据覆盖旧备份。'],
 ['备份恢复','系统备份生成后即使关闭分享面板也会保留完成状态，并继续使用现有的分片导出与导入流程。'],
 ['健康生活记录','健康页保留快捷指令接收器，同时加入用药记录、疗程和未打卡顺延的日程提示。'],
 ['历史图片预算','聊天、通话、陪伴触摸和见面历史超过请求预算时压缩较早图片，最近一轮保持完整。'],
 ['收藏联合搜索','聊天和语音收藏支持联合搜索、语音原文与译文匹配，并可按角色筛选。'],
 ['悬浮球外观','支持自定义悬浮球底色和图片，样式仅保存在本机。'],
 ['空间管家','扫描并清理未收藏的本机相册图片，同时保护收藏与聊天关联记录。'],
 ['群聊对齐','保留 km 已有的群聊图片、语音、流式回复和历史图片预算链路。'],
 ['拾集 API 设置','独立文本 API 可以直接选择已保存预设，或填写地址和 Key 后读取模型列表，再从下拉框选择模型。'],
 ['二改稳定性','保留 km 现有的多图发送、健康数据结构与本地存储路径，不合并 MagicOS 的独立改动。'],
] as const;
