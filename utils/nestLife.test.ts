// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Agreement, CharacterProfile, ScheduleSlot } from '../types';
import { DB } from './db';
import { MEAL_BOOK_KEY } from './meals';
import { loadNestLife, loadNestPresence } from './nestLife';
import { SHIJI_ORDERS } from './shijiTypes';
import { soloDiaryKey } from './soloDiary';

const char = {
    id: 'nest-world-a', scheduleFeatureEnabled: true, customTimezoneEnabled: true, customTimezone: 'America/New_York',
} as CharacterProfile;
const other = { ...char, id: 'nest-world-b' };
const day = '2026-12-29';
const at = new Date('2026-12-30T01:15:00Z'); // 20:15 on 29th in New York
const now = at.getTime();
const schedule = (slots: ScheduleSlot[], generatedAt = Date.parse(day + 'T13:08Z')) =>
    DB.saveDailySchedule({ id: char.id + '_' + day, charId: char.id, date: day, slots, generatedAt });
const current = (activity: string, extra: Partial<ScheduleSlot> = {}): ScheduleSlot => ({
    startTime: '19:00', activity, ...extra,
});

beforeEach(async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No generation allowed'));
    await DB.deleteDailySchedule(char.id, day);
    for (const key of [MEAL_BOOK_KEY, SHIJI_ORDERS, soloDiaryKey(char.id), soloDiaryKey(other.id)]) await DB.deleteAsset(key);
    for (const row of await DB.getAllAgreements()) await DB.deleteAgreement(row.id);
});

afterEach(() => {
    expect(fetch).not.toHaveBeenCalled();
    vi.restoreAllMocks();
});

describe('小小窝 · 当地日程', () => {
    it('uses the current slot, returns the actual arrival time, and never includes thoughts or tomorrow', async () => {
        await schedule([
            { startTime: '21:00', activity: '回家', homePosition: { kind: 'home', roomId: 'kitchen' } },
            current('值班', { homePosition: { kind: 'away' }, innerThought: '隐私', description: '别人看不见' }),
        ]);
        const presence = await loadNestPresence(char, at);
        expect(presence).toMatchObject({ status: 'away', canSneak: true, isHome: false, since: Date.parse('2026-12-30T00:00Z') });
        expect(JSON.stringify(presence)).not.toMatch(/隐私|别人看不见|回家/);
        expect(await loadNestPresence(char, new Date('2026-12-30T02:00Z'))).toMatchObject({
            status: 'home', isHome: true, canSneak: false, since: Date.parse('2026-12-30T02:00Z'),
        });
        expect((await loadNestPresence(other, at)).canSneak).toBe(false);
        expect((await loadNestPresence({ ...char, scheduleFeatureEnabled: false }, at)).canSneak).toBe(false);
    });

    it.each([
        ['开会', '', 'busy', false], ['居家办公', '书房', 'busy', true], ['上课', '学校', 'away', false],
        ['外出买菜', '', 'away', false], ['准备出门', '', 'unknown', false], ['在家喝茶', '', 'home', true],
        ['睡觉', '卧室', 'sleep', true], ['午睡', '', 'sleep', false], ['看书', '', 'unknown', false],
        ['仕事', '会社', 'away', false], ['帰宅', '', 'home', true], ['回家', '地铁', 'unknown', false],
        ['At the office', '', 'away', false], ['Working from home', 'office', 'busy', false],
    ])('legacy schedule %s at %s', async (activity, location, status, isHome) => {
        await schedule([current(activity, { location })]);
        expect(await loadNestPresence(char, at)).toMatchObject({ status, isHome, canSneak: status === 'away' });
    });

    it('keeps earlier short-hour entries valid and withholds surprise details from the current slot', async () => {
        await schedule([current('起床', { startTime: '8:00' }), current('外出挑礼物', { description: '准备一个惊喜',
            location: '购物中心', homePosition: { kind: 'away' } })]);
        expect(await loadNestPresence(char, at)).toMatchObject({ status: 'away', canSneak: true, activity: '', location: '' });
    });

    it('does not infer absence from mindful entries, stale, future or ambiguous times, or a failed read', async () => {
        const away = current('出门散步');
        await schedule([away]);
        expect((await loadNestPresence({ ...char, scheduleStyle: 'mindful' }, at)).canSneak).toBe(false);
        await schedule([away], Date.parse('2026-12-29T00:00Z'));
        expect((await loadNestPresence(char, at)).canSneak).toBe(false);
        for (const slots of [[{ ...away, startTime: '21:00' }], [away, current('在家')], [{ ...away, startTime: '99:00' }]]) {
            await schedule(slots);
            expect((await loadNestPresence(char, at)).canSneak).toBe(false);
        }
        vi.spyOn(DB, 'getDailySchedule').mockRejectedValue(new Error('unavailable'));
        expect(await loadNestPresence(char, at)).toMatchObject({ status: 'unknown', canSneak: false, isHome: false });
    });
});

