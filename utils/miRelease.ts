import {BUILD_LABEL,BUILD_TIME_LABEL} from './buildInfo';
export const MI_RELEASE_ID='km1.84';
export const MI_RELEASE_NOTICE_KEY='mi_release_seen_'+MI_RELEASE_ID+'_awards_'+BUILD_LABEL+'_'+BUILD_TIME_LABEL;
export const MI_RELEASE_TITLE='km1.84 · 攻略本，你们的专属奖章';
export const MI_RELEASE_ITEMS=[
 ['专属隐藏成就','原有的 5 枚固定成就都在。遇到意外的默契或只有你们懂的梗，结算时还有机会解锁一枚专属奖章。平常的一局也可以没有。'],
 ['听听 TA 怎么说','新获奖的角色可以在结算卡上留一句感言。专属奖章还会标明获奖回合和缘由，修罗场里也能看出是谁得了奖。'],
 ['回到那一局','打开「攻略本 → 图鉴」，选角色查看奖章。点专属奖章或固定成就下的感言就能回放原局。删除存档会一并移除该局的奖章记录。'],
 ['不额外调用 API','奖章和感言随原有结算一起生成。旧存档照常回放，不会为补发奖章重新请求模型。'],
] as const;
