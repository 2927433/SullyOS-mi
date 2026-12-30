import type { SocialPost } from '../types';

export function isSocialChinese(text:string) {
    return /\p{Script=Han}/u.test(text) && !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text.replace(/[@#][\p{L}\p{N}_.-]+/gu,''));
}

export function hasSocialTranslation(text:string, translation?:string) {
    return !!translation && translation.trim() !== text.trim() && isSocialChinese(translation);
}

// Skip our own writing, handles, hashtags and emoji-only captions. Kana and
// Hangul matter even in an otherwise mostly Han sentence.
export function needsSparkTranslation(item: Pick<SocialPost, 'content' | 'translation' | 'authorType'>) {
    if (item.authorType === 'user' || hasSocialTranslation(item.content, item.translation)) return false;
    return needsSocialTranslation(item.content);
}

export function needsSocialTranslation(text: string) {
    const source = (text || '').replace(/(?:https?:\/\/\S+|[@#][\p{L}\p{N}_.-]+)/gu, '');
    if (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(source)) return true;
    const letters = source.match(/\p{L}/gu) || [];
    const han = source.match(/\p{Script=Han}/gu)?.length || 0;
    // Short all-kanji Japanese captions cannot be identified by kana alone.
    // Recognise a few distinctive Japanese forms without flagging shared words.
    if (/[駅図読気戻辺実発楽続浜売転焼毎円昼対帰]/u.test(source)) return true;
    return letters.length > 0 && (han === 0 || letters.length - han > Math.max(4, han));
}
