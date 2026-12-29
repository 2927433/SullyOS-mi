import type { Agreement, ApiPreset, CharacterProfile, DailySchedule } from '../types';
import { DB } from './db';
import { addLocalDays, getLocalDateKey } from './localDate';
import { planLifeLedger, readPlanLifeSettings } from './planLife';
import { isPlanLifePresetValid } from './planLifePreset';
import { hasRelatedPlan, type PlanLifeInput } from './planLifePrompt';
import { elapsedPlanSlots } from './planLifeSchedule';
import { isScheduleFeatureOn } from './scheduleFeature';
import { nowInTimeZone, resolveCharTimeZone, wallClockToTimestamp } from './timezone';

const hhmm = (d: Date) => d.toTimeString().slice(0, 5);
const atDay = (stamp: number, zone?: string) => getLocalDateKey(nowInTimeZone(zone, new Date(stamp)));

function selectedPreset(id: string) {
    // Re-read the actual system library here. A different tab may have deleted the preset.
    const presets: ApiPreset[] = JSON.parse(localStorage.getItem('os_api_presets') || '[]');
    const preset = presets.find(p => p.id === id);
    return isPlanLifePresetValid(preset) ? preset : undefined;
}

async function reviewForDay(char: CharacterProfile, rows: Agreement[], mode: PlanLifeInput['mode'],
    date: string, time: string, pastDay: boolean, allowCreate: boolean): Promise<PlanLifeInput | undefined> {
    const zone = resolveCharTimeZone(char);
    const plans = rows.filter(p => p.charId === char.id && p.kind === 'plan' && p.status === 'active'
        && p.id && p.title?.trim() && p.progress >= 0 && p.progress < 100 && p.createdAt <= Date.now()
        && !p.checkins?.some(c => c.date >= date)
        && (!pastDay || atDay(p.updatedAt, zone) <= date && atDay(p.createdAt, zone) <= date));
    if (!plans.length && !allowCreate) return;

    // A review is read-only with respect to the schedule. Never generate or migrate one here.
    let day: DailySchedule | null = null;
    if (isScheduleFeatureOn(char)) {
        const row = await DB.getDailySchedule(char.id, date);
        if (row?.charId === char.id && row.date === date && atDay(row.generatedAt, zone) === date
            && row.generatedAt <= Date.now() && Array.isArray(row.slots)) day = row;
    }
    const first = new Map(plans.map(p => [p.id, p.createdAt]));
    const linked = (cutoff: string) => elapsedPlanSlots(day, plans, cutoff).filter(s =>
        wallClockToTimestamp(date + ' ' + s.startTime + ':00', zone) >= first.get(s.planId)!);
    const matches = linked('24:00');
    if (!matches.length && mode === 'schedule') return;
    // Batch all matching activities into one call. A future linked slot never counts as work.
    if (!pastDay && linked(time).length !== matches.length) return;
    const byStart = new Map(matches.map(s => [s.startTime, s.planId]));
    const targets = new Set(byStart.values());
    const eligible = plans.filter(p => mode === 'auto' || targets.has(p.id))
        .sort((a, b) => Number(targets.has(b.id)) - Number(targets.has(a.id)) || a.updatedAt - b.updatedAt)
        .slice(0, 10);
    const slots = mode === 'schedule' ? matches : (day?.slots || [])
        .filter(s => s?.startTime <= time && typeof s.activity === 'string' && (!s.planId || byStart.has(s.startTime)))
        .map(({ startTime, activity, description }) => ({ startTime, activity, description, planId: byStart.get(startTime) }));
    const input: PlanLifeInput = { char, mode, date, time, plans: eligible, slots };
    if (allowCreate && mode === 'auto') {
        // Include already checked-in and archived titles for deduplication only.
        const existing = rows.filter(p => p.charId === char.id && p.kind === 'plan' && p.title?.trim()
            && (!pastDay || atDay(p.updatedAt, zone) <= date))
            .sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || b.updatedAt - a.updatedAt)
            .map(p => p.title);
        const { planLifeBackground } = await import('./planLifeBackground');
        input.creation = { existing, recent: await planLifeBackground(char, date, time) };
    }
    return input;
}

