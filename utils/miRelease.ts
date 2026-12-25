import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.26';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.26 · 存储可靠性与备份兼容更新';
export const MI_RELEASE_ITEMS=[
 ['数据库写入可靠性','保存、删除和清空操作会等待 IndexedDB 事务真正提交，失败会返回错误，不再把未落盘操作报告为成功。'],
 ['本地设置保护','扩展现有 IndexedDB 镜像保护，关键设置在浏览器清理 localStorage 后可以尝试自动恢复。'],
 ['备份兼容','保留 km 独立的备份与数据库结构，避免直接覆盖二改功能。'],
] as const;
