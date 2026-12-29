// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CharacterProfile, Message } from '../types';
import { DB } from './db';
import { planLifeBackground } from './planLifeBackground';

const char: CharacterProfile = {
    id: 'artist', name: '青禾', description: '', avatar: '', systemPrompt: '', memories: [],
    contextRangePolicyVersion: 1, customTimezoneEnabled: true, customTimezone: 'America/New_York',
};
const review = (settings: Partial<CharacterProfile> = {}) =>
    planLifeBackground({ ...char, ...settings }, '2026-12-29', '21:00');
const msg = (id: number, content: string, fields: Partial<Message> = {}): Message => ({
    id, charId: char.id, timestamp: Date.parse('2026-12-30T01:55:00Z') + id * 1000,
    role: 'assistant', type: 'text', content, ...fields,
});
const history = (...messages: Message[]) => vi.spyOn(DB, 'getRecentMessagesWithCount')
    .mockResolvedValue({ messages, totalCount: messages.length });

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T05:00Z'));
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('禁止联网'));
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
});

it('按角色当地时间筛选私聊，区分本人和对方，排除后续、其他场景和非文字资料', async () => {
    history(
        msg(1, '远期旧话', { timestamp: Date.parse('2026-12-22T09:00Z') }),
        msg(2, '你想学画画吗？', { role: 'user', metadata: { debug: '隐藏字段' } }),
        msg(3, '我想学水彩。', { timestamp: Date.parse('2026-12-30T02:00:50Z') }),
        msg(4, '尚未说过', { timestamp: Date.parse('2026-12-30T02:01:00Z') }),
        msg(5, '次日', { timestamp: Date.parse('2026-12-30T06:00Z') }),
        msg(6, '群聊', { groupId: 'g' }), msg(7, '他人私聊', { charId: 'other' }),
        msg(8, '提示', { role: 'system' }), msg(9, '图片', { type: 'image' }),
        msg(10, '隐藏', { metadata: { hidden: true } }), msg(11, '[[ACTION:ADD_EVENT]]'),
        msg(12, '地址 blobref:secret'), msg(13, '订单', { metadata: { shijiOrder: {} } }),
        ...['home', 'call', 'story_theater_memory', 'date'].map((source, i) => msg(14 + i, source, { metadata: { source } })),
    );
    expect(await review()).toEqual(['2026-12-29 20:55 对方：你想学画画吗？', '2026-12-29 21:00 TA：我想学水彩。']);
    expect(fetch).not.toHaveBeenCalled();
});

it('在时间和内容筛选之前执行断点与归档水位，读取不修复或写入水位', async () => {
    history(msg(1, '不应回看'), msg(2, '不应回看'), msg(3, '开始素描'));
    expect(await review({ contextUserStartMessageId: 3 })).toEqual(['2026-12-29 20:55 TA：开始素描']);
    const cfg = { contextRangeMode: 'adaptive', autoArchiveEnabled: true } as const;
    vi.spyOn(DB, 'getAssetRaw').mockResolvedValue({ msgId: 2 });
    expect(await review(cfg)).toEqual(['2026-12-29 20:55 TA：开始素描']);
    expect(localStorage.getItem('mp_lastMsgId_artist')).toBeNull();
    localStorage.setItem('mp_lastMsgId_artist', '3');
    expect(await review(cfg)).toEqual([]);
});

it('只取可见且已过去的日记和上月摘要，不暴露未激活的明细或无日期的召回缓存', async () => {
    history();
    expect(await review({
        memoryPalaceEnabled: true, memoryPalaceInjection: '时间不明的缓存',
        activeMemoryMonths: ['2026-12'],
        memories: [
            { id: 'a', date: '2026-12-29', summary: '时间不明的当天日记' },
            { id: 'b', date: '2026年12月8日', summary: '报名了画室' },
            { id: 'c', date: '2026-11-30', summary: '关闭的详细记忆' },
            { id: 'd', date: '2026-12-30', summary: '明天' },
        ],
        refinedMemories: { '2026-11': '开始喜欢画画', '2026-12': '本月尚未结束', '2026-09': '很久以前' },
    })).toEqual(['2026-11 月度记忆：开始喜欢画画', '2026-12-08 记忆：报名了画室']);
});

it('仅保留两条回忆和四条短消息，含时间与换行小于 550 字', async () => {
    history(...Array.from({ length: 10 }, (_, i) => msg(i, i + '画'.repeat(1000))));
    const lines = await review({
        activeMemoryMonths: ['2026-12'],
        memories: [23, 24, 25].map(day => ({ id: String(day), date: '2026-12-' + day, summary: '素描'.repeat(500) })),
    });
    expect(lines.length).toBe(6);
    expect(lines[0]).toContain('2026-12-24');
    expect(lines[2]).toContain('TA：6');
    expect(lines.join('\n').length).toBeLessThan(550);
});

it('无效时间或读取异常不会退回未经筛选的资料', async () => {
    const read = history().mockRejectedValue(new Error('db failed'));
    expect(await planLifeBackground(char, '2026-12-29', '25:00')).toEqual([]);
    expect(read).not.toHaveBeenCalled();
    expect(await review()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
});
