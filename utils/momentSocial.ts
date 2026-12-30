import { DB } from './db';
import {
    MINE, MOMENTS_CHANGED, circleActors, listMoments, momentsForCircle, readMoment, readMomentSettings,
    type MomentActor, type MomentPost, type MomentSettings,
} from './moments';
import type { SocialEvent, SocialFriend } from './socialEvent';
import { SPARK_CHANGED, readSparkConfig } from './sparkStore';
import { PRESS_CHANGED, readNewsroom } from './worldPressStore';

const hidden = (item: object) => ('hidden' in item && !!item.hidden) || ('deleted' in item && !!item.deleted)
    || ('anonymous' in item && item.anonymous !== false);
const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\p{Cf}\s\p{P}]/gu, '');
const short = (s: string, max: number) => s.trim().replace(/\s+/g, ' ').slice(0, max);
const publicPart = (s: string) => short(s.split(/[（(【\[《〈<「『{｜|/／\\、=：:\r\n@]/u)[0], 32);
const recentAge = 30 * 86400000;

// 私聊按 ID 重读近期互动，单独读取收藏的原帖。打开历史或生成新动态时不复用索引。
type Index = { at: number; revision: string; posts: Map<string, string[]> };
const indexes = new Map<string, Index>();
let epoch = 0;
if (typeof window !== 'undefined') {
    const invalidate = () => { epoch++; indexes.clear(); };
    for (const event of [MOMENTS_CHANGED, SPARK_CHANGED, PRESS_CHANGED]) window.addEventListener(event, invalidate);
}

// 只使用当前圈子的在册成员。旧联系人常把私有代号放在括号里，不能当公开昵称或检索词。
export async function momentSocialScope(ownerId: string, settings: MomentSettings) {
    if (!ownerId || ownerId === MINE || settings.circleId && settings.circleId !== ownerId) return;
    const char = await DB.getCharacter(ownerId);
    if (!char || char.id !== ownerId || !Array.isArray(settings.friends)) return;
    const [{ blocked }, ins, state] = await Promise.all([
        readNewsroom(ownerId), readSparkConfig(ownerId), DB.getAssetRaw('spark:v2:state:' + ownerId) as Promise<unknown>,
    ]);
    const roster = [char, ...(char.sparkFriends || [])];
    const aliases = roster.flatMap(a => [...a.name.matchAll(/[（(【\[]([^）)】\]]+)[）)】\]]/gu)]
        .flatMap(m => m[1].split(/[/／、,，;；|｜]/).map(normalize)).filter(Boolean));
    if (state && typeof state === 'object' && 'secret' in state) {
        const secret = state.secret;
        if (secret && typeof secret === 'object' && 'handle' in secret && typeof secret.handle === 'string')
            aliases.push(normalize(secret.handle));
    }
    for (const account of ins?.accounts || []) if (account.anonymous) aliases.push(normalize(account.handle));
    const unsafe = (s: string) => {
        if (blocked(s) || /代号|真名|本名|隐藏身份|\baka\b/i.test(s)) return true;
        const key = normalize(s);
        return aliases.some(alias => alias && key.includes(alias));
    };
    const names = roster.map(a => normalize(publicPart(a.name)));
    const allowed = new Map<string, SocialFriend>();
    for (const actor of circleActors(char, settings)) {
        const name = publicPart(actor.name);
        const key = normalize(name);
        if (!key || unsafe(name) || /^(用户|我|你)$/.test(name)) continue;
        if (actor.kind === 'friend' && (names.indexOf(key) < 1 || names.indexOf(key) !== names.lastIndexOf(key)
            || hidden(roster[names.indexOf(key)]))) continue;
        allowed.set(actor.id, {id: actor.id, name});
    }
    const label = (a: MomentActor) => {
        if (hidden(a) || (a.circle != null && a.circle !== ownerId)) return '';
        if (a.id === MINE) return a.kind === 'me' && a.circle == null ? '用户' : '';
        if (a.kind !== (a.id === ownerId ? 'character' : 'friend')) return '';
        return allowed.get(a.id)?.name || '';
    };
    return { char, settings, allowed, label, unsafe };
}

export async function momentSocialFriends(ownerId: string): Promise<SocialFriend[]> {
    const scope = await momentSocialScope(ownerId, await readMomentSettings(ownerId));
    return scope ? [...scope.allowed.values()].filter(a => a.id !== ownerId) : [];
}

type Scope = NonNullable<Awaited<ReturnType<typeof momentSocialScope>>>;
type Turn = { order: number; at: number; actor: string; name: string; parent?: Turn; line: string };
type Thread = {
    id: string; at: number; actor: string; author: string; text: string; pictures: number;
    turns: Turn[]; likes: Map<string, {at: number; name: string}>;
};

// 在一个圈内只过滤一次，批量复用。先按当前可见性重建评论树，再根据每个人的参与时刻取片段。
function threads(scope: Scope, posts: MomentPost[], now: number) {
    const { char, settings, allowed, label, unsafe } = scope;
    const valid = posts.filter(p => !hidden(p) && Array.isArray(p.audience) && p.audience.includes(char.id)
        && (p.author.id === MINE || p.audience.length === 1)
        && p.id && Number.isFinite(p.at) && p.at > 0 && p.at <= now && label(p.author) && !unsafe(p.text) && Array.isArray(p.images)
        && Array.isArray(p.likedBy) && Array.isArray(p.comments));
    const visible = momentsForCircle(valid, char.id, settings.historyDays, new Set(allowed.keys()));
    const result: Thread[] = [];
    for (const p of visible) {
        const likes: Thread['likes'] = new Map();
        for (const a of p.likedBy) {
            const name = label(a);
            const at = p.likedAt?.[a.id];
            if (name && a.id !== p.author.id && typeof at === 'number' && at >= p.at && at <= now)
                likes.set(a.id, {name,at});
        }
        const thread = new Map<string, Turn>();
        for (const c of p.comments) {
            const name = label(c.author);
            const parent = c.replyTo ? thread.get(c.replyTo) : undefined;
            if (hidden(c) || !name || !c.id || thread.has(c.id) || unsafe(c.text) || !Number.isFinite(c.at)
                || !(c.at >= p.at && c.at <= now) || (c.replyTo && (!parent || parent.at > c.at))) continue;
            const line = name + (parent ? '回复' + parent.name : '') + '：' + short(c.text, 48);
            thread.set(c.id, {order:thread.size, at:c.at, name, actor:c.author.id, parent, line});
        }
        result.push({id:p.id, at:p.at, actor:p.author.id, author:label(p.author), text:short(p.text,100),
            pictures:p.images.length, turns:[...thread.values()], likes});
    }
    return result;
}

function participant(post: Thread, actorId: string, inspect = false) {
    const own = post.actor === actorId;
    const liked = post.likes.get(actorId);
    const self = (t: Turn) => t.actor === actorId;
    const comments = post.turns.filter(self);
    const last = comments.reduce((at, c) => Math.max(at, c.at), liked?.at ?? (own ? post.at : 0));
    // 同批评论可以落在同一毫秒，按追加顺序确定边界。仅点赞时无法确认先后，保守处理。
    const boundary = comments.reduce((index, t) => t.at === last ? t.order : index, -1);
    const visibleThen = (t: Turn) => t.at < last || (t.at === last && t.order <= boundary);
    const action: SocialEvent['action'] | undefined = own ? 'post' : comments.length ? 'comment' : liked ? 'like' : undefined;
    const mine = comments.slice(-2);
    const addressed = new Set(mine.flatMap(t => t.parent ? [t.parent] : []));
    // 晚于本人最后一次参与的其他人闲聊不回填。直接给本人的留言单独标明尚未确认读过。
    const direct = post.turns.filter(t => !self(t) && (t.parent ? self(t.parent) : own));
    const before = post.turns.filter(t => !self(t) && visibleThen(t) && !addressed.has(t) && !(t.parent && self(t.parent)));
    const chosen = new Set([...mine, ...addressed, ...direct.slice(-2), ...before.slice(-2),
        ...(inspect ? post.turns.slice(-3) : [])]);
    const lines = post.turns.filter(t => chosen.has(t)).map(t =>
        self(t) || addressed.has(t) ? t.line : (visibleThen(t) ? '当时可见 · ' : '后续，未确认看过 · ') + t.line);
    const likes = [...post.likes].filter(([id]) => id !== actorId);
    const prior = likes.filter(([,a]) => a.at <= last).slice(-3).map(([,a]) => a.name);
    if (prior.length) lines.push('当时可见 · ' + prior.join('、') + '点赞');
    if (inspect) {
        const later = likes.filter(([,a]) => a.at > last).slice(-3).map(([,a]) => a.name);
        if (later.length) lines.push('仅可见，未确认看过 · ' + later.join('、') + '点赞');
    }
    return {postId:post.id, at:post.at, last, own, liked:!!liked, author:post.author, text:post.text, pictures:post.pictures,
        lines, action, mine:post.actor === MINE};
}

/** 正式角色在明确询问时还可以谈到当前可见但未互动的近期帖子。 */
export function momentSocialRows(scope: Scope, actorId: string, posts: MomentPost[], now: number, inspect = false) {
    if (!scope.allowed.has(actorId)) return [];
    return threads(scope, posts, now).map(post => participant(post, actorId, inspect))
        .filter(row => now - Math.max(row.at, row.last) <= recentAge);
}

/** 只有本人亲自参与过的帖子才能作为本人的社交经历。历史视图仍须遵守原帖的可见时效。 */
function collect(scope: Scope, actorIds: string[], posts: MomentPost[], all: boolean) {
    const result = new Map<string, SocialEvent[]>();
    for (const id of actorIds) if (scope.allowed.has(id)) result.set(id, []);
    if (!result.size) return result;
    const now = Date.now();
    const seen = new Set<string>();
    for (const post of threads(scope, posts, now)) {
        if (seen.has(post.id)) continue;
        seen.add(post.id);
        const participants = new Set([post.actor, ...post.likes.keys(), ...post.turns.map(t => t.actor)]);
        for (const actorId of participants) {
            const events = result.get(actorId);
            if (!events) continue;
            const row = participant(post, actorId);
            if (!row.action || (!all && now - row.last > recentAge)) continue;
            const lines = row.liked ? [scope.allowed.get(actorId)!.name + '点赞', ...row.lines] : row.lines;
            const photos = row.pictures ? '（' + row.pictures + ' 张图片）' : '';
            events.push({source:'moments', postId:row.postId, participant:scope.allowed.get(actorId)!.name, at:row.last, action:row.action,
                text:row.author + '：' + row.text + photos, lines});
        }
    }
    for (const events of result.values()) events.sort((a,b) => b.at - a.at);
    return result;
}

export async function momentSocialEventsForFeed(
    ownerId: string, actorIds: string[], posts: MomentPost[], all = false,
): Promise<Map<string, SocialEvent[]>> {
    if (!ownerId || !actorIds.length) return new Map();
    const start = epoch;
    const settings = await readMomentSettings(ownerId);
    const scope = await momentSocialScope(ownerId, settings);
    return scope && start === epoch ? collect(scope,actorIds,posts,all) : new Map();
}

export async function momentSocialEvents(ownerId: string, actorId: string, options?: {all?: boolean; stars?: string[]}): Promise<SocialEvent[]> {
    if (!ownerId || !actorId || actorId === MINE) return [];
    const start = epoch, now = Date.now();
    const settings = await readMomentSettings(ownerId);
    const scope = await momentSocialScope(ownerId, settings);
    if (!scope?.allowed.has(actorId)) return [];
    const cache = indexes.get(ownerId);
    const hot = !options?.all && cache && cache.revision === settings.revision && now >= cache.at && now - cache.at < 300000;
    const ids = hot ? cache.posts.get(actorId) : undefined;
    const posts = ids
        ? (await Promise.all([...new Set([...ids, ...options?.stars || []])].map(id => readMoment(id)))).filter((p): p is MomentPost => !!p)
        : await listMoments();
    const fresh = !options?.all && !ids;
    const stars = new Set(options?.stars);
    const feed = collect(scope, fresh ? [...scope.allowed.keys()] : [actorId], posts, !!options?.all || stars.size > 0);
    if ((await readMomentSettings(ownerId)).revision !== settings.revision || epoch !== start) return [];
    if (fresh) {
        if (!indexes.has(ownerId) && indexes.size >= 6) indexes.delete(indexes.keys().next().value ?? '');
        const keys = new Map([...feed].map(([id,rows]) =>
            [id,rows.filter(row => now - row.at <= recentAge).map(row => row.postId)] as const));
        indexes.set(ownerId, {at:now, revision:settings.revision, posts:keys});
    }
    return (feed.get(actorId) || []).filter(row => options?.all || now - row.at <= recentAge || stars.has(row.postId));
}
