import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.54';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.54 · 监控回放与察觉设定';
export const MI_RELEASE_ITEMS=[
 ['回放确认','抓拍完成后先进入“监控回放”弹窗，可选择保留或不保留，未分享的回放支持删除。'],
 ['角色察觉','每个角色可以设置自动判断、不会察觉或一定察觉，察觉后还能选择主动发私聊。'],
 ['分享身份','监控互动卡片由用户发送到私聊，角色收到后再继续回应。'],
 ['原有功能保持','监控图片仍保存在本机回放，不改记忆宫殿及其他应用。'],
] as const;