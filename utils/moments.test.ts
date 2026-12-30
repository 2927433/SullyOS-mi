// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CharacterProfile, UserProfile } from '../types';
import { DB, openDB, transactionDone } from './db';
import {
  MINE, MOMENTS_CHANGED, circleActors, commentOnMoment, commitMomentActivity,
  deleteMoment, deleteMomentComment, getMomentContext, listMoments, momentNotices,
  momentsForCircle, publishMoment, readMomentSettings, saveMomentSettings, toggleMomentLike,
  type MomentActivity, type MomentSettings,
} from './moments';

// test-setup.ts provides fake-indexeddb. Use the same stores and transactions as the app.
const me: UserProfile = { name: '我', avatar: 'my-avatar', bio: '' };
const character = (id: string, name: string) => ({
  id, name, avatar: id + '-avatar',
  sparkFriends: [{ name: '小林', description: name + '的同学' }, { name: '路人', description: '' }],
} as CharacterProfile);
const a = character('a', '小江'), b = character('b', '小周');
const settings = async (id: string) => saveMomentSettings(id, {
  ...await readMomentSettings(id), mode: 'auto', presetId: 'api-' + id, friends: ['小林'],
});
let sa: MomentSettings, sb: MomentSettings;
const publish = (audience = [a.id, b.id], text = '散步') => publishMoment(me, { text, images: [], audience });
const post = async (id: string) => (await listMoments()).find(p => p.id === id)!;
const interact = (id: string, config: MomentSettings, ...interactions: MomentActivity['interactions']) =>
  commitMomentActivity(id, config, { posts: [], interactions });
const changed = vi.fn();

beforeEach(async () => {
  await DB.saveCharacter(a);
  await DB.saveCharacter(b);
  sa = await settings(a.id);
  sb = await settings(b.id);
  changed.mockClear();
  window.addEventListener(MOMENTS_CHANGED, changed);
});

afterEach(async () => {
  window.removeEventListener(MOMENTS_CHANGED, changed);
  vi.restoreAllMocks();
  const tx = (await openDB()).transaction(['assets', 'characters'], 'readwrite');
  tx.objectStore('assets').clear();
  tx.objectStore('characters').clear();
  await transactionDone(tx, 'reset moments fixtures');
});

it('同名好友只属于各自的圈子，角色不能代替我或其他圈子发言、点赞', async () => {
  const [, fa] = circleActors(a, sa), [, fb] = circleActors(b, sb);
  expect(fa.name).toEqual(fb.name);
  expect(fa.id).not.toEqual(fb.id);
  expect(circleActors(a, sa).map(actor => actor.name)).toEqual([a.name, '小林']);
  expect(await commitMomentActivity(a.id, sa, { posts: [
    { authorId: fa.id, text: '去看海', likes: [a.id, fa.id, b.id, fb.id, MINE],
      comments: [a.id, fb.id, MINE].map(authorId => ({ authorId, text: '好' })) },
    { authorId: fb.id, text: '错圈' }, { authorId: MINE, text: '代发' },
  ], interactions: [] })).toBe(1);
  const [p] = await listMoments();
  expect(p.author.id).toBe(fa.id);
  expect(p.likedBy.map(actor => actor.id)).toEqual([a.id]);
  expect(p.comments.map(c => c.author.id)).toEqual([a.id]);
  expect(await interact(b.id, sb, { postId: p.id, authorId: fb.id, text: '错圈', like: true })).toBe(0);
  expect((await getMomentContext(b, me)).posts).toEqual([]);
  expect((await getMomentContext(a, me)).posts.map(item => item.id)).toEqual([p.id]);
});

it('仅自己和指定角色可见的范围同时约束读取与写入', async () => {
  const privateId = await publish([], '留给自己');
  const onlyA = await publish([a.id, a.id], '给小江');
  expect((await listMoments()).length).toBe(2);
  expect((await post(onlyA)).audience).toEqual([a.id]);
  expect((await getMomentContext(a, me)).posts.map(p => p.id)).toEqual([onlyA]);
  expect((await getMomentContext(b, me)).posts).toEqual([]);
  expect(await interact(a.id, sa, { postId: privateId, authorId: a.id, like: true })).toBe(0);
  expect(await interact(b.id, sb, { postId: onlyA, authorId: b.id, text: '看到了' })).toBe(0);
  expect(momentNotices(await listMoments())).toEqual([]);
});

