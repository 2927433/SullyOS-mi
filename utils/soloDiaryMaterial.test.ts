import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Agreement, CharacterProfile, DailySchedule, Message, UserProfile } from '../types';
import * as chats from './chatContextRange';
import { DB } from './db';
import * as meals from './meals';
import { MemoryNodeDB } from './memoryPalace/db';
import type { MemoryNode } from './memoryPalace/types';
import { buildDiaryMessages, collectDiaryMaterial } from './soloDiaryMaterial';

const char = {
    id: 'writer', name: '小森', systemPrompt: '植物学者', worldview: '深秋的海岛',
    customTimezoneEnabled: true, customTimezone: 'America/New_York',
    scheduleFeatureEnabled: true, memoryPalaceEnabled: true,
} as CharacterProfile;
const user = { name: '阿棠', bio: '喜欢山茶花' } as UserProfile;
const date = '2026-10-16';
const morning = Date.parse('2026-10-16T13:00:00Z');
const now = new Date('2026-10-17T03:05:00Z'); // 23:05 on the 16th for the writer
const late = Date.parse('2026-10-17T03:06:00Z');
const next = Date.parse('2026-10-17T04:01:00Z');
const message = (content: string, extra: Partial<Message> = {}): Message =>
    ({ id: 1, charId: char.id, type: 'text', role: 'assistant', timestamp: morning, content, ...extra });
const node = (content: string, extra: Partial<MemoryNode> = {}) =>
    ({ charId: char.id, content, embedded: true, createdAt: morning, importance: 8, ...extra } as MemoryNode);
const collect = (owner = char, at = now) => collectDiaryMaterial(owner, user, date, at);

