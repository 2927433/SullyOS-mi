import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.77';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_meow_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.77 · 布偶猫陪你记账';
export const MI_RELEASE_ITEMS=[
 ['喵喵记账','在存钱罐写下「水果捞 18」，确认后就能入账。每位搭子可以单独选择安静记账、偶尔聊聊或每笔回应。独立 API 和写作预设都在右上角。'],
 ['偷偷花钱','记账时可以对指定角色隐藏这笔钱。自己的账单照常统计，TA 之后看到的支出摘要、点评和月末留言会跳过这笔。'],
 ['一张小票只记一次','吃咩里记自己的餐点、买吗里标记买了，都能顺手记账。改价跟着原记录走，想听感想再点「听听 TA 说」。'],
 ['月末翻翻账本','看看这个月花在奶茶和水果捞上的钱，选一位搭子写下月末留言。心愿罐能存入和取出，攒到新进度还能收一封寄语。'],
 ['小店有客来','在来访簿里选人，或等一次偶遇。来访成功花费 40 AP，是否记到私聊由你决定。'],
] as const;
