import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.66';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_buy_bunny_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.66 · 兔兔盖章所开张啦';
export const MI_RELEASE_ITEMS=[
 ['又心动了呀？','打开「买吗」，把想买的东西、价格和理由写在一张奶油色小票上。没放照片时，兔兔会配一幅商品小画。'],
 ['谁来盖章你来选','每张申请自己选人，打开「多人审批」就能多选。提交前会显示调用次数，每人单独调用一次你选的审批 API，没收到的批注可单独重试。'],
 ['每人一份意见','TA 只参考自己可见的记忆。买吃的时还会看看「吃咩」里相关的记录。点某条批注下的「发送到私聊」，才会把这一份发给 TA。'],
 ['后来买了吗？','在小票上记下买了、再想想或没买，买了还能填实付。小票夹可以按人、月份和意见筛选，收藏喜欢的批注。'],
 ['月末翻翻账单','看看这个月为多少东西心动、花了多少、被劝退几次。同一件申请不管几人审批，金额只计一次。'],
] as const;
