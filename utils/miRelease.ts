import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.83';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_guidebook_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.83 · 攻略本，今天换你来攻略我！';
export const MI_RELEASE_ITEMS=[
 ['小暹罗的游戏厅','挑一张卡带，试试反向攻略、双向攻略、默契挑战、恋爱模拟器、平行初遇或恋爱修罗场。'],
 ['偷偷打分','反向攻略里，点选项就能改分。TA 交卷前看不到本轮分数，揭晓后还能翻看 TA 的内心独白。'],
 ['TA 的秘密笔记','在右上角的游戏设置里，可以为每个角色分别开启「主动邀请我玩」和「偷偷研究怎么攻略我」。两项默认关闭，复用私聊或单人结算，不额外发起请求。'],
 ['攻略档案与图鉴','翻看 TA 的复盘，收集隐藏成就和不同结局。单人游戏中的偏好发现，只有经你确认才会写入对应角色的记忆宫殿。'],
 ['第一次玩','先在游戏设置里选择可信的独立 API，可搭配通用和角色专属预设。普通单人局会将角色设定、近期私聊片段和相关记忆发给所选 API。平行初遇和多人局不带入私聊与记忆。'],
] as const;
