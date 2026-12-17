import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.22';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.22 · 多图发送与健康同步';
export const MI_RELEASE_ITEMS=[
 ['多图相册','聊天相册一次最多选择 10 张图片，确认后按顺序逐张发送，沿用当前项目的压缩和本地存储流程。'],
 ['健康同步','个人档案的健康页恢复快捷指令导入入口，可接收 Apple 健康数据并保存睡眠记录。'],
 ['二改稳定性','保留本项目现有的健康快捷指令接收器和聊天数据结构，减少上游大范围改动对二改功能的影响。'],
] as const;
