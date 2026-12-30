import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.72';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_penMemory_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.72 · 让故事成为回忆';
export const MI_RELEASE_ITEMS=[
 ['留住喜欢的片段','打开笔友会的小剧场或平行世界，读到文末，点「让故事成为回忆」。选好角色和发生日期，可以用全文，也可以只勾几段。'],
 ['先读一遍，再交给 TA','沿用记忆宫殿的副 API 和日常整理规则。预览里可以改写或删掉某条，只有点「确认写入」才会记到这位角色的记忆宫殿和神经链接。'],
 ['往后还可以改','回到同一篇故事的「管理回忆」，可以修改日期和内容，也可以单独撤回某位角色的回忆。原作、已有聊天和其他角色的记忆都会保留。'],
] as const;
