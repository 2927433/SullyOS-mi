import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.31';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.31 · 塔罗互动卡片';
export const MI_RELEASE_ITEMS=[
 ['塔罗互动卡片','分享塔罗结果时会生成星梦集模块卡片，不再显示成一条普通的用户输入。'],
 ['角色可理解互动','聊天上下文会把塔罗分享标记为真实的星梦集互动，角色可以自然回应、联想和继续追问。'],
 ['保留完整内容','卡片和聊天上下文都会保留问题、牌面与解读笔记。'],
] as const;
