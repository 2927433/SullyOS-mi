import type { Agreement, CharacterProfile, ScheduleSlot } from '../types';
import { agreementIsActive } from './agreementContext';
import { getDailyScheduleForChar } from './dailySchedule';
import { DB } from './db';
import { parseLocalDateKey } from './localDate';
import { mealClock, readMealWindows, type Meal } from './meals';
import { isScheduleFeatureOn } from './scheduleFeature';
import { getCurrentScheduleSlotIndex, getScheduleDateKey } from './scheduleTime';
import { SHIJI_ORDERS, type ShijiOrder } from './shijiTypes';
import { soloDiaryKey, type SoloDiaryEntry } from './soloDiary';
import { resolveCharTimeZone, wallClockToTimestamp } from './timezone';

const labels = { home: '在家', away: '外出中', busy: '忙碌中', sleep: '睡着了', unknown: '行踪未定' };

export interface NestPresence {
    status: keyof typeof labels;
    label: string;
    activity: string;
    location: string;
    isHome: boolean;
    canSneak: boolean;
    /** Absolute start of the current slot. Undefined if there is no reliable slot. */
    since?: number;
}

export interface NestTrace {
    id: string;
    kind: 'plan' | 'meal' | 'diary' | 'gift';
    title: string;
    detail: string;
    date: string;
    time?: string;
    progress?: number;
}

export interface NestGift { id: string; name: string; emoji: string; date: string }
export interface NestLife {
    charId: string;
    presence: NestPresence;
    /** Local timeline. Only selected shared fields may enter this character's room prompt. */
    traces: NestTrace[];
    gifts: NestGift[];
}

const unknown = (): NestPresence => ({
    status: 'unknown', label: labels.unknown, activity: '', location: '', isHome: false, canSneak: false,
});
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
function normalizeTime(value: unknown) {
    if (typeof value !== 'string') return;
    const time = value.trim().padStart(5, '0');
    return clock.test(time) ? time : undefined;
}
const surprise = /保密|惊喜|秘密|偷偷|瞒着|不让.{0,8}知道|\b(?:secret|surprise)\b/i;

