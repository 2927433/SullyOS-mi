import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.39';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.39 · 角色音乐日推';
export const MI_RELEASE_ITEMS=[
 ['角色音乐日推','音乐 App 新增角色选择入口，会结合角色音乐人格、角色歌单和你分享过的歌曲挑选今日推荐。'],
 ['可播放推荐卡片','支持整组播放、喜欢、跳过、加入角色歌单和发送为聊天里的音乐推荐卡片。'],
 ['本机缓存与记忆隔离','推荐按角色和日期保存在本机，不写入记忆宫殿，也不会自动污染聊天长期记忆。'],
] as const;
