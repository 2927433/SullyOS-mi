import type {Task} from '../types';
import {getCalendarDayDifference, getLocalDateKey} from './localDate';

export function taskSupervisorIds(task: Task): string[] {
    return [...new Set((task.supervisorIds ?? [task.supervisorId]).filter(Boolean))];
}
export const taskKind = (task: Task) => task.kind || 'wish';

export function taskAudience(task: Task): 'private'|'all'|'selected' {
    if (task.audience === 'selected' || task.audience === 'all') return task.audience;
    if (task.audience !== undefined) return 'private';
    // The old agenda was explicitly shared with everyone, unlike legacy wishes.
    if (taskKind(task) === 'personal') return 'all';
    return taskSupervisorIds(task).length ? 'selected' : 'private';
}

export function taskVisibleTo(task: Task, charId: string): boolean {
    if (!charId) return false;
    const scope = taskAudience(task);
    return scope === 'all' || (scope === 'selected' && taskSupervisorIds(task).includes(charId));
}

export interface PactContext {
    topic?: string;
    relevantOnly?: boolean;
    absoluteDates?: boolean;
}

export const pactText = (input: string, length = 70) => input.replace(/\s+/g, ' ').trim().slice(0, length);

// Local keyword matching only. Ignore common date words that would otherwise
// retrieve every old entry mentioning e.g. "tomorrow".
const phrases = (s: string) => s.normalize('NFKC').toLowerCase().replace(
    /今天|明天|后天|昨天|明晚|今晚|明早|今早|早上|晚上|下午|上午|中午|(?:上|这|本|下下?)?(?:个)?(?:星期|周|礼拜)[一二三四五六日天]|[零一二两三四五六七八九十]{1,3}点(?:半|一刻|三刻)?|准备|计划|安排|我要|一起|我们|记得|[^\p{L}\d]/gu, ' ');
export function pactMatch(title: string, topic = '') {
    if (!topic) return false;
    const query = phrases(topic.slice(-250)), terms = phrases(title.slice(0,100));
    return (terms.match(/\p{Script=Han}{2,}|[a-z]{3,}/gu) || []).some(term => {
        if (query.includes(term)) return true;
        if (/^[a-z]/.test(term)) return false;
        for (let i = 0; i < term.length - 1; i++) if (query.includes(term.slice(i,i+2))) return true;
        return false;
    });
}

export function taskPriority(task: Task, today: string, opts: PactContext) {
    if (pactMatch(task.title, opts.topic)) return 5;
    const changed = task.isCompleted ? task.completedAt : task.updatedAt ?? task.createdAt;
    const recently = changed ? getCalendarDayDifference(getLocalDateKey(new Date(changed)), today) : null;
    if (task.isCompleted) return recently === 0 || recently === 1 ? 3 : 0;
    const days = task.deadline ? getCalendarDayDifference(today, task.deadline) : null;
    if (days === 0) return 4;
    if (days !== null && days >= -1 && days <= 3) return 2;
    if (recently === 0 || recently === 1) return 1;
    return 0;
}

const support = { company:'陪伴', encourage:'鼓励', supervise:'监督' };

/** Only visible facts. Neither other recipients nor private feedback are copied. */
export function renderSupervisedTasks(tasks: Task[], charId: string, now = new Date(), opts: PactContext = {}): string {
    const today = getLocalDateKey(now);
    const own = tasks.filter(t => taskKind(t) !== 'personal' && taskVisibleTo(t, charId))
        .map(task => ({task, rank:taskPriority(task, today, opts)}))
        .filter(({task,rank}) => rank > 0 || (!task.isCompleted && !opts.relevantOnly))
        .sort((a,b) => b.rank - a.rank || b.task.createdAt - a.task.createdAt).slice(0,2);
    if (!own.length) return '';
    return '\n[对方的心愿，合适时再关心，勿催促]\n' + own.map(({task:t}) =>
        (taskKind(t) === 'wish' ? '心愿' : '规划任务') + '：' + pactText(t.title)
        + (t.deadline ? '；用户当地日期：' + t.deadline : '')
        + (t.plannedTime ? '；用户当地时间：' + t.plannedTime : '')
        + (t.isCompleted ? '（已完成）' : '（希望你' + support[t.support || 'supervise'] + '）')
    ).join('\n') + '\n';
}
