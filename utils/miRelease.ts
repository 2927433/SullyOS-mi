import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.85';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_press_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.85 · 跨世界报社开张啦';
export const MI_RELEASE_ITEMS=[
 ['给 TA 办一份报纸','打开「热点 → 角色报社 → 分社设置」，为每位角色单独给报纸取名、写公开背景、选独立 API。今天读《哥谭日报》，明天也可以翻翻《纽约日报》。'],
 ['和 TA 一起上热搜','开启同框后，路人偶遇也有机会成为头条。每次手动出稿只请求一次模型。请在刊登前核对身份和知情范围，取消勾选就能拿掉不合适的稿件。'],
 ['谁能看到这期头条','私聊、ins 和朋友圈可以分别开启。刊登后的 24 小时内，最新一期前 3 条标题可随原有对话或动态生成自然出现。过刊可撤回，已发出的消息和帖子会保留。'],
 ['现实热榜与国际窗口','原有订阅保留，还可以指定接收现实热榜的角色。国际窗口新增 Bluesky、Mastodon、DEV 和 Stack Overflow。X 和 Instagram 可直达原站，站内查询另需授权。'],
] as const;
