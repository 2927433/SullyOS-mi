/** 攻略本的单人偏好观察仅走本地关键词检索，不交给自动向量化与门牌整理。 */
const prefix = 'guidebook_insight:';

export const guideInsightId = (charId: string, sessionId: string): string =>
    prefix + encodeURIComponent(charId) + ':' + encodeURIComponent(sessionId);

export const isGuideInsight = (id: string): boolean => typeof id === 'string' && id.startsWith(prefix);
