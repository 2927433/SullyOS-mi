import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.71';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_pen_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.71 · 小猴子编辑的笔友会';
export const MI_RELEASE_ITEMS=[
 ['给 TA 递张灵感便签','点名请一位作者写给你看，或去平行世界，换一种方式相遇。想留点悬念，就收一封匿名投稿，读完猜猜是谁写的。'],
 ['正文之外的小剧场','贴上指令，让 AI 单独写一篇番外。可以指定出演角色，也可以完全自由创作。番外单独上架，不改原稿，不写入私聊或记忆。'],
 ['给喜欢的作者留个信箱','自由来稿默认关闭。每位角色可单独设置投稿时段和署名方式。选定时段在前台解锁使用时，每人每天最多尝试一次，没灵感就留白。'],
 ['读者来信','可以挑选角色读稿、留下短评。原来的共创手稿仍在我的书架里，打开就能接着写。'],
 ['给故事定个文风','在笔友会右上角选择独立 API 方案。到文风预设里添加全局或角色专属规则，单独勾选笔友会即可。'],
] as const;
