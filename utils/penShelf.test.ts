// @vitest-environment jsdom
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import type {CharacterProfile, NovelBook, NovelSegment} from '../types';
import {DB} from './db';
import {
    createPenWork, listPenWorks, PEN_CHANGED, penLength, pickAuthor,
    removePenWork, sealed, updatePenWork, type PenComment,
} from './penShelf';

// test-setup provides fake-indexeddb. Exercise the real transaction boundaries.
const changed = vi.fn();
const draft = {mode: 'request', authorId: 'a', title: '春日', body: '下雨了。'} as const;
const note = (id: string, text = '喜欢结尾'): PenComment => ({id, charId: id, text, at: 123});
const segment = (type: NovelSegment['type'], content: string, focus?: string): NovelSegment =>
    ({id: content, type, content, focus, authorId: 'a', timestamp: 10});
const book: NovelBook = {
    id: 'shelf-legacy', title: '旧日来信', createdAt: 10, lastActiveAt: 20,
    coverStyle: 'paper', summary: '简介', worldSetting: '', protagonists: [], collaboratorIds: ['a'],
    segments: [
        segment('story', ' 第一段 '), segment('discussion', '场外讨论'),
        segment('story', '写作指令', 'instruction'), segment('analysis', '分析'),
        segment('story', '章节小结', 'chapter_summary'), segment('story', '  '),
        segment('story', '第二段\n下一行'),
    ],
};
const legacy = async () => (await listPenWorks(await DB.getAllNovels())).find(w => w.mode === 'book')!;

beforeEach(() => {
    changed.mockClear();
    window.addEventListener(PEN_CHANGED, changed);
});
afterEach(async () => {
    window.removeEventListener(PEN_CHANGED, changed);
    vi.restoreAllMocks();
    for (const work of await listPenWorks([])) await removePenWork(work);
    await DB.deleteNovel(book.id);
});

it('新稿、修订和删除落盘后各通知一次，字数不含空白', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const saved = await createPenWork({...draft, title: ' 春日 ', body: '\n下 雨\n了。 ', truncated: true});
    expect(saved).toMatchObject({title: '春日', body: '下 雨\n了。', comments: [], createdAt: 1000});
    expect(penLength(saved.body)).toBe(4);
    expect(await listPenWorks([])).toEqual([saved]);
    const edited = await updatePenWork(saved, {title: ' 夏日 ', body: ' 放晴了。 '});
    expect(edited).toMatchObject({id: saved.id, title: '夏日', body: '放晴了。', truncated: false});
    expect(edited.updatedAt).toBeGreaterThan(saved.updatedAt);
    expect(await listPenWorks([])).toEqual([edited]);
    await removePenWork(edited);
    expect(await listPenWorks([])).toEqual([]);
    expect(changed).toHaveBeenCalledTimes(3);
});

it('空稿、缺作者、无效改稿均不污染书架，也不触发刷新', async () => {
    await expect(createPenWork({...draft, title: '  '})).rejects.toThrow('正文');
    await expect(createPenWork({...draft, body: '\n'})).rejects.toThrow('正文');
    await expect(createPenWork({...draft, authorId: undefined})).rejects.toThrow('作者');
    const saved = await createPenWork(draft);
    await expect(updatePenWork(saved, {body: '  '})).rejects.toThrow('标题和正文');
    expect(await listPenWorks([])).toEqual([saved]);
    expect(changed).toHaveBeenCalledTimes(1);
});

it('同名稿件按角色与作品分开，番外只关联出演角色，旧书正文保持原样', async () => {
    await DB.saveNovel(book);
    const first = await createPenWork(draft);
    const second = await createPenWork({...draft, mode: 'parallel', authorId: 'b'});
    const theater = await createPenWork({...draft, mode: 'theater', castId: 'a', instruction: '回到春天'});
    expect(theater.authorId).toBeUndefined();
    expect(theater.castId).toBe('a');
    const edited = await updatePenWork(first, {authorId: 'b', comments: [note('b')]});
    expect(edited.authorId).toBe('a');
    expect(edited.comments).toEqual([note('b')]);
    await removePenWork(edited);
    expect(await listPenWorks([])).toEqual(expect.arrayContaining([second, theater]));
    expect(await DB.getAllNovels()).toEqual([book]);
});

it('匿名投稿只从去重后的候选人中抽取，揭晓前禁止评论与改稿', async () => {
    expect(() => pickAuthor([''])).toThrow('投稿人');
    const authorId = pickAuthor(['', 'a', 'a', 'b'], () => 0.55);
    expect(authorId).toBe('b');
    const letter = await createPenWork({...draft, mode: 'anonymous', authorId, candidates: ['a', 'b']});
    expect(sealed(letter)).toBe(true);
    await expect(updatePenWork(letter, {comments: [note('a')]})).rejects.toThrow('揭晓');
    await expect(updatePenWork(letter, {body: '改写'})).rejects.toThrow('揭晓');
    const opened = await updatePenWork(letter, {revealed: true});
    expect(sealed(opened)).toBe(false);
    await updatePenWork(opened, {comments: [note('a')]});
    const [saved] = await listPenWorks([]);
    expect(saved).toMatchObject({revealed: true, authorId: 'b', comments: [note('a')]});
    expect(changed).toHaveBeenCalledTimes(3);
});

