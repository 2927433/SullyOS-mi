import type { SocialPost } from '../types';

// Skip our own writing, handles, hashtags and emoji-only captions. Kana and
// Hangul matter even in an otherwise mostly Han sentence.
export function needsSparkTranslation(item: Pick<SocialPost, 'content' | 'translation' | 'authorType'>) {
    if (item.authorType === 'user' || item.translation?.trim()) return false;
    const source = (item.content || '').replace(/(?:https?:\/\/\S+|[@#][\p{L}\p{N}_.-]+)/gu, '');
    if (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(source)) return true;
    const letters = source.match(/\p{L}/gu) || [];
    const han = source.match(/\p{Script=Han}/gu)?.length || 0;
    return letters.length > 0 && (han === 0 || letters.length - han > Math.max(4, han));
}
