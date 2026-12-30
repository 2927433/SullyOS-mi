// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import { DB } from './db';
import { getLocalDateKey } from './localDate';
import { MemoryLinkDB, MemoryNodeDB, MemoryVectorDB } from './memoryPalace/db';
import { getMemoryEmbeddings } from './memoryPalace/memoryEmbeddings';
import { readableContextMemories } from './contextMemories';
import { retrieveMemories } from './memoryPalace/pipeline';
import { searchVectors, fetchRemoteByRoom } from './memoryPalace/supabaseVector';
import type { MemoryNode } from './memoryPalace/types';
import { listPenMemories, revokePenMemories, savePenMemories } from './penMemories';
import { createPenWork, listPenWorks, removePenWork, updatePenWork, type PenWork } from './penShelf';

// Real IndexedDB via test-setup. Keep character IDs unique even when a test simulates partial deletion.
vi.mock('./memoryPalace/memoryEmbeddings', () => ({ getMemoryEmbeddings: vi.fn() }));
const api = vi.mocked(getMemoryEmbeddings);
const date = '2025-12-30';
const embedding = { baseUrl: 'https://embed.invalid/v1', model: 'fixture', apiKey: 'test', dimensions: 3 };
const old = { id: 'old', date, summary: '同一天的另一个回忆', mood: 'palace' };
const text = '我给小舟修好了窗户。';
const draft = { title: '窗外的雪', body: '两人一起修窗，喝了热茶。', mode: 'theater' } as const;
let serial = 0;
let work: PenWork, a: CharacterProfile, b: CharacterProfile;
const character = (name: string): CharacterProfile => ({
    id: 'pen-person-' + name + serial, name, avatar: '', description: '', systemPrompt: '', worldview: '',
    memoryPalaceEnabled: true, autoArchiveEnabled: false, hideBeforeMessageId: 88, memories: [old],
});
const memory = (char = a, content = text): MemoryNode => ({
    id: 'preview-' + crypto.randomUUID(), charId: char.id, content, room: 'living_room',
    tags: ['窗户'], importance: 6, mood: 'happy', embedded: false, origin: 'extraction',
    createdAt: 0, lastAccessedAt: 0, accessCount: 0, eventBoxId: null,
});
const vector = (content: string) => new Float32Array(
    content === text ? [1, 0, 0] : content.includes('热茶') ? [0, 1, 0] : [0, 0, 1]);
const save = (char = a, nodes = [memory(char)]) => savePenMemories({ work, char, date, nodes, embedding });
const live = async () => (await listPenWorks([])).find(w => w.id === work.id)!;
const archived = async (char = a) => (await DB.getCharacter(char.id))!.memories;
const expectEmpty = async (char = a) => {
    expect(await listPenMemories(work.id)).toEqual([]);
    expect(await MemoryNodeDB.getByCharId(char.id)).toHaveLength(0);
    expect(await MemoryVectorDB.getAllByCharId(char.id)).toHaveLength(0);
    expect(await archived(char)).toEqual([old]);
};
beforeEach(async () => {
    serial++;
    api.mockReset().mockImplementation(async nodes => nodes.map(n => vector(n.content)));
    a = character('阿澈'); b = character('阿禾');
    await DB.saveCharacter(a); await DB.saveCharacter(b);
    work = await createPenWork({ ...draft, castId: a.id });
    localStorage.setItem('mp_lastMsgId_' + a.id, '77');
});