it('取消好友后，圈内后续请求不能再读取该好友的旧动态、赞和回复链，也不能续评', async () => {
  const postId = await publish();
  const [, friend] = circleActors(a, sa);
  await commitMomentActivity(a.id, sa, {
    posts: [{ authorId: friend.id, text: '带伞' }],
    interactions: [{ postId, authorId: friend.id, text: '下雨了', like: true }],
  });
  const root = (await post(postId)).comments[0];
  await commentOnMoment(postId, me, '谢谢', root.id);
  const reply = (await post(postId)).comments[1];
  const config = await saveMomentSettings(a.id, { ...sa, friends: [] });
  const context = await getMomentContext(a, me);
  expect(context.actors.map(actor => actor.id)).toEqual([MINE, a.id]);
  expect(context.posts).toMatchObject([{ id: postId, comments: [], likedBy: [] }]);
  expect(context.posts[0].likedAt).toEqual({});
  expect(await interact(a.id, config, { postId, authorId: a.id, text: '接着说', replyTo: reply.id })).toBe(0);
  expect((await post(postId)).comments).toHaveLength(2);
});

it('可见天数按角色生效，过期后拦截迟到的互动，保留本机历史', async () => {
  const config = await saveMomentSettings(a.id, { ...sa, historyDays: 3 });
  const time = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(time);
  const postId = await publish();
  expect((await getMomentContext(a, me)).posts.map(p => p.id)).toEqual([postId]);
  clock.mockReturnValue(time + 3 * 86400000 + 1);
  expect((await getMomentContext(a, me)).posts).toEqual([]);
  expect((await getMomentContext(b, me)).posts.map(p => p.id)).toEqual([postId]);
  expect(await interact(a.id, config, { postId, authorId: a.id, text: '过期' })).toBe(0);
  expect((await post(postId)).comments).toEqual([]);
});

it('我给不同圈子的回复及其后续回复沿用父评论的可见范围，赞的时间也按圈隔离', async () => {
  const postId = await publish();
  const [, fa] = circleActors(a, sa);
  await interact(a.id, sa, { postId, authorId: fa.id, like: true, text: '码头见' });
  const root = (await post(postId)).comments[0];
  await commentOnMoment(postId, me, '六点到', root.id);
  const reply = (await post(postId)).comments[1];
  await commentOnMoment(postId, me, '我到啦', reply.id);
  await commentOnMoment(postId, me, '今天风好大');
  expect(await interact(b.id, sb, { postId, authorId: b.id, text: '越权', replyTo: reply.id })).toBe(0);
  await interact(b.id, sb, { postId, authorId: b.id, like: true, text: '多穿一件' });
  const all = await listMoments();
  const [viewA] = momentsForCircle(all, a.id), [viewB] = momentsForCircle(all, b.id);
  expect(viewA.comments.map(c => c.text)).toEqual(['码头见', '六点到', '我到啦', '今天风好大']);
  expect(viewB.comments.map(c => c.text)).toEqual(['今天风好大', '多穿一件']);
  expect(viewB.audience).toEqual([b.id]);
  expect(viewB.likedBy.map(actor => actor.id)).toEqual([b.id]);
  expect(Object.keys(viewB.likedAt!)).toEqual([b.id]);
  expect(all[0].comments).toHaveLength(5);
});

it('切到单独圈子后写的顶层评论及回复只在该圈子可见', async () => {
  const id = await publish();
  await commentOnMoment(id, me, '周六上午', undefined, a.id);
  const parent = (await post(id)).comments[0];
  await commentOnMoment(id, me, '十点见', parent.id);
  expect((await getMomentContext(a, me)).posts[0].comments).toHaveLength(2);
  expect((await getMomentContext(b, me)).posts[0].comments).toHaveLength(0);
  expect(await interact(b.id, sb, {postId:id, authorId:b.id, replyTo:parent.id, text:'我也来'})).toBe(0);
});

it('图片本地单独保存，删除只清本帖原图，别的动态和无关资产不受影响', async () => {
  const images = ['data:image/png;base64,QQ==', 'data:image/png;base64,Qg=='];
  const draft = { images, text: '', audience: [a.id] };
  const one = await publishMoment(me, draft), two = await publishMoment(me, draft);
  const first = await post(one), second = await post(two);
  expect(first.images).toHaveLength(2);
  expect(await Promise.all(first.images.map(key => DB.getAssetRaw(key)))).toEqual(images);
  expect(JSON.stringify(first)).not.toContain('data:image');
  // A malformed old record must not turn a post deletion into arbitrary asset deletion.
  await DB.saveAssetRaw('unrelated', 'keep');
  await DB.saveAssetRaw('moments:post:' + one, { ...first, images: [...first.images, second.images[0], 'unrelated'] });
  await deleteMoment(one);
  expect(await listMoments()).toEqual([second]);
  expect(await Promise.all(first.images.map(key => DB.getAssetRaw(key)))).toEqual([null, null]);
  expect(await Promise.all(second.images.map(key => DB.getAssetRaw(key)))).toEqual(images);
  expect(await DB.getAssetRaw('unrelated')).toBe('keep');
});

