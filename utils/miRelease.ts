import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.47';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.47 · 生图键盘遮挡修复';
export const MI_RELEASE_ITEMS=[
 ['键盘遮挡修复','手机点击生图参数输入框后，工作区会跟随真实可视高度缩短，底部内容不再被系统键盘盖住。'],
 ['焦点自动定位','输入框获得焦点时自动滚动到键盘上方，长参数表单可以继续编辑。'],
 ['原有功能保持','不改 PNG 导入、画师组合、V4.5 Full Vibe 组合和记忆宫殿。'],
] as const;