describe('笔友会 · 回忆写入和撤回', () => {
    it('聊天能召回已确认的经历，改写和撤回即时生效，不在激活月份中常驻', async () => {
        const first = await save();
        const active = {...a, memories: await archived(), activeMemoryMonths: [date.slice(0, 7)]};
        expect(readableContextMemories(active).daily[0].entries).toEqual([old]);
        const query = (id: string) => retrieveMemories([], id, embedding, undefined, undefined, 0, '那次修窗户记得吗？');
        const reply = vi.fn(async () => Response.json({data: [{index: 0, embedding: [1, 0, 0]}]}));
        vi.stubGlobal('fetch', reply);
        try {
            expect(await query(a.id)).toContain(text);
            expect(await query(b.id)).not.toContain(text);
            const next = await savePenMemories({work, char:a, date, previous:first, embedding,
                nodes: [{...first.nodes[0], content:'我给小舟修好了窗户，还带了点心。'}]});
            reply.mockImplementation(async () => Response.json({data: [{index: 0, embedding: [0, 0, 1]}]}));
            expect(await query(a.id)).toContain('还带了点心');
            await revokePenMemories(next);
            expect(await query(a.id)).not.toContain('还带了点心');
        } finally { vi.unstubAllGlobals(); }
    });

    it('远端返回旧文本或撤回前的副本时，向量搜索和按房间读取均会忽略', async () => {
        const first = await save();
        const cfg = { enabled: true, initialized: true, supabaseUrl: 'https://mirror.invalid', supabaseAnonKey: 'test' };
        const remote = {memory_id: first.nodes[0].id, char_id: a.id, created_at: first.nodes[0].createdAt,
            content: text, room: 'living_room', similarity: 1};
        vi.stubGlobal('fetch', vi.fn(async () => Response.json([remote, {...remote, memory_id:'normal'}])));
        try {
            const search = () => searchVectors(cfg, [1,0,0], a.id);
            expect(await search()).toHaveLength(2);
            remote.content = '旧文本';
            expect(await search()).toHaveLength(1);
            remote.content = text;
            await revokePenMemories(first);
            expect((await search()).map(r => r.memoryId)).toEqual(['normal']);
            expect((await fetchRemoteByRoom(cfg, a.id, 'living_room')).map(r => r.id)).toEqual(['normal']);
        } finally { vi.unstubAllGlobals(); }
    });
    it.each(['theater', 'parallel'] as const)('%s 只在确认后保存正文、向量、神经链接和作品关联，不触碰聊天', async mode => {
        if (mode === 'parallel') work = await createPenWork({ ...draft, mode, authorId: a.id });
        await expectEmpty();
        expect(api).not.toHaveBeenCalled();
        const entry = await save();
        expect(entry).toMatchObject({ workId: work.id, charId: a.id, date, missing: 0 });
        expect(entry.nodes).toHaveLength(1);
        const id = entry.nodes[0].id;
        expect((await live()).memoryLinks).toEqual([expect.objectContaining({charId: a.id, date, nodeIds: [id]})]);
        const node = await MemoryNodeDB.getById(id);
        expect(node).toMatchObject({ charId: a.id, content: text, embedded: true });
        expect(getLocalDateKey(new Date(node!.createdAt))).toBe(date);
        expect((await MemoryVectorDB.getByMemoryId(id))?.charId).toBe(a.id);
        expect((await archived())).toEqual(expect.arrayContaining([old, expect.objectContaining({
            date, summary: text, palaceMemoryId: id,
        })]));
        expect(await archived(b)).toEqual([old]);
        expect(await DB.countMessagesByCharId(a.id)).toBe(0);
        expect((await DB.getCharacter(a.id))!.hideBeforeMessageId).toBe(88);
        expect(localStorage.getItem('mp_lastMsgId_' + a.id)).toBe('77');
        expect(api).toHaveBeenCalledTimes(1);
        expect(api.mock.calls[0][1]).toMatchObject(embedding);
    });

    it('空白、错误归属、非法日期和不可用作品均不写入', async () => {
        await expect(save(a, [])).rejects.toThrow();
        await expect(save(a, [memory(a, '  ')])).rejects.toThrow();
        await expect(save(a, [memory(), memory(a, ' ' + text)])).rejects.toThrow();
        await expect(save(a, [memory(b)])).rejects.toThrow();
        await expect(savePenMemories({work, char: a, nodes: [memory()], date: '2025-02-30', embedding})).rejects.toThrow();
        const blocked = await createPenWork({...draft, mode: 'request', authorId: a.id});
        await expect(savePenMemories({work: blocked, char: a, nodes: [memory()], date, embedding})).rejects.toThrow();
        expect(api).not.toHaveBeenCalled();
        await expectEmpty();
        expect(await archived(b)).toEqual([old]);
    });

    it('同一角色同一作品重复确认不会追加，另一个角色独立保留', async () => {
        const first = await save();
        work = await live();
        await expect(save()).rejects.toThrow();
        const second = await save(b);
        expect(await listPenMemories(work.id)).toHaveLength(2);
        expect(await archived(a)).toHaveLength(2);
        expect(await archived(b)).toHaveLength(2);
        await revokePenMemories(first);
        expect((await listPenMemories(work.id)).map(m => m.charId)).toEqual([b.id]);
        expect(await archived(a)).toEqual([old]);
        expect(await archived(b)).toHaveLength(2);
        expect(await MemoryVectorDB.getByMemoryId(first.nodes[0].id)).toBeUndefined();
        expect(await MemoryNodeDB.getById(second.nodes[0].id)).toMatchObject({charId: b.id, content: text});
    });

    it('并发确认只允许一份回执和一个向量', async () => {
        await Promise.allSettled([save(), save()]);
        expect(await listPenMemories(work.id)).toHaveLength(1);
        expect(await MemoryNodeDB.getByCharId(a.id)).toHaveLength(1);
        expect(await MemoryVectorDB.getAllByCharId(a.id)).toHaveLength(1);
        expect(await archived()).toHaveLength(2);
    });

    it('向量失败或缺失不留半份回忆，修改失败保留原文', async () => {
        api.mockRejectedValueOnce(new Error('无法连接'));
        await expect(save()).rejects.toThrow();
        await expectEmpty();
        api.mockResolvedValueOnce([]);
        await expect(save()).rejects.toThrow();
        await expectEmpty();
        const original = await save();
        work = await live();
        api.mockRejectedValueOnce(new Error('无法连接'));
        await expect(savePenMemories({ work, char: a, date, previous: original, embedding,
            nodes: [{ ...original.nodes[0], content: '喝了热茶。' }] })).rejects.toThrow();
        expect((await listPenMemories(work.id))[0].nodes[0].content).toBe(text);
        expect(await archived()).toEqual(expect.arrayContaining([expect.objectContaining({summary: text})]));
    });

    it('只为改动正文的节点重新向量化，日期修改不重算，旧页面不能覆盖或撤销', async () => {
        const first = await save(a, [memory(), memory(a, '我们喝了热茶。')]);
        const newer = '我把窗框四周贴好了。';
        const updated = await savePenMemories({ work: await live(), char: a, date, previous: first, embedding,
            nodes: first.nodes.map(n => n.content === text ? { ...n, content: newer } : n) });
        expect(updated.revision).not.toBe(first.revision);
        expect(api.mock.calls[1][0].map(n => n.content)).toEqual([newer]);
        const next = await savePenMemories({ work: await live(), char: a, date: '2025-12-29',
            previous: updated, nodes: updated.nodes, embedding });
        expect(api).toHaveBeenCalledTimes(2);
        const fragments = await archived();
        expect(fragments).toHaveLength(3);
        expect(fragments).toContainEqual(old);
        expect(fragments).toContainEqual(expect.objectContaining({ summary: newer, date: next.date }));
        await expect(savePenMemories({ work: await live(), char: a, date, previous: first,
            nodes: first.nodes, embedding })).rejects.toThrow();
        await expect(revokePenMemories(first)).rejects.toThrow();
        expect((await listPenMemories(work.id))[0].revision).toBe(next.revision);
        await revokePenMemories(next);
        await expectEmpty();
    });

    it('源稿删除先保护关联，撤回清理向量和双向关联后可删稿', async () => {
        const saved = await save();
        const id = saved.nodes[0].id;
        const other = memory(a, '散步。');
        await MemoryNodeDB.save(other);
        await MemoryLinkDB.save({ id: id + '-in', sourceId: other.id, targetId: id, type: 'temporal', strength: 0.8 });
        await MemoryLinkDB.save({ id: id + '-out', sourceId: id, targetId: other.id, type: 'person', strength: 0.4 });
        await expect(removePenWork(await live())).rejects.toThrow();
        await revokePenMemories(saved);
        expect(await MemoryLinkDB.getByNodeId(id)).toEqual([]);
        expect(await MemoryNodeDB.getById(other.id)).toMatchObject({ content: other.content });
        expect(await MemoryNodeDB.getById(id)).toBeUndefined();
        expect(await MemoryVectorDB.getByMemoryId(id)).toBeUndefined();
        expect(await archived()).toEqual([old]);
        expect(api).toHaveBeenCalledTimes(1);
        await removePenWork(await live());
        expect(await live()).toBeUndefined();
    });

    it('向量请求期间角色停用记忆或原稿变化，迟到结果无权写入', async () => {
        api.mockImplementationOnce(async () => {
            await DB.saveCharacter({ ...a, memoryPalaceEnabled: false });
            return [vector(text)];
        });
        await expect(save()).rejects.toThrow();
        await expectEmpty();
        await DB.saveCharacter(a);
        api.mockImplementationOnce(async () => {
            await updatePenWork(work, { body: '已改稿' });
            return [vector(text)];
        });
        await expect(save()).rejects.toThrow();
        await expectEmpty();
        expect((await live()).body).toBe('已改稿');
    });

    it('向量请求期间新添的同日档案不会在提交和撤回时丢失', async () => {
        const recent = { id: 'recent', date, summary: '聊天刚记录的事' };
        api.mockImplementationOnce(async () => {
            await DB.saveCharacter({ ...a, memories: [old, recent] });
            return [vector(text)];
        });
        const entry = await save();
        expect(await archived()).toEqual(expect.arrayContaining([old, recent]));
        await revokePenMemories(entry);
        expect(await archived()).toEqual([old, recent]);
    });

    it('宫殿节点已从别处删除，能看出缺失并撤回剩余关联', async () => {
        const first = await save();
        await MemoryNodeDB.delete(first.nodes[0].id);
        const [missing] = await listPenMemories(work.id);
        expect(missing).toMatchObject({ missing: 1, nodes: [] });
        await revokePenMemories(missing);
        await expectEmpty();
    });

    it('撤回只匹配当前作品及角色，不会误删同一角色的另一篇故事', async () => {
        const first = await save();
        work = await createPenWork({ ...draft, mode: 'parallel', authorId: a.id });
        const other = await save(a, [memory(a, '我们喝了热茶。')]);
        await revokePenMemories(first);
        expect((await listPenMemories(work.id))[0].revision).toBe(other.revision);
        expect(await archived()).toHaveLength(2);
        expect(await archived()).toContainEqual(expect.objectContaining({ palaceMemoryId: other.nodes[0].id }));
        expect(await MemoryVectorDB.getByMemoryId(other.nodes[0].id)).toBeDefined();
        expect(await MemoryVectorDB.getByMemoryId(first.nodes[0].id)).toBeUndefined();
    });
});
