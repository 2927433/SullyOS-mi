import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.40';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.40 · 音乐日推聊天联动';
export const MI_RELEASE_ITEMS=[
 ['角色音乐日推','音乐 App 新增角色选择入口，会结合角色音乐人格、角色歌单和你分享过的歌曲挑选今日推荐。'],
 ['可播放推荐卡片','支持整组播放、喜欢、跳过、加入角色歌单和发送为聊天里的音乐推荐卡片。'],
 ['聊天触发与卡片互动','可从聊天功能面板或输入“让 ta 挑今天的歌”触发，卡片支持喜欢、跳过和“和 ta 聊聊”。'],
 ['反馈学习与记忆隔离','喜欢和跳过按角色在音乐模块本机学习，影响后续选曲，不写入记忆宫殿，也不改变原有记忆流程。'],
] as const;