it('落盘前撤回授权会中止事务，不会收下迟到的稿件', async () => {
    let allowed = true;
    const guard = vi.fn(() => allowed);
    const pending = createPenWork(draft, guard);
    allowed = false;
    await expect(pending).rejects.toThrow('设置已变更');
    expect(guard).toHaveBeenCalledOnce();
    expect(await listPenWorks([])).toEqual([]);
    expect(changed).not.toHaveBeenCalled();
});

it('自由来稿只收真实在册作者，匿名状态可保留', async () => {
    const char = {id: 'auto-shelf-author', name: '阿绒'} as CharacterProfile;
    const input = {...draft, authorId: char.id, mode: 'auto', anonymous: true} as const;
    await DB.saveCharacter(char);
    const accepted = await createPenWork(input);
    await DB.deleteCharacter(char.id);
    await expect(createPenWork(input, () => true)).rejects.toThrow('未收稿');
    expect(sealed(accepted)).toBe(true);
    expect(await listPenWorks([])).toEqual([accepted]);
    expect(changed).toHaveBeenCalledTimes(1);
});

it('并发短评保留不同读者，重发和空白评论不重复入库', async () => {
    const work = await createPenWork(draft);
    await Promise.all(['b', 'c'].map(id => updatePenWork(work, {comments: [note(id)]})));
    await updatePenWork(work, {comments: [note('b', '迟到的副本'), note('d', ' ')]});
    const [saved] = await listPenWorks([]);
    expect(saved.comments).toHaveLength(2);
    expect(saved.comments).toEqual(expect.arrayContaining([note('b'), note('c')]));
    await expect(removePenWork(work)).rejects.toThrow('稿件已变动');
});

it('旧页面不能覆盖、删除已修订的稿件，迟到的评论不能使已删除的稿件重现', async () => {
    const original = await createPenWork(draft);
    const revised = await updatePenWork(original, {body: '另一段结尾'});
    await expect(updatePenWork(original, {body: '迟到的改稿'})).rejects.toThrow('稿件已变动');
    await expect(updatePenWork(original, {comments: [note('b')]})).rejects.toThrow('稿件已变动');
    await expect(removePenWork(original)).rejects.toThrow('稿件已变动');
    expect(await listPenWorks([])).toEqual([revised]);
    await removePenWork(revised);
    await expect(updatePenWork(revised, {comments: [note('c')]})).rejects.toThrow('稿件已变动');
    expect(await listPenWorks([])).toEqual([]);
    expect(changed).toHaveBeenCalledTimes(3);
});

it('旧书只展示故事段，短评独立保存，书架不能改写或删除共创手稿', async () => {
    await DB.saveNovel(book);
    const recent = await createPenWork(draft);
    const [first, old] = await listPenWorks([book]);
    expect(first).toEqual(recent);
    expect(old).toMatchObject({mode: 'book', body: '第一段\n\n第二段\n下一行', comments: []});
    await Promise.all(['b', 'c'].map(id => updatePenWork(old, {comments: [note(id)]})));
    const reread = await legacy();
    expect(reread.comments).toEqual(expect.arrayContaining([note('b'), note('c')]));
    expect(reread.updatedAt).toBe(book.lastActiveAt);
    await expect(updatePenWork(reread, {title: '改名'})).rejects.toThrow('共创手稿');
    await expect(removePenWork(reread)).rejects.toThrow('共创手稿');
    expect(await DB.getAllNovels()).toEqual([book]);
    expect(await listPenWorks([])).toEqual([recent]);
});

it('旧书被改名、修订或删除后，拒收旧版本的短评', async () => {
    await DB.saveNovel(book);
    const old = await legacy();
    for (const patch of [{title: '更名'}, {lastActiveAt: 30}]) {
        await DB.saveNovel({...book, ...patch});
        await expect(updatePenWork(old, {comments: [note('b')]})).rejects.toThrow('稿件已变动');
    }
    await DB.deleteNovel(book.id);
    await expect(updatePenWork(old, {comments: [note('b')]})).rejects.toThrow('稿件已变动');
    expect(await DB.getAsset('pen:book:' + book.id)).toBeNull();
    expect(changed).not.toHaveBeenCalled();
});

it('从共创手稿删除旧书同时清理对应评论，恢复同一标识不会读到旧短评', async () => {
    await DB.saveNovel(book);
    await updatePenWork(await legacy(), {comments: [note('b')]});
    expect((await legacy()).comments).toEqual([note('b')]);
    await DB.deleteNovel(book.id);
    expect(await DB.getAsset('pen:book:' + book.id)).toBeNull();
    await DB.saveNovel(book);
    expect((await legacy()).comments).toEqual([]);
});
