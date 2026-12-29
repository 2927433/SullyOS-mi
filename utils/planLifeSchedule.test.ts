import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Agreement, CharacterProfile, DailySchedule, ScheduleSlot, UserProfile } from '../types';
import { elapsedPlanSlots, schedulePlanLinks } from './planLifeSchedule';
import { generateDailyScheduleForChar } from './scheduleGenerator';
import { DB } from './db';
import { getPlanLifePreferences } from './planLife';

vi.mock('./memoryPalace/pipeline', () => ({ injectMemoryPalace: vi.fn() }));
vi.mock('./chatContextRange', () => ({ loadCharacterContextRange: async () => ({ messages: [] }) }));
vi.mock('./context', () => ({ ContextBuilder: { buildCharacterRequest: (_: unknown, messages: unknown) => messages } }));
vi.mock('./planLife', () => ({ getPlanLifePreferences: vi.fn() }));

const plan: Agreement = {
    id: 'a1', charId: 'a', title: '画一组街景', kind: 'plan', status: 'active', progress: 20,
    createdAt: 1, updatedAt: 2, description: '一段不该重复的长描述', cover: 'data:image/png;base64,abc',
};
const excluded: Agreement[] = [
    { ...plan, id: 'a2', title: '旧项目', status: 'archived' },
    { ...plan, id: 'a3', title: '已经做完', progress: 100 },
    { ...plan, id: 'a4', title: '今晚吃饭', kind: 'schedule' },
    { ...plan, id: 'b1', title: '他人目标', charId: 'b' },
];
const plans = [...excluded, plan];
const day = (...slots: ScheduleSlot[]): DailySchedule => ({
    charId: 'a', id: 'a_2026-12-31', date: '2026-12-31', generatedAt: 3, slots,
});
const slot = { startTime: '09:30', activity: '写生', description: '在窗边勾勒街道', planId: 'a1' };

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('日程对接角色长期计划', () => {
    it('只带本人的进行中长期计划索引，短编号只在这次请求里有效', () => {
        const links = schedulePlanLinks(plans, 'a');
        expect(links.prompt).toContain('["p1","画一组街景","20%"]');
        for (const hidden of [...excluded.map(p => p.title), plan.description!, plan.cover!]) {
            expect(links.prompt).not.toContain(hidden);
        }
        expect(links.resolve('p1')).toBe(plan.id);
        for (const id of ['p2', 'b1', null, ['p1']]) expect(links.resolve(id)).toBeUndefined();
        expect(schedulePlanLinks(excluded, 'a').prompt).toBe('');
    });

    it.each(['schedule', 'auto', 'chat'] as const)('使用同一次日程请求，校验并落库关联项 · %s', async mode => {
        vi.mocked(getPlanLifePreferences).mockReturnValue({ mode, presetId: 'preset' });
        const read = vi.spyOn(DB, 'getAgreementsByCharId').mockResolvedValue(plans);
        vi.spyOn(DB, 'getScheduleCoverImage').mockResolvedValue(null);
        vi.spyOn(DB, 'getDailySchedule').mockResolvedValue(null);
        vi.spyOn(DB, 'getEmojis').mockResolvedValue([]);
        const save = vi.spyOn(DB, 'saveDailySchedule').mockResolvedValue(undefined);
        const content = JSON.stringify({ slots: [
            { ...slot, planId: 'p1' },
            { startTime: '13:00', activity: '休息', planId: 'b1' },
        ] });
        const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content } }] })));
        vi.stubGlobal('fetch', fetch);
        const result = await generateDailyScheduleForChar(
            { id: 'a', name: '青荷', scheduleFeatureEnabled: true } as CharacterProfile,
            { name: '月' } as UserProfile, { baseUrl: 'https://test.invalid', apiKey: 'test', model: 'test' }, true,
        );
        expect(fetch).toHaveBeenCalledOnce();
        expect(save).toHaveBeenCalledWith(result);
        expect(getPlanLifePreferences).toHaveBeenCalledWith('a');
        const prompt = JSON.parse(fetch.mock.calls[0][1].body).messages[0].content;
        if (mode === 'chat') {
            expect(read).not.toHaveBeenCalled();
            expect(prompt).not.toContain('planId');
            expect(result?.slots[0].planId).toBeUndefined();
        } else {
            expect(read).toHaveBeenCalledWith('a');
            expect(prompt).toContain('planId');
            expect(result?.slots[0].planId).toBe('a1');
        }
        expect(result?.slots[1].planId).toBeUndefined();
    });
});

describe('按角色当地时刻筛选可判断的日程', () => {
    it('排除未来时段，留足 30 分钟，日终补看才包含深夜最后一段', () => {
        const late = { ...slot, startTime: '23:50' };
        const today = day(late, { ...slot, innerThought: '不用带入' });
        expect(elapsedPlanSlots(today, plans, '05:00')).toEqual([]);
        expect(elapsedPlanSlots(today, plans, '09:59')).toEqual([]);
        expect(elapsedPlanSlots(today, plans, '10:00')).toEqual([slot]);
        expect(elapsedPlanSlots(today, plans, '23:59')).toEqual([slot]);
        expect(elapsedPlanSlots(today, plans, '24:00')).toEqual([slot, late]);
        expect(today.slots[0]).toBe(late);
    });
    it('不足半小时时等待下一个活动开始', () => {
        const today = day(slot, { startTime: '09:45', activity: '出门' });
        expect(elapsedPlanSlots(today, plans, '09:44')).toEqual([]);
        expect(elapsedPlanSlots(today, plans, '09:45')).toEqual([slot]);
    });
    it('日程缺失、时刻非法或重复、计划已结束或归属不符时跳过', () => {
        expect(elapsedPlanSlots(null, plans, '11:00')).toEqual([]);
        expect(elapsedPlanSlots(day(slot), plans, '25:00')).toEqual([]);
        expect(elapsedPlanSlots(day({ ...slot, startTime: '09:99' }), plans, '11:00')).toEqual([]);
        expect(elapsedPlanSlots(day(slot, slot), plans, '11:00')).toEqual([]);
        expect(elapsedPlanSlots(day(slot), excluded, '11:00')).toEqual([]);
        for (const p of excluded) {
            expect(elapsedPlanSlots(day({ ...slot, activity: plan.title, planId: p.id }), plans, '11:00')).toEqual([]);
        }
    });
    it('旧日程只接受唯一明确的完整标题，不猜测关键词', () => {
        const older = day({ startTime: slot.startTime, activity: '练习', description: '今天接着画一组街景' });
        expect(elapsedPlanSlots(older, plans, '11:00')[0].planId).toBe(plan.id);
        expect(elapsedPlanSlots(older, [...plans, { ...plan, id: 'dup' }], '11:00')).toEqual([]);
        expect(elapsedPlanSlots(day({ startTime: '08:00', activity: '画街景' }), plans, '11:00')).toEqual([]);
    });
});