async function reviewCharacter(id: string, loadPlans: () => Promise<Agreement[]>) {
    const { mode, presetId, since, revision, allowCreate, createSince } = readPlanLifeSettings(id);
    if (mode === 'chat' || navigator.onLine === false) return;
    const char = await DB.getCharacter(id);
    if (!char || (mode === 'schedule' && !isScheduleFeatureOn(char))) return;
    const zone = resolveCharTimeZone(char);
    const local = nowInTimeZone(zone);
    const today = getLocalDateKey(local);
    const time = hhmm(local);
    const key = planLifeLedger(id);
    // Track both the date of the paid call and the date reviewed. A catch-up uses today's
    // budget too, and yesterday's no-op (or failed call) must never be billed a second time.
    const last = JSON.parse(await DB.getAsset(key) || 'null');
    if (last?.charged >= today) return;
    const preset = selectedPreset(presetId);
    if (!preset) return;
    const yesterday = addLocalDays(today, -1);
    const canCatchUp = (!last || last.reviewed < yesterday) && atDay(since, zone) <= yesterday;
    const due = mode === 'schedule' || time >= '21:00';
    if (!due && !canCatchUp) return;
    const rows = await loadPlans();
    const canCreate = (date: string) => mode === 'auto' && allowCreate && createSince <= Date.now()
        && atDay(createSince, zone) <= date;
    let input = due ? await reviewForDay(char, rows, mode, today, time, false, canCreate(today)) : undefined;
    if (!input && canCatchUp) input = await reviewForDay(char, rows, mode, yesterday, '23:59', true, canCreate(yesterday));
    if (!input) return;

    const { requestPlanLifeReview } = await import('./planLifeGeneration');
    const date = input.date;
    const current = () => readPlanLifeSettings(id).revision === revision
        && JSON.stringify(selectedPreset(presetId)) === JSON.stringify(preset);
    if (!current() || atDay(Date.now(), zone) !== today) return;
    let claimed = false;
    await DB.mutateAsset(key, value => {
        if (value) {
            const ledger = JSON.parse(value);
            if (ledger.charged >= today || ledger.reviewed >= date) return value;
        }
        claimed = true;
        return JSON.stringify({ charged: today, reviewed: date });
    });
    if (!claimed || !current()) return;

    const { updates: changes, newPlan } = await requestPlanLifeReview(input, preset);
    if ((!changes.length && !newPlan) || !current()) return;
    const expected = new Map(input.plans.map(p => [p.id, p]));
    const updates = new Map(changes.map(c => [c.planId, c]));
    const stamp = Date.now();
    const historical = date < atDay(stamp, zone);
    const recordedAt = historical ? wallClockToTimestamp(date + ' 23:59:59', zone) : stamp;
    const propose = newPlan && input.creation ? (owner: CharacterProfile, titles: string[]): Agreement | undefined => {
        if (!current() || resolveCharTimeZone(owner) !== zone || !canCreate(date)
            || hasRelatedPlan(newPlan.title, titles)) return;
        return {
            id: 'agreement-' + crypto.randomUUID(), charId: id, kind: 'plan',
            title: newPlan.title, description: newPlan.description,
            status: 'active', progress: 0, checkins: [], createdAt: recordedAt, updatedAt: stamp,
        };
    } : undefined;
    const count = await DB.updateCharacterPlans(id, [...updates.keys()], (row, owner) => {
        const before = expected.get(row.id);
        const result = updates.get(row.id);
        if (!before || !result || row.status !== 'active' || row.updatedAt !== before.updatedAt
            || row.createdAt !== before.createdAt || row.progress !== before.progress || row.title !== before.title
            || row.checkins?.some(c => c.date >= date) || result.progress <= row.progress
            || resolveCharTimeZone(owner) !== zone || (mode === 'schedule' && !isScheduleFeatureOn(owner))
            || readPlanLifeSettings(id).revision !== revision) return;
        const { progress, note } = result;
        const checkin = { id: 'checkin-life-' + crypto.randomUUID(), date, note, progress };
        return { ...row, progress, updatedAt: stamp, checkins: [...(row.checkins || []), checkin],
            ...(progress === 100 ? { status: 'archived' as const, completedAt: recordedAt } : {}) };
    }, propose);
    if (count) window.dispatchEvent(new CustomEvent('sully:agreements-changed', { detail: { charId: id } }));
}

/** Called by the phone shell, independently of the chat, schedule and meal API paths. */
export async function syncPlanLife(characters: Pick<CharacterProfile, 'id'>[]) {
    let plans: Promise<Agreement[]> | undefined;
    const loadPlans = () => plans ??= DB.getAllAgreements();
    for (const { id } of characters) {
        try { await reviewCharacter(id, loadPlans); }
        catch { console.warn('[计划] 暂时无法回顾进度，请检查独立 API 方案。'); }
    }
}
