// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, GuidebookSession } from '../types';
import { DB } from './db';
import { hasGuideMemory, saveGuideMemory } from './guideMemory';
import { MemoryNodeDB, MemoryVectorDB } from './memoryPalace/db';
import { runCognitiveDigestion } from './memoryPalace/digestion';
import { guideInsightId } from './memoryPalace/guideSource';
import { hybridSearch } from './memoryPalace/hybridSearch';
import { MEMORY_NODES_CHANGED } from './memoryPalace/nodeChanges';
import { collectBootstrapNodes, pickMaterialLines } from './memoryPalace/roomPlates';
import * as vectors from './memoryPalace/vectorStore';

const config = { baseUrl: 'https://invalid.test', apiKey: 'test', model: 'test', dimensions: 2 };
const observation = '失落时偏爱水果捞。';
let char: CharacterProfile;
let game: GuidebookSession;
const changed = vi.fn();
const save = () => saveGuideMemory(char.id, game.id, observation);
const notes = () => MemoryNodeDB.getByCharId(char.id);
const search = (charId: string) => hybridSearch('水果捞', charId, config, 10, undefined,
    { queryVector: new Float32Array([0, 1]), allVectors: [] });

beforeEach(async () => {
    char = { id: crypto.randomUUID(), name: '阿禾', description: '', systemPrompt: '', worldview: '',
        avatar: '', memoryPalaceEnabled: true, memories: [{ id: 'old', date: '2025-09-20', summary: '保留' }] };
    game = { id: crypto.randomUUID(), charId: char.id, status: 'ended', mode: 'manual', rounds: [],
        currentRound: 3, maxRounds: 3, createdAt: 1, lastPlayedAt: 2, initialAffinity: 10, currentAffinity: 20,
        endCard: { title: '虚构场景', charVerdict: '好', finalAffinity: 20, highlights: [], charNewInsight: '未确认原文' } };
    await DB.saveCharacter(char);
    await DB.saveGuidebookSession(game);
    changed.mockClear();
    window.addEventListener(MEMORY_NODES_CHANGED, changed);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('不应请求网络')));
});

afterEach(() => {
    window.removeEventListener(MEMORY_NODES_CHANGED, changed);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('攻略本 · 只记住手动确认的单人偏好', () => {
    it('结算不写记忆，重复确认只插入一次，宫殿编辑不会被旧页面覆盖', async () => {
        expect(await hasGuideMemory(char.id, game.id)).toBe(false);
        await Promise.all([save(), save()]);
        const rows = await notes();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ charId: char.id, embedded: false, room: 'user_room' });
        expect(rows[0].content).toContain('剧情虚构');
        expect(rows[0].content).toContain(observation);
        expect(rows[0].content).not.toContain('未确认原文');
        expect(await hasGuideMemory(char.id, game.id)).toBe(true);
        expect(await hasGuideMemory('other', game.id)).toBe(false);
        expect(changed).toHaveBeenCalledTimes(1);
        expect(await MemoryVectorDB.getAllByCharId(char.id)).toEqual([]);
        expect((await DB.getCharacter(char.id))?.memories).toEqual(char.memories);
        await MemoryNodeDB.save({ ...rows[0], content: '我已修改' });
        await save();
        expect((await notes())[0].content).toBe('我已修改');
        expect(fetch).not.toHaveBeenCalled();
    });

    it('无效内容、不同归属、多角色、未结算、禁用、已删除均拒绝', async () => {
        await expect(saveGuideMemory(char.id, game.id, '   ')).rejects.toThrow();
        for (const patch of [{ charId: 'other' }, { playStyle: 'rivals' as const },
            { participantIds: [char.id, 'other'] }, { participantIds: ['other'] },
            { status: 'playing' as const }, { endCard: undefined }]) {
            await DB.saveGuidebookSession({ ...game, ...patch });
            await expect(save()).rejects.toThrow();
        }
        await DB.saveGuidebookSession({ ...game, participantIds: [char.id] });
        await DB.saveCharacter({ ...char, memoryPalaceEnabled: false });
        await expect(save()).rejects.toThrow('开启记忆宫殿');
        await DB.saveCharacter(char);
        await DB.deleteGuidebookSession(game.id);
        await expect(save()).rejects.toThrow();
        expect(await notes()).toEqual([]);
        expect(changed).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it('事务中止不发布变更，也不阻塞手动重试', async () => {
        const original = IDBObjectStore.prototype.add;
        vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(function (this: IDBObjectStore, obj: unknown) {
            const req = original.call(this, obj);
            req.onsuccess = () => this.transaction.abort();
            return req;
        });
        await expect(save()).rejects.toThrow();
        expect(changed).not.toHaveBeenCalled();
        expect(await notes()).toEqual([]);
        await save();
        expect(await hasGuideMemory(char.id, game.id)).toBe(true);
    });

    it('本地关键词可找回，普通未向量化节点、其他角色和已归档发现仍不可见', async () => {
        expect(guideInsightId('a:b', 'c')).not.toBe(guideInsightId('a', 'b:c'));
        await save();
        const [record] = await notes();
        const ordinary = { ...record, id: 'normal-' + record.id };
        await MemoryNodeDB.save(ordinary);
        expect((await search(char.id)).map(hit => hit.node.id)).toEqual([record.id]);
        expect(await search('other')).toEqual([]);
        await MemoryNodeDB.save({ ...record, archived: true });
        expect(await search(char.id)).toEqual([]);
        await MemoryNodeDB.save({ ...ordinary, embedded: true });
        expect((await search(char.id)).map(hit => hit.node.id)).toEqual([ordinary.id]);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('不触发消化、门牌或补向量，普通节点照常进入处理', async () => {
        const embed = vi.spyOn(vectors, 'vectorizeAndStore').mockResolvedValue({ stored: 1, skipped: 0 });
        await save();
        const [record] = await notes();
        await runCognitiveDigestion(char.id, char.name, '', config, true, undefined, config);
        expect(embed).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
        const ordinary = { ...record, id: 'normal-' + char.id, content: '日常记录' };
        expect(pickMaterialLines([record, ordinary], 'user_room')).toEqual([ordinary.content]);
        expect(collectBootstrapNodes([record, ordinary], 'user_room').nodes).toEqual([ordinary]);
        await MemoryNodeDB.save({ ...ordinary, room: 'study' });
        await runCognitiveDigestion(char.id, char.name, '', config, true, undefined, config);
        expect(embed).toHaveBeenCalledTimes(1);
        expect(embed.mock.calls[0][0].map(n => n.id)).toEqual([ordinary.id]);
    });
});
