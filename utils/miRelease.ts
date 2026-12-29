import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.58';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_meals_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.58 · 吃咩';
export const MI_RELEASE_ITEMS=[
 ['今天吃点咩？','桌面第二页新增「吃咩」。随手记下餐点、时间和照片，在饮食日历翻看往日记录。奶茶小记会统计本周、本月杯数和本月最爱。'],
 ['各自的餐桌','每位角色都有自己的餐桌，按当地时间记录已经吃过的东西。可分别选择手动、聊天时记录或自主记录。关页后继续记录需更新主动消息 2.0 后端并启用推送订阅。'],
 ['惦记我','角色默认能在私聊里看见你今天的餐点。可逐人调整可见性，单独开启惦记、分享和配图，设置每日上限与免打扰时段。'],
 ['独立模型','在吃咩右上角选择系统已保存的 API 方案。没选方案也能记自己的餐点，角色记录只使用选定的独立方案。'],
] as const;
