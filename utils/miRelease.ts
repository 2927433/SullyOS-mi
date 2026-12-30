import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.86';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_guide_trpg_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.86 · 剧本馆与小店修复';
export const MI_RELEASE_ITEMS=[
 ['剧本馆 · 让世界自己转','恢复原版序章和主持人提示词。队友会参考各自的私聊来接戏，前情提要也会记录彼此关系的变化。旧存档可直接续玩，保留六种玩法和属性骰，不增加 API 请求次数。'],
 ['存钱罐 · 布置后厨','空房里可以直接点「布置后厨」，免费摆放家具或上传全屋贴图。修复连点解锁和重复点当前房型可能多扣 AP 的问题。'],
 ['等一下，负好感开局？','新开一局反向攻略，看看 TA 怎么接旁白的戏。交卷后就能读到 TA 选之前的内心 OS，再看猜中或猜错时的反应。'],
 ['这声称呼只留给你','进入「攻略本 → 右上角齿轮 → 角色专属设置」，选好角色，填写「TA 怎么称呼你」并保存。留空沿用平时的称呼。平行初遇和修罗场不带入这个设置。'],
 ['上次猜错了，这次呢','TA 知道初始好感，交卷前看不到各选项分值。点选项亲手给分，下一局 TA 还能回想自己上次错在哪。随机预填分不代表你的偏好。'],
 ['六种玩法，各有各的戏','双向攻略轮流出题，默契挑战独立作答，恋爱模拟器跟着你的选择往下演。旧存档可以继续玩，原有独立 API 和文风预设继续生效，不增加请求次数。'],
] as const;
