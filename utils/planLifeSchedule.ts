import type { Agreement, DailySchedule, ScheduleSlot } from '../types';
import { agreementIsActive } from './agreementContext';

function activePlans(plans: Agreement[], charId: string) {
    return plans.filter(p => p.charId === charId && p.kind === 'plan' && agreementIsActive(p)
        && typeof p.id === 'string' && p.id && typeof p.title === 'string' && p.title.trim()
        && Number.isFinite(p.progress) && p.progress >= 0);
}

/** The core context already supplies the plan details. Keep these short references request-local. */
export function schedulePlanLinks(plans: Agreement[], charId: string) {
    const choices = new Map(activePlans(plans, charId)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 12)
        .map((plan, i) => ['p' + (i + 1), plan] as const));
    const titles = Array.from(choices, ([key, plan]) => [key, plan.title.trim().slice(0, 64), plan.progress + '%']);
    const prompt = !titles.length ? '' : `
进行中的长期计划（编号、标题、进度）：${JSON.stringify(titles)}
今天若自然安排了实际行动，请在对应的 slots 项附上 planId（填上面的编号）。可休息或推迟，没安排、仅想起时省略该字段。安排不代表完成，编号不要写进正文。
`;
    return { prompt, resolve: (key: unknown) => typeof key === 'string' ? choices.get(key)?.id : undefined };
}

function minutes(time: string) {
    return typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
        ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
        : NaN;
}

function linkedPlan(slot: ScheduleSlot, active: Agreement[]) {
    if (slot.planId != null) return active.find(p => p.id === slot.planId);
    // Legacy schedules have no links. Don't infer from partial keywords or ambiguous titles.
    const matches = active.filter(p => {
        const title = p.title.trim();
        return slot.activity.trim() === title || (title.length >= 4
            && (slot.activity.includes(title) || (typeof slot.description === 'string' && slot.description.includes(title))));
    });
    return matches.length === 1 ? matches[0] : undefined;
}

/** Caller provides today's schedule and HH:mm in the same character's timezone.
 * Wait for the next activity or 30 minutes of execution, whichever comes first.
 * '24:00' lists all valid links for the complete day. Only use for a finished day or to count future slots.
 * These are candidates for a decision, never evidence of completion on their own.
 */
export function elapsedPlanSlots(schedule: DailySchedule | null, plans: Agreement[], time: string) {
    const now = time === '24:00' ? Infinity : minutes(time);
    if (Number.isNaN(now) || !Array.isArray(schedule?.slots)) return [];
    const active = activePlans(plans, schedule.charId);
    const slots = schedule.slots.filter(slot => Number.isFinite(minutes(slot?.startTime))
        && typeof slot.activity === 'string' && slot.activity.trim())
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
    return slots.flatMap((slot, i) => {
        const { startTime, activity, description } = slot;
        const start = minutes(startTime);
        const next = slots[i + 1];
        // Ambiguous timings are unsuitable for unattended decisions.
        if (slots[i - 1]?.startTime === startTime || next?.startTime === startTime) return [];
        if (now < start + 30 && (!next || next.startTime > time)) return [];
        const plan = linkedPlan(slot, active);
        return plan ? [{ planId: plan.id, startTime, activity,
            ...(typeof description === 'string' ? { description } : {}) }] : [];
    });
}
