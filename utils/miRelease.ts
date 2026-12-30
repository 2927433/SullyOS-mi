import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.78';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_trpg_ins_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.78 · 今晚，一起翻开剧本';
export const MI_RELEASE_ITEMS=[
 ['ins 评论接话','回复指定的人，TA 优先接话，其他人可以接着聊。刷新一次可带回多条评论和翻译，过滤冒名代答。'],
 ['剧本馆开场','六种玩法、十九本剧本，试试关外雪夜的《雪驿灯影》。也可以自写剧本，或请 AI 帮你写世界观。'],
 ['随故事换景','古风山水、悬疑卷宗、灵异夜色等七种风格跟随剧本切换，也可以自己选。小浣熊负责看守信箱和存档。'],
 ['画一张封面','点开剧本封面，改好画面描述再画。仅在点绘制时使用已配置的 NAI 或 GPT 生图，读档会沿用原图。'],
 ['这一回合怎么走','点行动卡可以先改再发。开启骰子后，属性加值会参与判定，重新推演保留原骰点。'],
 ['收到一封邀请','在邀请页为每位角色单独开启，TA 可以顺着聊天邀你开场。剧本馆单独选择 API 和预设。'],
] as const;