describe('小小窝 · 只读生活痕迹', () => {
    it('filters each source by character and time, includes all of today’s appointments, and preserves unseen diary pages', async () => {
        const plan: Agreement = {
            id: 'sketch', charId: char.id, title: '练习速写', kind: 'plan', progress: 32, status: 'active',
            createdAt: now - 500, updatedAt: now - 300, cover: '私人封面', checkins: [{ id: '1', date: day, note: '私人备注' }],
        };
        const appointment: Agreement = { ...plan, kind: 'schedule', date: day, plannedTime: '22:30', title: '看展', id: 'today' };
        await DB.saveAgreement(plan);
        await DB.saveAgreement(appointment);
        await DB.saveAgreement({ ...appointment, id: 'tomorrow', date: '2026-12-30', title: '明天安排' });
        await DB.saveAgreement({ ...plan, id: 'other', charId: other.id, title: '他人目标' });
        await DB.saveAgreement({ ...plan, id: 'done', progress: 100, title: '已完成目标' });
        await DB.saveAgreement({ ...plan, id: 'secret', title: '定制戒指', description: '纪念日惊喜' });
        const meal = { date: day, time: '10:15', charId: char.id, kind: '早餐', food: '酸奶', id: 'm1', note: '私人备注', photo: '私人照片' };
        await DB.saveAssetRaw(MEAL_BOOK_KEY, { entries: [meal, { ...meal, charId: other.id, food: '他人餐点' },
            { ...meal, charId: undefined, food: '我的餐点' }, { ...meal, time: '20:16', food: '未来餐点' },
            { ...meal, id: 'm2', food: '面包', time: '20:15', kind: '晚餐' }] });
        const page = { date: day, status: 'done', completedAt: now - 1, text: '手记正文', title: '天台' };
        const ledger = JSON.stringify({ [day]: page });
        await DB.saveAsset(soloDiaryKey(char.id), ledger);
        await DB.saveAsset(soloDiaryKey(other.id), JSON.stringify({ [day]: { ...page, title: '他人手记', readAt: now } }));
        const { traces } = await loadNestLife(char, at);
        expect(traces.filter(t => t.kind === 'meal').map(t => t.title)).toEqual(['面包', '酸奶']);
        expect(traces.filter(t => t.kind === 'plan')).toEqual(expect.arrayContaining([
            expect.objectContaining({ title: '练习速写', progress: 32, date: day }),
            expect.objectContaining({ title: '看展', detail: '今日安排', time: '22:30' }),
            expect.objectContaining({ title: '留给自己的安排' }),
        ]));
        expect(traces.find(t => t.kind === 'diary')).toMatchObject({ title: '新的一页', date: day });
        expect(JSON.stringify(traces)).not.toMatch(/私人|明天安排|他人|已完成目标|戒指|惊喜|我的餐点|未来餐点|手记正文|天台/);
        expect(await DB.getAsset(soloDiaryKey(char.id))).toBe(ledger);
        expect(await DB.getAgreementById(plan.id, char.id)).toEqual(plan);
        await DB.saveAsset(soloDiaryKey(char.id), JSON.stringify({ [day]: { ...page, readAt: now } }));
        expect((await loadNestLife(char, at)).traces.find(t => t.kind === 'diary')?.title).toBe('天台');
    });

    it('only signed-for, shared goods received by the current character become stickers, even if another source fails', async () => {
        const item = { name: '玻璃花瓶', emoji: '🏺', mode: 'goods' };
        const order = { id: 'order', mode: 'goods', recipientId: char.id, sharedMessageId: 12, receivedAt: now - 50,
            createdAt: now - 200, note: '私密备注', lines: [{ item, quantity: 1 }, { item: { ...item, name: '手帕' }, quantity: 1 }] };
        await DB.saveAssetRaw(SHIJI_ORDERS, [order, { ...order, recipientId: other.id }, { ...order, senderId: other.id },
            { ...order, paymentRequest: { decision: 'decline' } }, { ...order, mode: 'food' }, { ...order, receivedAt: now + 1 },
            { ...order, receivedAt: undefined }, { ...order, sharedMessageId: undefined }]);
        await DB.saveAsset(soloDiaryKey(char.id), 'broken');
        const life = await loadNestLife(char, at);
        expect(life.gifts.map(({ name }) => name)).toEqual(['玻璃花瓶', '手帕']);
        expect(life.gifts[0].id).not.toBe(life.gifts[1].id);
        expect(life.traces).toEqual([expect.objectContaining({ kind: 'gift', title: '玻璃花瓶', date: day })]);
        expect(JSON.stringify(life)).not.toContain('私密备注');
        expect((await loadNestLife({ ...char, id: '' }, at)).traces).toEqual([]);
    });
});
