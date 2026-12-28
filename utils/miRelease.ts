import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.55';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_monitor_escape_cleanup_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.55 · 监控转义文字修复';
export const MI_RELEASE_ITEMS=[
 ['问题修复','之前的清洗没有覆盖实际存储的多重转义反斜杠，监控卡片中的裸露“\\n”现在会在生成、回放和聊天卡片三个入口统一清理。'],
 ['版本规则','这是 bug 修复，产品版本号保持 km1.55 不变。'],
 ['原有功能保持','删除回放、监控回放和察觉设定保持不变。'],
] as const;
