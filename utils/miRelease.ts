import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.60';
// A new deployment can share the product version, so receipt follows the actual build.
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_meal_recall_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.60 · 吃咩的饮食回忆与水果篮';
export const MI_RELEASE_ITEMS=[
 ['昨晚吃了什么？','私聊问起昨天、前天、最近几天或某个日期的饮食，TA 会按需翻看本机食记，包括补记的餐点。沿用各自的餐桌可见设置，回忆不额外调用 API。'],
 ['多了三种好味道','你的餐桌和 TA 的餐桌都加了水果、甜品和轻食。使用自部署的主动消息 2.0 后台记餐时，请同步更新 Worker。'],
 ['这个月的水果篮','在「月度食记」里看看你和 TA 各自吃了几次水果、最爱哪一种。点一下就能翻回那条记录。'],
 ['以前的水果捞也在','打开吃咩右上角的「餐桌设置」→「整理旧分类」，从自己的零食里勾选要改的记录。想放进水果篮就选「水果」。确认后只改分类，时间、照片、备注和收藏都保留。'],
] as const;
