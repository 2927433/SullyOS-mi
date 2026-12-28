import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.57';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_purchase_approval_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.57 · 买吗消费审批';
export const MI_RELEASE_ITEMS=[
 ['发起审批','新增【买吗】，填写商品、价格、购买理由、替代品和最多 4 张图片。'],
 ['角色评审','使用独立 API 读取角色档案、用户印象、相关记忆和记忆宫殿的只读召回，返回同意、不建议或有条件同意。'],
 ['本地保存','审批结果只保存在【买吗】的本机记录里，不自动进入聊天或记忆。'],
 ['主动分享','点击发送到私聊后，审批卡片会作为用户消息发出。'],
] as const;
