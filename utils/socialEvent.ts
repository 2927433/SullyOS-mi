/** A display-safe view of one post for one participant. Never persist the text as a second copy. */
export type SocialSource = 'moments' | 'ins';
export interface SocialEvent {
    source: SocialSource;
    postId: string;
    /** Public display name at this source, which may differ from the private contact's nickname. */
    participant: string;
    at: number;
    action: 'post' | 'comment' | 'like';
    /** Public text of the post, with an attribution safe for the viewer. */
    text: string;
    /** Attributed lines, including any relevant reply targets. */
    lines: string[];
}
export interface SocialFriend { id: string; name: string }

const labels = { moments: '朋友圈', ins: 'ins' };
const actions = { post: '发布', comment: '评论', like: '点赞' };

const generic = /今天|昨天|明天|最近|刚刚|刚才|现在|那个|这个|什么|为什么|怎么|是不是|有没有|我们|你们|他们|你还|好像|真的|喜欢|记得|一起|感觉|还是|可以|要不要|你好|晚安|早安|谢谢|哈哈|好呀|朋友圈|发圈|动态|那条|这条|帖子|点赞|评论|回复|留言|当时|可见|后续|未确认看过|用户|你说|我说|说的|一下|instagram|ins\b/gi;
export function socialTerms(query: string) {
    const terms = new Set<string>();
    const clean = query.slice(-512).normalize('NFKC').toLowerCase().replace(generic, ' ');
    for (const word of clean.match(/[a-z0-9]{3,}|[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]{2,}/gu) || []) {
        if (/^[a-z0-9]/.test(word)) terms.add(word);
        else for (let i = 1; i < word.length; i++) terms.add(word.slice(i - 1, i + 1));
    }
    return [...terms].filter(k =>
        !/^(?:the|today|your|you|for|this|that|did|was|what|about|and|why|with|have|from|hello|remember|post|like|comment)$/.test(k));
}

export function relevance(words: string[], value: string) {
    const text = value.normalize('NFKC').toLowerCase();
    return words.reduce((score, term) => score + Number(text.includes(term)), 0);
}

// Keep complete attributions. Prefer the participant's own action and the
// relevant exchange to unrelated replies on a busy thread.
export function shortEvent(e: SocialEvent, words: string[], limit = 180) {
    const lines = e.lines.map((text,i) => ({text,i,
        score: relevance(words, text) * 2 + Number(!/^(当时可见|后续)/.test(text))}));
    const selected = new Map<number, string>();
    let left = limit;
    for (const line of lines.sort((a,b) => b.score - a.score || b.i - a.i)) {
        if (left < 24) break;
        // Truncate the lowest priority line first, keeping the speaker attached.
        const piece = line.text.length > left ? line.text.slice(0, left - 1) + '…' : line.text;
        if (piece.endsWith('…') && !piece.includes('：')) continue;
        selected.set(line.i, piece);
        left -= piece.length + 1;
    }
    const excerpt = [...selected].sort(([a],[b]) => a - b).map(([,s]) => s).join('\n');
    const action = labels[e.source] + ' · 本人' + actions[e.action] + '（署名' + e.participant + '）';
    return [action, e.text.slice(0,90), excerpt].filter(Boolean).join('\n');
}
