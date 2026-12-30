import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.75';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_ins_world_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.75 · ins 的世界与社交圈';
export const MI_RELEASE_ITEMS=[
 ['各自的世界','在 ins 设置里打开「世界观」，可以为当前角色补充时间线、公开身份和互动规则。留空会沿用角色设定和已挂载的世界书，敏感代号可放进本机屏蔽词。'],
 ['谁在 TA 的社交圈里','进入「社交圈」提取亲友。每个角色都能单独开启「允许原作补全」，原作建议默认不勾选。核对后点「确认加入」，再点「保存」才写入名单。'],
 ['谁知道多少','点朋友的名字设置分组和知情范围，家庭、同事、队友之外也能自定义分组。旧名单会保留，原有朋友默认只了解公开内容。'],
 ['聊到一起的人','刷新时会根据动态话题、亲疏和最近的互动挑选朋友，也留出偶遇的机会。原作补全与提取共用一次请求，挑选人选在本机完成。'],
] as const;
