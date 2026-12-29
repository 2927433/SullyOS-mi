import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.68';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_shiji_corner_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.68 · 拾集的街角小店';
export const MI_RELEASE_ITEMS=[
 ['小狗店长开张啦','橱窗里有手绘小物，外卖页有热饭和甜点。换个人，货架、礼袋、餐袋和心愿单也会一起换。原有购物袋留在「我自己」，旧餐袋可以选人转入。'],
 ['悄悄记住这句话','长按私聊文字，点「拾集 · 记进想送 TA」。喜欢的商品可以点爱心，点开写下收藏理由。只有随单小卡会跟着订单分享。'],
 ['今天挑点什么','右上角齿轮里选择拾集独立 API 方案。搜索或换一批才会请求一次，参考 TA 的人设、记忆和日程，点餐还会看看 TA 今天吃过什么。没有方案也可以逛现货。'],
 ['你也可能收到一个包裹','在小店设置里为喜欢的角色打开「允许 TA 主动送礼」。默认关闭。TA 会在私聊中自己决定是否寄件礼物或点份外卖，不单独请求模型。'],
 ['把小票收进夹子','可以选包装、写小卡、请人代付。TA 明确签收、答应或婉拒代付后，小票会跟着更新。明确吃过的外卖才会记进 TA 的餐桌。小票夹支持搜索、筛选和再次装袋。'],
] as const;