describe('私人日记按角色当地日期取材', () => {
    beforeEach(() => {
        vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No network permitted'));
        vi.spyOn(chats, 'loadCharacterContextMessages').mockResolvedValue([]);
        vi.spyOn(DB, 'getDailySchedule').mockResolvedValue(null);
        vi.spyOn(DB, 'getAgreementsByCharId').mockResolvedValue([]);
        vi.spyOn(meals, 'readMealWindows').mockResolvedValue([]);
        vi.spyOn(MemoryNodeDB, 'getByCharId').mockResolvedValue([]);
    });
    afterEach(() => {
        expect(globalThis.fetch).not.toHaveBeenCalled();
        vi.restoreAllMocks();
    });

    it('只取可见私聊、已到时段、本人餐桌，日常寒暄和计划本身不触发有感而写', async () => {
        vi.mocked(chats.loadCharacterContextMessages).mockResolvedValue([
            message('早上好', { role: 'user' }), message('晚安', { timestamp: now.getTime() }),
            message('漏出昨天', { timestamp: Date.parse('2026-10-16T03:59:00Z') }),
            message('漏出一分钟后', { timestamp: late }), message('漏出群聊', { groupId: 'g' }),
            message('漏出隐藏', { metadata: { hidden: true } }), message('漏出系统', { role: 'system' }),
            message('漏出他人', { charId: 'other' }), message('漏出图片数据', { type: 'image' }),
        ]);
        vi.mocked(DB.getDailySchedule).mockResolvedValue({
            id: 'today', charId: char.id, date, generatedAt: morning,
            slots: [{ startTime: '09:00', activity: '海边采样', innerThought: '漏出预写' },
                { startTime: '23:06', activity: '漏出夜间散步' }],
            flowNarrative: { '09:00': '漏出计划旁白' },
        });
        vi.mocked(meals.readMealWindows).mockResolvedValue([
            { charId: char.id, date, time: '12:00', kind: '午餐', food: '米饭' },
            { date, time: '17:00', food: '漏出用户晚饭' },
            { charId: 'other', date, time: '18:00', food: '漏出他人的餐桌' },
            { charId: char.id, date, time: '23:06', food: '漏出夜宵' },
            { charId: char.id, date: '2026-10-17', time: '07:00', food: '漏出明天' },
        ] as meals.Meal[]);
        const result = await collect();
        expect(chats.loadCharacterContextMessages).toHaveBeenCalledWith(char);
        expect(DB.getDailySchedule).toHaveBeenCalledWith(char.id, date);
        expect(result.logs).toContain('阿棠：早上好');
        expect(result.logs).toContain('小森：晚安');
        expect(result.schedule).toContain('海边采样');
        expect(result.life).toContain('米饭');
        expect(result.inspired).toBe(false);
        expect(JSON.stringify(result)).not.toContain('漏出');
    });

    it('可凭有分量的对话或单次明显事件触发', async () => {
        const greetings = Array.from({ length: 40 }, () => message('嗯'));
        vi.mocked(chats.loadCharacterContextMessages).mockResolvedValue([...greetings, message('终于收到了录取通知书！'), ...greetings]);
        const event = await collect();
        expect(event.inspired).toBe(true);
        expect(event.logs).toContain('终于收到了录取通知书！');
        expect(event.logs.split('\n')).toHaveLength(32);
        vi.mocked(chats.loadCharacterContextMessages).mockResolvedValue([
            message('前几天在海边捡到的那些贝壳，你说留下来做风铃还来得及吗？', { role: 'user' }),
            message('工作台上已经摆了好久了，想找个不下雨的下午来试试。'),
            message('我也攒了一堆，你要是喜欢，周末给你送来一盒。', { role: 'user' }),
            message('那就这么定了，我们先从有孔的那几只做起吧，串成一排。'),
        ]);
        expect((await collect()).inspired).toBe(true);
    });

    it('补写只保留当天打卡，不拿后来改名、总进度和后续打卡', async () => {
        const row = { kind: 'plan', charId: char.id, title: '漏出后来改名', progress: 100, createdAt: morning,
            updatedAt: next, checkins: [{ date, note: '完成初稿', progress: 30 },
                { date: '2026-10-17', note: '漏出终稿', progress: 100 }] } as Agreement;
        vi.mocked(DB.getAgreementsByCharId).mockResolvedValue([row, {
            ...row, charId: 'other', checkins: [{ id: 'other', date, note: '漏出别人的计划' }],
        }]);
        vi.mocked(DB.getDailySchedule).mockResolvedValue({ date, charId: char.id, generatedAt: next,
            slots: [{ startTime: '01:00', activity: '漏出后来重排' }] } as DailySchedule);
        expect((await collect()).inspired).toBe(false);
        const result = await collect(char, new Date(next));
        expect(result.inspired).toBe(true);
        expect(result.life).toContain('完成初稿 30%');
        expect(JSON.stringify(result)).not.toMatch(/漏出|100%/);
    });

    it('本地按日取事件记忆，排除作废、群聊、其他人和未来资料', async () => {
        vi.mocked(MemoryNodeDB.getByCharId).mockResolvedValue([
            node('修好了旧船'), node('漏出群聊', { groupId: 'g' }), node('漏出已封存', { archived: true }),
            node('漏出他人', { charId: 'other' }), node('漏出将来', { createdAt: late }),
            node('漏出旧事', { createdAt: morning - 86400000 }), node('漏出月末', { isBoxSummary: true }),
            node('漏出后来才知道的事', { relativeTimeAnchor: { source: 'message', dateKey: '2026-10-17' } }),
        ]);
        const result = await collect();
        expect(result).toMatchObject({ inspired: true, life: '当天的记忆片段：修好了旧船' });
    });

    it('尊重记忆和日程开关，传统日度记忆只读开启月份且已结束的目标日', async () => {
        const owner = { ...char, memoryPalaceEnabled: false, scheduleFeatureEnabled: false,
            activeMemoryMonths: ['2026-10'], memories: [
                { id: 'a', date: '2026年10月16日', summary: '做了一只纸船' },
                { id: 'b', date: '2026-10-17', summary: '漏出明天' },
            ] };
        expect((await collect(owner)).life).toBe('');
        expect((await collect(owner, new Date(next))).life).toBe('当天的记忆片段：做了一只纸船');
        expect((await collect({ ...owner, activeMemoryMonths: [] }, new Date(next))).life).toBe('');
        expect(DB.getDailySchedule).not.toHaveBeenCalled();
        expect(MemoryNodeDB.getByCharId).not.toHaveBeenCalled();
    });

    it('拒绝角色当地尚未到达的日期，无需查库', async () => {
        await expect(collectDiaryMaterial(char, user, '2026-10-17', now)).rejects.toThrow();
        await expect(collectDiaryMaterial(char, user, '2026-02-30', now)).rejects.toThrow();
        expect(chats.loadCharacterContextMessages).not.toHaveBeenCalled();
    });

    it('补写保留原人设、用户和世界书的关键词与深度，隔离聊天缓存和当前状态', async () => {
        const owner: CharacterProfile = {
            ...char, selfInsights: ['漏出后来的领悟'], refinedMemories: { '2026-10': '漏出本月总结' },
            memoryPalaceInjection: '漏出实时召回', roomPlatesInjection: '漏出门牌',
            mountedWorldbooks: [
                { id: 'a', title: '日记', position: 1, constant: true, content: '雨季已过' },
                { id: 'b', title: '海边', position: 4, key: ['灯塔'], constant: false, content: '{{char}}和{{user}}看海' },
                { id: 'c', title: '隐藏', position: 4, disable: true, constant: true, content: '漏出禁用' },
            ],
        };
        const request = await buildDiaryMessages(owner, user, date, '灯塔边的故事');
        const serialized = JSON.stringify(request);
        for (const text of ['植物学者', '深秋的海岛', '喜欢山茶花', '雨季已过', '小森和阿棠看海', date]) {
            expect(serialized.split(text)).toHaveLength(2);
        }
        expect(serialized).not.toMatch(/漏出|当前时间/);
        expect(DB.getDailySchedule).not.toHaveBeenCalled();
        expect(DB.getAgreementsByCharId).not.toHaveBeenCalled();
    });
});
