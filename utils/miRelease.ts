import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.61';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_meal_keyboard_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.61 · 吃咩与私聊小调整';
export const MI_RELEASE_ITEMS=[
 ['记一笔更顺手','在吃咩记餐、记饮品或编辑记录时，输入框会随键盘上移。可以滑动表单，不用收起键盘就能点「保存记录」。'],
 ['常用按钮换到第一页','打开私聊底部的「＋」，第一页就能找到「相册」和「重新生成」。「协同工作」和「角色日推」移到了第二页。'],
] as const;
