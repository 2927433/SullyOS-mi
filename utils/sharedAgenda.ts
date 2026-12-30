import type { Task } from '../types';
import { getCalendarDayDifference, getLocalDateKey } from './localDate';
import { pactText, taskAudience, taskPriority, taskVisibleTo, type PactContext } from './sharedTasks';

export const AGENDA_LEAD_DAYS = 3;

/** Without a character ID this is the shared (all) view only. */
export function agendaForCharacter(tasks: Task[], now = new Date(), charId?: string): Task[] {
    const today = getLocalDateKey(now);
    return tasks.filter(t => t.kind === 'personal' && t.deadline && getCalendarDayDifference(today,t.deadline) !== null
        && (charId === undefined ? taskAudience(t) === 'all' : taskVisibleTo(t,charId)))
        .sort((a,b) => Number(a.isCompleted)-Number(b.isCompleted)
            || a.deadline!.localeCompare(b.deadline!) || (a.plannedTime || '').localeCompare(b.plannedTime || ''));
}
export function upcomingAgenda(tasks: Task[], now = new Date(), charId?: string): Task[] {
    const today = getLocalDateKey(now);
    return agendaForCharacter(tasks,now,charId).filter(t => {
        const days = getCalendarDayDifference(today,t.deadline!);
        return !t.isCompleted && days !== null && days >= 0 && days <= AGENDA_LEAD_DAYS;
    });
}

export function agendaFact(t: Task, today: string, absolute = false): string {
    const days = getCalendarDayDifference(today,t.deadline!);
    const when = days === 0 ? '今天' : days === 1 ? '明天' : days !== null && days > 1 ? days + '天后' : '日期已过';
    return t.deadline + (t.plannedTime ? ' ' + t.plannedTime : '') + (absolute ? '' : '（' + when + '）')
        + '：' + pactText(t.title) + (t.isCompleted ? '；用户已标记完成' : '');
}

export function renderSharedAgenda(tasks: Task[], now = new Date(), charId?: string, opts: PactContext = {}): string {
    const today = getLocalDateKey(now);
    const entries = agendaForCharacter(tasks,now,charId)
        .map(task => ({task, rank:taskPriority(task,today,opts)}))
        .filter(row => !opts.relevantOnly || row.rank > 0)
        .sort((a,b) => b.rank-a.rank)
        .slice(0,3);
    if (!entries.length) return '';
    // A fire pack may run days later. Never bake the generation day's relative dates into it.
    return '\n[对方的安排 · 用户当地' + (opts.absoluteDates ? '' : '今天是 ' + today)
        + '] 顺其自然地关心准备或结果，别反复催问；未勾选不代表没做。\n'
        + entries.map(({task}) => agendaFact(task, today, opts.absoluteDates)).join('\n') + '\n';
}
