import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.69';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_time_pact_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.69 · 小雪豹的时光契约';
export const MI_RELEASE_ITEMS=[
 ['翻开小雪豹的台历','今天、明天和接下来几天的安排都在手边。翻到月历，还能一起看心愿和纪念日。点小雪豹可以换成本机插画，随时恢复默认。'],
 ['谁能记得，由你决定','新日程和心愿默认仅自己可见，也可以选几位角色或让大家各自记得。原有安排保留之前的可见范围。'],
 ['聊天时，顺手记下','长按你发出的私聊文字，选择「记入时光契约」。日期和时间可以在保存前调整，默认只让这位角色记得。'],
 ['请 TA 帮忙记','在设置里为每位角色选择关闭、征求同意或自动记录。默认关闭，开启后随私聊回复判断，不另发请求。待确认的小纸条也会留在「今天」。'],
 ['把心愿和纪念日收好','许愿时可以选陪伴、鼓励或监督。纪念日能换封面、写故事。想读心愿回笺或纪念日寄语时，在设置里选好独立 API 方案，再点名请 TA 写。'],
] as const;