it('空白和超过九张照片的动态不会写入或刷新', async () => {
  await expect(publish([], '  ')).rejects.toThrow();
  await expect(publishMoment(me, { text: '', audience: [], images: Array(10).fill('photo') })).rejects.toThrow();
  expect(await listMoments()).toEqual([]);
  expect(changed).not.toHaveBeenCalled();
});

it.each(['删除角色', '重新保存同一设置', '切回手动'] as const)('%s 后拒绝旧请求的整批动态和互动', async action => {
  const postId = await publish();
  if (action === '删除角色') await DB.deleteCharacter(a.id);
  else await saveMomentSettings(a.id, { ...sa, mode: action === '切回手动' ? 'manual' : sa.mode });
  changed.mockClear();
  expect(await commitMomentActivity(a.id, sa, {
    posts: [{ authorId: a.id, text: '过时动态' }],
    interactions: [{ postId, authorId: a.id, text: '过时评论', like: true }],
  })).toBe(0);
  expect(await listMoments()).toMatchObject([{ id: postId, comments: [], likedBy: [] }]);
  expect(changed).not.toHaveBeenCalled();
});

it('删帖后迟到的互动不能复活帖子，也不能继续手动点赞或评论', async () => {
  const postId = await publish();
  await deleteMoment(postId);
  expect(await interact(a.id, sa, { postId, authorId: a.id, text: '迟到', like: true })).toBe(0);
  await expect(toggleMomentLike(postId, me)).rejects.toThrow('已删除');
  await expect(commentOnMoment(postId, me, '迟到')).rejects.toThrow('已删除');
  expect(await listMoments()).toEqual([]);
});

it('两圈同时互动不会互相覆盖，重复赞和评论去重，我的赞能取消，提醒按互动时间排序', async () => {
  const postId = await publish();
  const now = vi.spyOn(Date, 'now').mockReturnValue(5000);
  const item = { postId, authorId: a.id, like: true };
  await Promise.all([
    interact(a.id, sa, item), interact(b.id, sb, { postId, authorId: b.id, like: true }),
    toggleMomentLike(postId, me),
  ]);
  expect((await post(postId)).likedBy.map(actor => actor.id).sort()).toEqual([MINE, a.id, b.id].sort());
  await toggleMomentLike(postId, me);
  now.mockReturnValue(6000);
  expect(await interact(a.id, sa, { ...item, text: '拍得好' })).toBe(1);
  expect(await interact(a.id, sa, { ...item, text: '拍得好' })).toBe(0);
  const p = await post(postId);
  expect(p.likedBy.map(actor => actor.id).sort()).toEqual([a.id, b.id]);
  expect(p.likedAt?.[MINE]).toBeUndefined();
  expect(momentNotices([p]).map(n => [n.text, n.at])).toEqual([
    ['拍得好', 6000], ['赞了你的动态', 5000], ['赞了你的动态', 5000],
  ]);
});

it('别人的动态仅提醒回复我的消息，删除我的评论后清理子回复且拒绝迟到回复', async () => {
  await commitMomentActivity(a.id, sa, { posts: [{ authorId: a.id, text: '夏天' }], interactions: [] });
  const [{ id: postId }] = await listMoments();
  await commentOnMoment(postId, me, '这是哪里');
  const own = (await post(postId)).comments[0];
  const answer = { postId, authorId: a.id, text: '街角', replyTo: own.id };
  await interact(a.id, sa, answer, { postId, authorId: a.id, text: '天气很好' });
  const p = await post(postId);
  expect(momentNotices([p]).map(n => n.text)).toEqual(['街角']);
  await deleteMomentComment(postId, p.comments[1].id);
  expect((await post(postId)).comments).toHaveLength(3);
  await deleteMomentComment(postId, own.id);
  expect(await interact(a.id, sa, answer)).toBe(0);
  expect((await post(postId)).comments.map(c => c.text)).toEqual(['天气很好']);
  expect(momentNotices(await listMoments())).toEqual([]);
});
