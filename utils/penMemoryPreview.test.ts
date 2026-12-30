// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, UserProfile } from '../types';
import { previewPenMemory } from './penMemoryPreview';
import { safeFetchJson } from './safeApi';
import { extractMemoriesFromBuffer } from './memoryPalace/extraction';

vi.mock('./safeApi', () => ({ safeFetchJson: vi.fn() }));

const request = vi.mocked(safeFetchJson);
const llm = { baseUrl: 'https://palace.invalid/v1/', model: 'palace-model', apiKey: 'mock-token' };
const char = {
    id: 'writer-a', name: '阿澈', writerPersona: '专用写作风格',
    memories: [{ id: 'existing', date: '2026-02-01', summary: '无关的旧记忆' }],
} as CharacterProfile;
const user = { name: '小舟' } as UserProfile;
const params = { char, user, date: '2026-03-21', llm, text: '阿澈给小舟修好了窗户。' };
const item = {
    charId: 'other', id: 'existing', content: '我给小舟修好了窗户。', room: 'living_room',
    tags: ['窗户'], importance: 6, mood: 'happy', date: '2026-03-22', pinDays: 4,
    relativeTimeSource: 'M0', sameAs: ['0'],
};
const reply = (content = JSON.stringify([item]), finish_reason = 'stop') => ({
    choices: [{ message: { content }, finish_reason }],
});
function body(i = 0) { return JSON.parse(String(request.mock.calls[i][1].body)); }

beforeEach(() => {
    request.mockReset().mockResolvedValue(reply());
    localStorage.clear();
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('笔友会 · 只预览回忆', () => {
    it('和私聊共用记忆宫殿规则与副 API，单篇只发所选素材，不请求向量或碰原档案', async () => {
        const noDb = vi.fn(() => { throw Error('预览不应打开数据库'); });
        vi.stubGlobal('indexedDB', { open: noDb });
        const before = JSON.stringify(params);
        const nodes = await previewPenMemory(params);
        expect(request).toHaveBeenCalledTimes(1);
        expect(request.mock.calls[0][0]).toBe('https://palace.invalid/v1/chat/completions');
        expect(request.mock.calls[0][4]?.appName).toBe('记忆宫殿');
        expect(body().model).toBe(llm.model);
        expect(body().messages[0].content).toContain('只提取阿澈亲历或明确知晓');
        expect(body().messages[1].content).toContain('[2026-03-21 12:00] '+params.text);
        expect(JSON.stringify(body())).not.toMatch(/专用写作风格|无关的旧记忆/);
        expect(nodes).toHaveLength(1);
        expect(nodes[0]).toMatchObject({ charId: char.id, content: item.content, tags: item.tags,
            room: item.room, mood: item.mood, importance: 6,
            createdAt: new Date(2026, 2, 21, 12).getTime(), pinnedUntil: null, embedded: false });
        expect(nodes[0].id).not.toBe(item.id);
        expect(nodes[0].relativeTimeAnchor).toBeUndefined();
        expect(before).toBe(JSON.stringify(params));
        expect(noDb).not.toHaveBeenCalled();
        await extractMemoriesFromBuffer([{
            id: 12, charId: char.id, type: 'text', role: 'assistant', content: '你好', timestamp: Date.now(),
        }], char.id, char.name, llm, undefined, user.name);
        const rules = (i: number) => body(i).messages[0].content.split('## 规则')[1];
        expect(rules(0)).toContain('第一人称叙事');
        expect(rules(0)).toEqual(rules(1));
    });

    it('保留超出单条聊天长度的段落，长文不遗漏尾部，预览去除重复内容', async () => {
        const text = '起'.repeat(6900) + '七千字以后的线索' + '中'.repeat(13000) + '\n' + '🪟'.repeat(10000) + '结尾';
        const result = await previewPenMemory({ ...params, text });
        expect(request).toHaveBeenCalledTimes(2);
        const chunks = [0, 1].map(i => body(i).messages[1].content.split('[2026-03-21 12:00] ')[1]);
        expect(chunks.join('')).toEqual(text);
        expect(result).toHaveLength(1);
    });

    it('某个分段返回残缺数组时不接受先前的结果', async () => {
        request.mockResolvedValueOnce(reply()).mockResolvedValueOnce(reply('[' + JSON.stringify(item) + ','));
        await expect(previewPenMemory({ ...params, text: '字'.repeat(25000) })).rejects.toThrow(/完整/);
        expect(request).toHaveBeenCalledTimes(2);
    });

    it('接受完整代码围栏，拒绝达到长度上限和尚未写完的条目', async () => {
        request.mockResolvedValueOnce(reply('```json\n' + JSON.stringify([item]) + '\n```'));
        expect(await previewPenMemory(params)).toHaveLength(1);
        request.mockResolvedValueOnce(reply(undefined, 'length'));
        await expect(previewPenMemory(params)).rejects.toThrow(/完整/);
        request.mockResolvedValueOnce(reply(JSON.stringify([item, { content: '漏字段' }])));
        await expect(previewPenMemory(params)).rejects.toThrow(/房间/);
    });

    it('空提取和请求失败明确区分，失败不自动补发', async () => {
        request.mockResolvedValueOnce(reply('[]'));
        await expect(previewPenMemory(params)).rejects.toThrow(/没有整理出/);
        request.mockRejectedValueOnce(new Error('离线'));
        await expect(previewPenMemory(params)).rejects.toThrow(/离线/);
        expect(request).toHaveBeenCalledTimes(2);
    });

    it('不接受无日期、空稿或空副 API 配置，不回退默认模型', async () => {
        await expect(previewPenMemory({ ...params, date: '2026-02-30' })).rejects.toThrow(/日期/);
        await expect(previewPenMemory({ ...params, text: '  ' })).rejects.toThrow(/正文/);
        await expect(previewPenMemory({ ...params, llm: { ...llm, apiKey: ' ' } })).rejects.toThrow(/副 API/);
        expect(request).not.toHaveBeenCalled();
    });

    it('取消会中断当前请求，不返回迟到的结果或继续下一批', async () => {
        const cancel = new AbortController();
        request.mockImplementationOnce(async (_url, init) => {
            expect(init.signal).toBe(cancel.signal);
            cancel.abort();
            return reply();
        });
        await expect(previewPenMemory({ ...params, signal: cancel.signal, text: '字'.repeat(25000) }))
            .rejects.toMatchObject({ name: 'AbortError' });
        await expect(previewPenMemory({ ...params, signal: cancel.signal })).rejects.toMatchObject({ name: 'AbortError' });
        expect(request).toHaveBeenCalledTimes(1);
    });
});
