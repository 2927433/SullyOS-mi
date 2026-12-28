import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.55';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.55 · 监控文字清理修复';
export const MI_RELEASE_ITEMS=[
 ['文字显示','清理模型返回的转义换行符，监控卡片不再显示裸露的“\\n”。'],
 ['回放状态','已分享的监控卡片继续保留在私聊记录中，未分享的本地回放仍可删除。'],
 ['原有功能保持','监控回放、察觉设定和用户发送身份保持不变。'],
] as const;