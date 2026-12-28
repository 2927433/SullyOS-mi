import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.55';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_monitor_jsx_literal_cleanup_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.55 · 监控显示修复';
export const MI_RELEASE_ITEMS=[
 ['问题根因','监控卡片组件源码里残留了两个固定的字面量“\\n”，它们与监控描述数据无关，所以之前的数据清洗无法消除。'],
 ['问题修复','已移除组件源码中的字面量“\\n”，同时保留生成、回放和聊天卡片的数据清洗。'],
 ['版本规则','这是 bug 修复，产品版本号保持 km1.55 不变。'],
 ['原有功能保持','删除回放、监控回放和察觉设定保持不变。'],
] as const;
