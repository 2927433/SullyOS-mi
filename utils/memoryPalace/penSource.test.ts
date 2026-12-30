import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../../types';
import { runConsolidation } from './consolidation';
import { MemoryLinkDB, MemoryNodeDB, MemoryVectorDB } from './db';
import { runCognitiveDigestion } from './digestion';
import * as embedding from './embedding';
import { bindMemoriesIntoEventBox } from './eventBox';
import { buildLinks, strengthenCoActivated } from './links';
import { getAvailableMonths } from './migration';
import { forMemoryMaintenance, isPenMemory, PEN_MEMORY_PREFIX } from './penSource';
import { fetchRelatedMemoriesForExtraction } from './relatedMemories';
import { collectBootstrapNodes, pickMaterialLines } from './roomPlates';
import type { MemoryNode } from './types';
import { rebuildAllVectors, updateStoredMemoryNode } from './vectorStore';

const config = { baseUrl: 'https://invalid.test', apiKey: 'test', model: 'test', dimensions: 2 };

function node(charId: string, suffix: string, room: MemoryNode['room'] = 'living_room'): MemoryNode {
    const id = suffix + charId;
    return {
        id, charId, content: '记忆-' + id, room, tags: [], importance: 9, mood: 'happy',
        embedded: true, createdAt: Date.now(), lastAccessedAt: 0, accessCount: 0,
        origin: isPenMemory(id) ? 'system' : 'extraction',
    };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('笔友会回忆的可撤回性', () => {
    it('旧档案迁移和门牌身份上下文不会重新收录曾召回的笔友会独立回忆', () => {
        const daily = { id: 'a', summary: '日常', date: '2026-10-01' };
        const story = { id: 'b', summary: '故事', date: '2026-11-01', palaceMemoryId: 'pen_memory_story' };
        const profile = { memories: [daily, story], memoryPalaceInjection: '曾经召回故事' } as CharacterProfile;
        expect(getAvailableMonths(profile.memories!)).toEqual(['2026-10']);
        expect(forMemoryMaintenance(profile).memoryPalaceInjection).toBeUndefined();
        expect(profile.memoryPalaceInjection).toBe('曾经召回故事');
        const regular = { ...profile, memories: [daily] };
        expect(forMemoryMaintenance(regular)).toBe(regular);
    });

    it('通用编辑入口无法绕过原故事的确认直接改写正文', async () => {
        const story = node('edit', PEN_MEMORY_PREFIX);
        await MemoryNodeDB.save(story);
        const request = vi.spyOn(embedding, 'getEmbeddings').mockRejectedValue(new Error('不应发请求'));
        await expect(updateStoredMemoryNode(story.id, { content: '覆盖' }, config)).rejects.toThrow('笔友会');
        expect(request).not.toHaveBeenCalled();
        expect(await MemoryNodeDB.getById(story.id)).toEqual(story);
    });

    it('门牌增量整理与历史回填均不取笔友会原料，正常记忆仍可入选', () => {
        const story = node('plate', PEN_MEMORY_PREFIX, 'bedroom');
        const ordinary = node('plate', 'mem_', 'bedroom');
        expect(isPenMemory('pen_memory_saved')).toBe(true);
        expect(isPenMemory('mem_pen_memory_saved')).toBe(false);
        expect(pickMaterialLines([story, ordinary], 'bedroom')).toEqual([ordinary.content]);
        expect(collectBootstrapNodes([story, ordinary], 'bedroom', 1)).toEqual({ nodes: [ordinary], dropped: 0 });
    });

    it('只有笔友会回忆时不触发消化或生成额外的摘要', async () => {
        const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('不应发请求'));
        const memories = [node('digest', PEN_MEMORY_PREFIX), node('digest', PEN_MEMORY_PREFIX + 'self_', 'self_room')];
        await MemoryNodeDB.saveMany(memories);
        const digest = await runCognitiveDigestion('digest', '角色', '人设', config);
        expect(digest?.plateUpdated).toEqual([]);
        expect(request).not.toHaveBeenCalled();
        expect(await MemoryNodeDB.getByCharId('digest')).toEqual(memories);
    });

    it('自动提取关联跳过笔友会向量，也不占普通记忆的本地召回名额', async () => {
        vi.spyOn(embedding, 'getEmbeddings').mockResolvedValue([new Float32Array([1, 0])]);
        const story = node('refs', PEN_MEMORY_PREFIX);
        const ordinary = node('refs', 'mem_');
        await MemoryNodeDB.saveMany([story, ordinary]);
        await MemoryVectorDB.save({ memoryId: story.id, charId: 'refs', vector: [1, 0], dimensions: 2 });
        await MemoryVectorDB.save({ memoryId: ordinary.id, charId: 'refs', vector: [1, 1], dimensions: 2 });
        const refs = await fetchRelatedMemoriesForExtraction(['一起看海'], 'refs', config, { perQueryTopK: 1 });
        expect(refs.map(ref => ref.id)).toEqual([ordinary.id]);
    });

    it('事件盒与自动关联均跳过笔友会，普通记忆照常整理', async () => {
        const story = node('links', PEN_MEMORY_PREFIX);
        const ordinary = node('links', 'mem_');
        await MemoryNodeDB.saveMany([story, ordinary]);
        expect(await bindMemoriesIntoEventBox('links', [
            { newMemoryId: ordinary.id, existingMemoryId: story.id },
            { newMemoryId: story.id, existingMemoryId: ordinary.id },
        ], [])).toEqual(new Set());
        expect(await buildLinks([ordinary], [story])).toEqual([]);
        await strengthenCoActivated([story.id, ordinary.id]);
        expect(await MemoryLinkDB.getBySourceId(story.id)).toEqual([]);
        expect((await runConsolidation('links')).promoted).toEqual([ordinary.id]);
        expect(await MemoryNodeDB.getById(story.id)).toEqual(story);
    });

    it('召回计数不会覆盖并发编辑，也不会把撤回的旧记忆重新写回', async () => {
        const story = node('touch', PEN_MEMORY_PREFIX);
        await MemoryNodeDB.save(story);
        await Promise.all([MemoryNodeDB.touchAccess(story.id), MemoryNodeDB.touchAccess(story.id)]);
        expect((await MemoryNodeDB.getById(story.id))?.accessCount).toBe(2);
        await Promise.all([MemoryNodeDB.touchAccess(story.id), MemoryNodeDB.save({ ...story, content: '已修改' })]);
        expect((await MemoryNodeDB.getById(story.id))?.content).toBe('已修改');
        await Promise.all([MemoryNodeDB.touchAccess(story.id), MemoryNodeDB.delete(story.id)]);
        expect(await MemoryNodeDB.getById(story.id)).toBeUndefined();
    });

    it('向量重建期间撤回、编辑的回忆不再写入旧向量，未变化的仍可重建', async () => {
        const removed = node('rebuild', PEN_MEMORY_PREFIX + 'remove_');
        const edited = node('rebuild', PEN_MEMORY_PREFIX + 'edit_');
        const unchanged = node('rebuild', PEN_MEMORY_PREFIX + 'keep_');
        await MemoryNodeDB.saveMany([removed, edited, unchanged]);
        vi.spyOn(embedding, 'getEmbeddings').mockImplementationOnce(async texts => {
            await MemoryNodeDB.delete(removed.id);
            await MemoryNodeDB.save({ ...edited, content: '新正文' });
            await MemoryVectorDB.save({ memoryId: edited.id, charId: 'rebuild', vector: [0, 1], dimensions: 2 });
            return texts.map(() => new Float32Array([1, 0]));
        });
        expect(await rebuildAllVectors('rebuild', config)).toEqual({ rebuilt: 1 });
        expect(await MemoryVectorDB.getByMemoryId(removed.id)).toBeUndefined();
        expect((await MemoryVectorDB.getByMemoryId(edited.id))?.vector).toEqual(new Float32Array([0, 1]));
        expect((await MemoryVectorDB.getByMemoryId(unchanged.id))?.vector).toEqual(new Float32Array([1, 0]));
    });
});