function text(value: unknown, limit = 80) {
    if (typeof value !== 'string' || /blobref:|blob:|data:|<think\b|\[\[/i.test(value)) return '';
    return value.replace(/\\[nr]|\s+/g, ' ').trim().slice(0, limit).replace(/[\uD800-\uDBFF]$/, '');
}

// 3D schedules know exactly which room is occupied. For legacy slots use only
// definite place cues. Work, sleep, a plan, or a missing schedule never proves absence.
function position(slot: ScheduleSlot, char: CharacterProfile) {
    if (slot.homePosition) return slot.homePosition.kind;
    if (char.scheduleStyle === 'mindful') return;
    const location = text(slot.location);
    if (location && char.home3D?.rooms?.some(r => r.name === location)) return 'home';
    const activity = text(slot.activity);
    const description = text(slot.description, 180);
    const context = [location, activity, description].join(' ');
    const home = /^(?:家|家中|家里|住所|公寓|客厅|卧室|厨房|书房|浴室|阳台|自宅|寝室|home|bedroom|living room)$/i.test(location)
        || /^(?:到家|回家|帰宅|back home)$/i.test(activity)
        || /(?:^|[，。 ])(?:在家[里中]?|居家|到家了|回到家|在客厅|在卧室|在书房|在自家|自宅で|at home\b)/i.test(context);
    const out = /^(?:外出|户外|公司|办公室|学校|教室|图书馆|咖啡馆|咖啡店|公园|健身房|超市|地铁|机场|车站|公交车上|通勤途中|会社|図書館|公園|away|office|school|campus|library|outdoors)$/i.test(location)
        || /^(?:外出|出门|通勤|出差|逛街|遛狗|夜巡|出勤|commuting\b)/i.test(activity)
        || [activity, description].some(s =>
            /^(?:正在|已经|已)?(?:在公司|在学校|在公园|在图书馆|在咖啡馆|在地铁上|出门了|外出中|at (?:the office|school|the library)\b)/i.test(s));
    if (home === out || /还没|不在|不出|取消|回家路上|回家途中/.test(context)) return;
    if (out && /准备|打算|计划|想去|(?:出门|外出|通勤|出差)前|远程|线上|云端|居家|家里|在家|在宅|from home/i.test(context)) return;
    return home ? 'home' : 'away';
}

export async function loadNestPresence(char: CharacterProfile, at = new Date()): Promise<NestPresence> {
    if (!char.id || !isScheduleFeatureOn(char)) return unknown();
    const schedule = await getDailyScheduleForChar(char, at).catch(() => null);
    const day = getScheduleDateKey(char, at);
    if (!schedule || schedule.charId !== char.id || schedule.date !== day || schedule.generatedAt > at.getTime()
        || !Array.isArray(schedule.slots)) return unknown();
    const slots: ScheduleSlot[] = [];
    for (const slot of schedule.slots) {
        const startTime = normalizeTime(slot?.startTime);
        if (!startTime) return unknown();
        slots.push({ ...slot, startTime });
    }
    slots.sort((a, b) => a.startTime.localeCompare(b.startTime));
    const index = getCurrentScheduleSlotIndex(slots, char, at);
    const slot = slots[index];
    if (!slot || slots[index - 1]?.startTime === slot.startTime) return unknown();
    const since = wallClockToTimestamp(day + 'T' + slot.startTime, resolveCharTimeZone(char));
    if (!Number.isFinite(since) || since > at.getTime()) return unknown();

    const place = position(slot, char);
    const activity = text(slot.activity);
    const sleeping = /睡觉|睡眠|熟睡|入睡|安睡|沉睡|补觉|午睡|午休|小憩|酣睡|就寝|昼寝|\b(?:sleep(?:ing)?|asleep|nap)\b/i.test(activity);
    const busy = /开会|工作|忙碌|上班|加班|上课|学习|考试|会议|值班|赶稿|训练|专注|办公|仕事|勉強|会議|\b(?:work(?:ing)?|meeting|busy)\b/i.test(activity);
    const status = place === 'away' ? 'away' : sleeping ? 'sleep' : busy ? 'busy' : place ?? 'unknown';
    const location = text(slot.location, 36);
    const hide = surprise.test(activity + location + text(slot.description));
    return {
        status, label: labels[status], since, isHome: place === 'home', canSneak: place === 'away',
        activity: hide ? '' : activity, location: hide ? '' : location,
    };
}

function planTraces(plans: Agreement[], char: CharacterProfile, today: string, now: number): NestTrace[] {
    return plans.flatMap<NestTrace>(plan => {
        if (!plan || plan.charId !== char.id || !agreementIsActive(plan) || plan.createdAt > now || plan.updatedAt > now) return [];
        const title = surprise.test(text(plan.title) + text(plan.description)) ? '留给自己的安排' : text(plan.title);
        if (!title) return [];
        const row = { kind: 'plan' as const, id: 'plan-' + plan.id, title };
        if (plan.kind === 'schedule' && plan.date === today) {
            return [{ ...row, detail: '今日安排', date: today, time: normalizeTime(plan.plannedTime) }];
        }
        if (plan.kind !== 'plan' || !Number.isFinite(plan.updatedAt) || !Number.isFinite(plan.progress) || plan.progress < 0) return [];
        return [{ ...row, detail: '长期计划', progress: plan.progress, date: getScheduleDateKey(char, new Date(plan.updatedAt)) }];
    });
}

function mealTraces(rows: Meal[], id: string, today: string, time: string): NestTrace[] {
    return rows.filter(m => m?.charId === id && m.date === today && clock.test(m.time) && m.time <= time && text(m.food))
        .map(m => ({ kind: 'meal', id: 'meal-' + m.id, title: text(m.food), detail: text(m.kind), date: m.date, time: m.time }));
}

async function diaryTrace(id: string, today: string, now: number): Promise<NestTrace[]> {
    // readSoloDiaries may repair and persist legacy pages. The nest only reads
    // metadata from this character's solo ledger, never the exchange/user page.
    const ledger: Record<string, SoloDiaryEntry> = JSON.parse(await DB.getAsset(soloDiaryKey(id)) || '{}');
    const page = Object.entries(ledger).filter(([date, p]) => p?.status === 'done' && p.date === date
        && parseLocalDateKey(date) && date <= today && (p.completedAt ?? p.startedAt) <= now && p.text?.trim())
        .map(([, p]) => p).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!page) return [];
    const read = page.readAt && page.readAt <= now;
    const title = text(page.translationTitle) || text(page.title);
    return [{
        kind: 'diary', id: 'diary-' + page.date, date: page.date,
        title: read ? (title && !surprise.test(title) ? title : '写下了一页手记') : '新的一页',
        detail: read ? 'TA 的手记 · 已读' : 'TA 的手记 · 未读',
    }];
}

async function receivedGifts(char: CharacterProfile, now: number): Promise<NestGift[]> {
    const orders: ShijiOrder[] = await DB.getAssetRaw(SHIJI_ORDERS);
    if (!Array.isArray(orders)) return [];
    return orders.filter(o => o?.mode === 'goods' && o.recipientId === char.id && !o.senderId && !o.paymentRequest
        && o.sharedMessageId && o.receivedAt && o.createdAt <= o.receivedAt && o.receivedAt <= now && Array.isArray(o.lines))
        .sort((a, b) => b.receivedAt! - a.receivedAt!)
        .flatMap(order => {
            const date = getScheduleDateKey(char, new Date(order.receivedAt!));
            return order.lines.flatMap((line, i) => {
                const item = line?.item;
                if (item?.mode !== 'goods' || !(line.quantity > 0) || !text(item.name)) return [];
                return [{ id: 'gift-' + order.id + '-' + i, name: text(item.name), emoji: text(item.emoji, 12) || '🎁', date }];
            });
        });
}

export async function loadNestLife(char: CharacterProfile, at = new Date()): Promise<NestLife> {
    const charId = char.id;
    if (!charId) return { charId, presence: unknown(), traces: [], gifts: [] };
    const { date, time } = mealClock(char, at);
    const now = at.getTime();
    const [presence, plans, meals, diary, gifts] = await Promise.all([
        loadNestPresence(char, at),
        DB.getAgreementsByCharId(charId).then(rows => planTraces(rows, char, date, now)).catch(() => []),
        readMealWindows([{ from: date, to: date }]).then(rows => mealTraces(rows, charId, date, time)).catch(() => []),
        diaryTrace(charId, date, now).catch(() => []),
        receivedGifts(char, now).catch(() => []),
    ]);
    const traces = [...plans, ...meals, ...diary];
    const gift = gifts[0];
    if (gift) traces.push({ kind: 'gift', id: gift.id, title: gift.name, detail: '已签收', date: gift.date });
    traces.sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || ''));
    return { charId, presence, traces, gifts };
}
