import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.82';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_light_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.82 · 桌面轻量化与数据保护';
export const MI_RELEASE_ITEMS=[
 ['桌面轻量化','解锁后，桌面空闲时只预加载聊天、角色页和最近使用的最多两个轻量应用。锁屏、离线或省流量时跳过预加载。'],
 ['按需打开','聊天装扮和 PDF 解析用到时再加载。其他应用仍可像以前一样点开。'],
 ['角色生活','吃咩减少重复读取，同一时区的时间换算复用格式器。计划、饮食、日记等原有开关和触发频率不变。'],
 ['小小窝','修复部分旧版自定义家具迁移后消失的问题。迁移成功后再清理旧副本，读取或保存失败时可重试。'],
 ['隐私与浏览','减少默认诊断日志中的聊天与记忆内容。浏览器搜索摘要仅保留文字和加粗效果。'],
] as const;
