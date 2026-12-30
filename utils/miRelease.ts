import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.70';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_otter_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.70 · 小水獭的自习室';
export const MI_RELEASE_ITEMS=[
 ['来窗边坐坐','选个时长，或让时间从零开始。可以自己计时，也可以请 TA 陪你。每位同桌都能单独选择安静陪伴、偶尔聊聊或轻轻督促。'],
 ['想学什么，随时开课','私人课堂有碎片学习、系统学习、情景模拟、自由答疑和 PDF 教材。选好同桌后，可以把原来的课程和试卷放进对应的书架。'],
 ['和 TA 一起学','打开「一起学」，同一门课里能看见两个人各自的进度和 TA 留下的随记。聊起学习时，TA 也能想起你们共同度过的时光。'],
 ['把喜欢的那一句收起来','生词、知识点和错题都能翻卡复习。打开成长手帐，看看这个月专注了多久、谁陪你坐得最久。'],
 ['设置好再出发','陪伴和教学各自选择系统里保存的 API 方案，也可以共用一套。独自计时、翻看旧课和本地复习无需请求。'],
] as const;
