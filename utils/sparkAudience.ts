import type { SocialPost } from '../types';
import type { SparkAccount } from './sparkTypes';

// A handful of bilingual cues for the built-in groups. Other groups and
// individual interests match by their own words, without a second model call.
const cues = [
    /家庭|家人|家里|亲戚|家宴|团圆|兄弟|姐妹|父母|哥哥|妹妹|爸妈|\b(?:family|siblings?|parents?|brothers?|sisters?)\b/,
    /同事|上班|下班|加班|公司|办公室|会议|开会|工作|职场|\b(?:colleagues?|coworkers?|office|work(?:place|ing)?|overtime|meetings?|corporate|deadlines?)\b/,
    /队友|队伍|战队|小队|团队|训练|比赛|集训|联赛|\b(?:team(?:mates?)?|squad|training|practice|match|tournament)\b/,
    /朋友|好友|闺蜜|聚会|聚餐|逛街|\b(?:friends?|bestie|hangout|party)\b/,
    /同学|学校|课堂|作业|考试|大学|图书馆|\b(?:classmates?|campus|school|college|university|exam|library)\b/,
];
const stopWords = new Set('the and for this that with was you your have from are not just 的人 一个 今天 这个 我们 他们 真的'.split(' '));
const privateHint = /秘密|保密|私密|真名|马甲|小号|真实身份|代号|惊喜|住址|密码|私聊|secret|password|surprise|https?:|blobref:|data:/i;
const personal = /加班|熬夜|通宵|失眠|生病|不舒服|回家|生日|\b(?:overtime|working late|sick|birthday|insomnia|midnight|all[- ]nighter)\b/;

function terms(value: string) {
    const words = new Set<string>();
    for (const word of value.match(/[a-z0-9]{3,}|[\p{Script=Han}]{2,}/gu) || []) {
        if (/^[a-z0-9]/.test(word)) words.add(word);
        else for (let i=1; i<word.length; i++) words.add(word.slice(i-1, i+1));
    }
    for (const word of stopWords) words.delete(word);
    cues.forEach((cue,i) => { if (cue.test(value)) words.add('topic:' + i); });
    return words;
}

/** Select additional participants only. Ranking never grants knowledge or
 * permission to disclose something, and doesn't modify the confirmed roster. */
export function selectSparkFriends(
    friends: SparkAccount[], posts: SocialPost[], already: Set<string>, followed: string[],
    now: number, slots: number, blocked?: (s:string) => boolean,
): SparkAccount[] {
    const count = Math.max(0, Math.floor(slots));
    if (!count) return [];
    const roster = new Map(friends.filter(a => a.kind === 'friend').map(a => [a.id, a]));
    const pool = [...roster.values()].filter(a => !already.has(a.id));
    if (pool.length <= count) return pool;
    const clean = (s?:string) => !s || privateHint.test(s) || blocked?.(s) ? '' : s.slice(0,500).normalize('NFKC').toLowerCase().trim();
    const world = posts[0]?.sparkScopeCharId;
    const topics = posts.slice(0,8).flatMap((p,i) => {
        if (p.sparkScopeCharId !== world || (p.authorCharId && p.authorCharId !== world) || p.timestamp > now) return [];
        const replies = p.comments.slice(-6).filter(c => (!c.authorCharId || c.authorCharId === world) && (!c.at || c.at <= now));
        const caption = [p.title, p.content, ...p.tags.slice(0,12), ...replies.map(c => c.content)].map(clean).filter(Boolean).join(' ');
        const author = roster.get(p.accountId || '');
        const anonymous = p.anonymous || author?.anonymous;
        const group = !anonymous ? clean(author?.group) : '';
        return [{
            words: terms(caption), group, personal: !anonymous && personal.test(caption), weight: 1 / (1 + i * .45),
            participants: new Set([...(anonymous ? [] : [p.accountId]), ...replies.map(c => c.accountId)]),
            likes: new Set(p.likedBy),
        }];
    });
    const follows = new Set(followed);
    // Rotate the starting point for ties and dedicate one seat to discovery.
    // Shift by one after each full cycle, so a four-hour auto-refresh doesn't
    // always sample the same quarter of a 60-person roster.
    const hour = Math.floor(now / 3_600_000);
    const start = (hour + Math.floor(hour / pool.length)) % pool.length;
    const ranked = [...pool.slice(start), ...pool.slice(0,start)].map(a => {
        const group = clean(a.group);
        const words = terms(group + ' ' + clean(a.note));
        let score = follows.has(a.id) ? .5 : 0;
        for (const topic of topics) {
            let overlap = 0;
            for (const word of words) if (topic.words.has(word)) overlap += word.startsWith('topic:') ? 3 : 1;
            const related = group && group === topic.group ? 2 : 0;
            const engaged = topic.participants.has(a.id) ? 3 : topic.likes.has(a.id) ? 1 : 0;
            const close = topic.personal ? (a.knowledge === 'trusted' ? 2 : a.knowledge === 'close' ? 1.5 : 0) : 0;
            score += (Math.min(6, overlap) + related + engaged + close) * topic.weight;
        }
        return { a, score };
    });
    const surprise = ranked[0].a;
    ranked.sort((a,b) => b.score - a.score);
    const chosen = ranked.slice(0,count).map(row => row.a);
    if (count > 1 && !chosen.includes(surprise)) chosen[count-1] = surprise;
    return chosen;
}
