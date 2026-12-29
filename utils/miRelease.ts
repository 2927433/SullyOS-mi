import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.65';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_monitor_cat_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.65 · 小猫守着的窗台';
export const MI_RELEASE_ITEMS=[
 ['小猫值班中','打开「监控」，每个房间都放着最近保留的画面。还没拍到的房间，先放一幅家居小画。'],
 ['留住这一秒','取景框会标出 TA 当地的抓拍时刻。点开看大图，喜欢再保留，想分享时再发到聊天。'],
 ['翻翻回放相册','按日期、房间、收藏或察觉状态找照片，也能批量收藏和删除。已收藏、已分享的画面会保留。'],
 ['看见 TA 的日常','镜头会参考当下日程、「计划」里的目标和「吃咩」最近一餐。TA 会不会察觉、察觉后怎么反应，会随性格和当时的状态而变。'],
 ['仍用原来的调用次数','选房、描述、生图提示词和察觉反应共用一次文字请求，再沿用你的生图方案。翻回放、管理收藏都不调用模型。'],
] as const;
