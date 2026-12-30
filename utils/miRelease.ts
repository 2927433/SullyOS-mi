import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.88';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_kin_social_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.88 · 亲友圈的共同回忆';
export const MI_RELEASE_ITEMS=[
 ['先认一认朋友','在「神经链接 → 角色详情 → 亲友圈」选一位亲友，打开「共同回忆」。朋友圈和 ins 分别选择好友、确认关联。以前添加的亲友也要确认，同名不会自动合并。'],
 ['还记得那次打赌吗？','聊到相关话题，亲友能想起自己参与过的帖子和当时的互动。下次在同一平台碰到相似话题，朋友们也可以接着上次的玩笑聊。'],
 ['想留住的，点一下书签','平时按话题回想近 30 天的互动。收藏后更早的互动也可以想起。可查看来源、暂停或恢复回想。原帖删除、过期或不可见后，收藏也不能继续调取。'],
 ['想让 TA 在评论里关心你','从亲友的「记忆」里另写一句可以公开的「社交提示」，预览确认后才会用。随时可撤回，改绑、解绑或修改原记忆也会撤回。私信原文不会自动公开。'],
 ['各自的朋友圈，各自的故事','正式角色私聊也能聊起 ins 主账号参与的公开互动。匿名小号不参与回想，朋友圈和 ins 设置里都能按角色关闭私聊回想。检索在本机完成，不额外调用 API。'],
] as const;
