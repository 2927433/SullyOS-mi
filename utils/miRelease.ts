import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.34';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.34 · 塔罗牌库补全';
export const MI_RELEASE_ITEMS=[
 ['补全大阿尔卡那','补入缺失的「教皇」，标准 22 张大阿尔卡那现在完整。'],
 ['同步牌面设置','教皇会自动出现在自定义牌面设置中，也会参与抽牌、解读和分享卡片。'],
 ['保持原有牌库','其他 21 张牌和已有自定义牌面数据保持不变。'],
] as const;
