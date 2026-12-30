import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.87';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_kin_moments_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.87 · 亲友圈与朋友圈双向联动';
export const MI_RELEASE_ITEMS=[
 ['想和 TA 身边的人聊两句？','在「神经链接 → 角色详情 → 亲友圈」打开名册，手动添加，或从 ins 好友和通讯录挑选姓名。每个角色都有独立的圈子，同名亲友与正式角色不共享私信和记忆。'],
 ['先选方案，再寄出第一封信','在亲友圈右上角选择独立 API，也能去「预设」调整说话风格。每次私信只请求一次，回复、值得记住的事和捎话建议一起返回。'],
 ['这件事，谁知道？','长按私聊文字，选「记到亲友圈」，改好内容再勾选知情人。约定、亲历和听说分开记。只有你确认的转告摘要才会带回主角色聊天，撤回后不再带入。'],
 ['想经常见面了','在亲友档案里可以升级为新的正式角色，带上 TA 的档案和个人记忆。已有的同名角色保持原样。'],
 ['刚发的朋友圈，TA 也能聊','保留原有聊天联动。开启「私聊时想起朋友圈」后，TA 可以聊起近期可见的动态，或想起自己赞过、评论过的内容。回想不额外调用 API，可按角色关闭。'],
 ['只想发给一个圈子','发表时点「谁可以看 → 部分可见」，只勾选目标角色。该角色在朋友圈设置中勾选的圈内好友也能看到。'],
] as const;
