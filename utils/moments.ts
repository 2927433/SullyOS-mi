import type { CharacterProfile, UserProfile } from '../types';
import { DB, openDB, transactionDone } from './db';

export const MINE = 'moments:me';
export const MOMENTS_CHANGED = 'moments:changed';
export type MomentDraft = { text: string; images: string[]; location?: string; audience: string[] };
export type MomentActor = { id: string; name: string; avatar: string; description?: string; kind: 'me'|'character'|'friend'; circle?: string };
export type MomentComment = { id: string; author: MomentActor; text: string; at: number; replyTo?: string; circle?: string };
export type MomentPost = MomentDraft & {
  id: string; author: MomentActor; at: number; likedBy: MomentActor[]; likedAt?: Record<string,number>; comments: MomentComment[];
};
export type MomentSettings = {
  presetId: string; mode: 'manual'|'chat'|'auto'; friends: string[]; revision: string; historyDays?: number;
};
export type MomentActivity = {
  posts: { authorId: string; text: string; location?: string; likes?: string[]; comments?: { authorId: string; text: string }[] }[];
  interactions: { postId: string; authorId: string; like?: boolean; text?: string; replyTo?: string }[];
};

const prefix = 'moments:post:';
const settingsPrefix = 'moments:settings:';
const configKey = (id: string) => settingsPrefix + id;
const newId = () => crypto.randomUUID();
const changed = (charId?: string) => window.dispatchEvent(new CustomEvent(MOMENTS_CHANGED, {detail: {charId}}));
const defaults = (): MomentSettings => ({ presetId: '', mode: 'manual', friends: [], revision: '' });
export async function readMomentSettings(id: string): Promise<MomentSettings> {
  return await DB.getAssetRaw(configKey(id)) ?? defaults();
}
async function rows<T>(start: string): Promise<{id:string; data:T}[]> {
  const db = await openDB();
  const req = db.transaction('assets').objectStore('assets').getAll(IDBKeyRange.bound(start, start + '\uffff'));
  return new Promise((resolve,reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function autoMomentCircles() {
  return (await rows<MomentSettings>(settingsPrefix))
    .filter(row => row.data?.mode === 'auto' && row.data.presetId)
    .map(row => row.id.slice(settingsPrefix.length));
}
export async function saveMomentSettings(id: string, value: MomentSettings) {
  const next = {...value, friends: [...new Set(value.friends)], revision: newId()};
  await DB.saveAssetRaw(configKey(id), next);
  changed(id);
  return next;
}

export const momentMe = (user: UserProfile): MomentActor => ({id: MINE, name: user.name || '我', avatar: user.avatar, kind: 'me'});
export const momentCharacter = (char: CharacterProfile): MomentActor => ({
  id: char.id, name: char.name, avatar: char.avatar, kind: 'character', circle: char.id,
});
export function circleActors(char: CharacterProfile, settings: MomentSettings): MomentActor[] {
  const actors = [momentCharacter(char)];
  const names = new Set([char.name.trim()]);
  for (const friend of char.sparkFriends || []) {
    const name = friend.name.trim();
    if (!name || names.has(name) || !settings.friends.includes(name)) continue;
    names.add(name);
    actors.push({ kind: 'friend', id: 'moments:friend:' + JSON.stringify([char.id, name]), name,
      description: friend.description, circle: char.id, avatar: '' });
  }
  return actors;
}

// Save a small author snapshot. Live names/avatars are resolved by the view, never copied into every reply.
const snapshot = ({ id, name, kind, circle }: MomentActor): MomentActor => ({id, name, kind, circle, avatar: ''});
export async function listMoments(): Promise<MomentPost[]> {
  return (await rows<MomentPost>(prefix)).map(row => row.data).sort((a,b) => b.at - a.at);
}

// Filter the parent chain too. My reply under someone else's comment inherits that comment's audience.
export function momentsForCircle(posts: MomentPost[], id: string, historyDays = 0, allowed?: Set<string>) {
  const from = historyDays ? Date.now() - historyDays * 86400000 : 0;
  const visible = (a: MomentActor) => a.id === MINE || ((a.circle ?? a.id) === id && (!allowed || allowed.has(a.id)));
  return posts.filter(p => p.audience.includes(id) && visible(p.author) && (p.author.id !== MINE || p.at >= from)).map(p => {
    const seen = new Set<string>();
    const comments = p.comments.filter(c => {
      if (!visible(c.author) || (c.circle && c.circle !== id) || (c.replyTo && !seen.has(c.replyTo))) return false;
      seen.add(c.id);
      return true;
    });
    const likedBy = p.likedBy.filter(visible);
    return {...p, comments, likedBy, likedAt: Object.fromEntries(likedBy.map(a => [a.id, p.likedAt?.[a.id] || p.at])), audience: [id]};
  });
}

export async function getMomentContext(char: CharacterProfile, user: UserProfile) {
  const [settings, all] = await Promise.all([readMomentSettings(char.id), listMoments()]);
  const actors = [momentMe(user), ...circleActors(char, settings)];
  const allowed = new Set(actors.map(a => a.id));
  const posts = momentsForCircle(all, char.id, settings.historyDays, allowed);
  return {settings, actors, posts};
}

// All mutations re-read the target inside the same transaction, including late model responses.
async function mutate<T>(ids: string[], apply: (store: IDBObjectStore, posts: Map<string,MomentPost>, char?: CharacterProfile, config?: MomentSettings) => T, charId?: string) {
  const db = await openDB();
  const tx = db.transaction(charId ? ['assets','characters'] : ['assets'], 'readwrite');
  const done = transactionDone(tx, 'moments');
  const store = tx.objectStore('assets');
  const char = charId ? tx.objectStore('characters').get(charId) : null;
  const posts = new Map<string,MomentPost>();
  for (const id of new Set(ids)) {
    const req = store.get(prefix + id);
    req.onsuccess = () => { if (req.result) posts.set(id, req.result.data); };
  }
  let result!: T, failure: unknown;
  const last = store.get(configKey(charId || MINE));
  last.onsuccess = () => {
    try { result = apply(store, posts, char?.result, last.result?.data ?? defaults()); }
    catch (error) { failure = error; tx.abort(); }
  };
  try { await done; } catch (error) { throw failure || error; }
  if (result !== 0) changed(charId);
  return result;
}
const put = (store: IDBObjectStore, p: MomentPost) => store.put({id: prefix + p.id, data: p});
function makePost(author: MomentActor, audience: string[], text: string, location?: string): MomentPost {
  return {id: newId(), at: Date.now(), author: snapshot(author), audience, text: text.trim().slice(0,2000),
    location: location?.trim().slice(0,60), images: [], likedBy: [], comments: []};
}
export async function publishMoment(user: UserProfile, draft: MomentDraft) {
  if (!draft.text.trim() && !draft.images.length) throw new Error('写点什么或选一张照片吧');
  if (draft.images.length > 9) throw new Error('最多可以放 9 张照片');
  const p = makePost(momentMe(user), [...new Set(draft.audience)], draft.text, draft.location);
  return mutate([], store => {
    p.images = draft.images.map((data, i) => {
      const id = 'moments:photo:' + p.id + ':' + i;
      store.add({id, data});
      return id;
    });
    put(store,p);
    return p.id;
  });
}
export async function deleteMoment(id: string) {
  return mutate([id], (store, posts) => {
    const p = posts.get(id);
    if (!p) return;
    for (const key of p.images) if (key.startsWith('moments:photo:' + id + ':')) store.delete(key);
    store.delete(prefix + id);
  });
}
function like(p: MomentPost, actor: MomentActor) {
  if (p.likedBy.some(a => a.id === actor.id)) return false;
  p.likedBy.push(snapshot(actor));
  p.likedAt = {...p.likedAt, [actor.id]: Date.now()};
  return true;
}
export async function toggleMomentLike(id: string, user: UserProfile) {
  return mutate([id], (store, posts) => {
    const p = posts.get(id);
    if (!p) throw new Error('这条动态已删除');
    if (!like(p, momentMe(user))) {
      p.likedBy = p.likedBy.filter(a => a.id !== MINE);
      if (p.likedAt) delete p.likedAt[MINE];
    }
    put(store,p);
  });
}
function comment(p: MomentPost, author: MomentActor, text: string, replyTo?: string, circle?: string) {
  const body = text.trim().slice(0,500);
  if (!body || (replyTo && !p.comments.some(c => c.id === replyTo))) return false;
  if (p.comments.some(c => c.author.id === author.id && c.text === body && c.replyTo === replyTo && c.circle === circle)) return false;
  p.comments.push({id: newId(), at: Date.now(), author: snapshot(author), text: body, replyTo, circle});
  return true;
}
export async function commentOnMoment(id: string, user: UserProfile, text: string, replyTo?: string, circle?: string) {
  return mutate([id], (store, posts) => {
    const p = posts.get(id);
    if (!p) throw new Error('这条动态已删除');
    if (circle && !p.audience.includes(circle)) throw new Error('当前圈子无法查看这条动态');
    if (!comment(p, momentMe(user), text, replyTo, circle)) throw new Error('请检查评论或回复内容');
    put(store,p);
  });
}
export async function deleteMomentComment(id: string, commentId: string) {
  return mutate([id], (store, posts) => {
    const p = posts.get(id);
    if (!p || !p.comments.some(c => c.id === commentId && c.author.id === MINE)) return;
    const removed = new Set([commentId]);
    p.comments = p.comments.filter(c => {
      if (c.replyTo && removed.has(c.replyTo)) removed.add(c.id);
      return !removed.has(c.id);
    });
    put(store,p);
  });
}

export async function commitMomentActivity(charId: string, settings: MomentSettings, batch: MomentActivity): Promise<number> {
  if (!charId || !settings.presetId) return 0;
  const ids = batch.interactions.map(i => i.postId);
  return mutate(ids, (store, posts, char, current) => {
    if (!char || !current || current.revision !== settings.revision || current.presetId !== settings.presetId || current.mode !== settings.mode) return 0;
    const actors = new Map(circleActors(char, current).map(a => [a.id,a]));
    const visible = new Map(momentsForCircle([...posts.values()], charId, current.historyDays, new Set(actors.keys())).map(p => [p.id,p]));
    let count = 0;
    for (const item of batch.interactions) {
      const actor = actors.get(item.authorId), p = posts.get(item.postId), view = visible.get(item.postId);
      if (!p || !view || !actor || (p.author.id !== MINE && !actors.has(p.author.id))) continue;
      if (item.replyTo && !view.comments.some(c => c.id === item.replyTo)) continue;
      if (item.like && actor.id !== p.author.id && like(p,actor)) count++;
      if (item.text && comment(p,actor,item.text,item.replyTo)) count++;
      put(store,p);
    }
    const seen = new Set<string>();
    for (const item of batch.posts) {
      const actor = actors.get(item.authorId);
      const text = item.text.trim();
      if (!text || !actor || seen.has(text)) continue;
      seen.add(text);
      const p = makePost(actor,[charId],text,item.location);
      for (const id of item.likes || []) {
        const a = actors.get(id);
        if (a && id !== actor.id) like(p,a);
      }
      for (const c of item.comments || []) {
        const a = actors.get(c.authorId);
        if (a) comment(p,a,c.text);
      }
      put(store,p);
      count++;
    }
    return count;
  }, charId);
}

export function momentNotices(posts: MomentPost[]) {
  const notices: {actor: MomentActor; at: number; post: MomentPost; text: string}[] = [];
  for (const p of posts) {
    const mine = p.author.id === MINE;
    if (mine) for (const a of p.likedBy) {
      if (a.id !== MINE) notices.push({actor:a, post:p, text:'赞了你的动态', at:p.likedAt?.[a.id] || p.at});
    }
    const own = new Set(p.comments.filter(c => c.author.id === MINE).map(c => c.id));
    for (const c of p.comments) {
      if (c.author.id !== MINE && (mine || (c.replyTo && own.has(c.replyTo)))) {
        notices.push({actor:c.author, post:p, text:c.text, at:c.at});
      }
    }
  }
  return notices.sort((a,b) => b.at - a.at);
}
