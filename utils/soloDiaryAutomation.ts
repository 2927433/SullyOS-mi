import type { CharacterProfile } from '../types';
import { diaryDateAt, type SoloDiaryEntry, type SoloDiaryRule } from './soloDiary';
import { getScheduleDateKey, getScheduleWallClock } from './scheduleTime';

export const SOLO_DIARY_CHECK = 'solo-diary-check-now';
export const SOLO_DIARY_STATUS = 'solo-diary-runtime-status';

// Legacy settings have no explicit mode. Reconnecting the runner must not opt anyone in.
export function isAutomaticDiaryRule(rule?: SoloDiaryRule): rule is SoloDiaryRule & { mode: 'daily' | 'inspired' } {
    return rule?.enabled === true && (rule.mode === 'daily' || rule.mode === 'inspired')
        && typeof rule.endTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(rule.endTime)
        && Number.isFinite(rule.enabledAt) && rule.enabledAt > 0;
}

export function diaryAutomationState(
    char: CharacterProfile, rule: SoloDiaryRule | undefined, records: Record<string, SoloDiaryEntry>, base = new Date(),
) {
    const wall = getScheduleWallClock(char, base);
    const clock = String(wall.getHours()).padStart(2, '0') + ':' + String(wall.getMinutes()).padStart(2, '0');
    if (!isAutomaticDiaryRule(rule)) return { due: false, message: '自动写作未开启', clock };
    // Only the latest closed local day can be caught up, even after a long absence.
    const date = diaryDateAt(char, rule.endTime, base);
    if (rule.enabledAt > base.getTime() || date < getScheduleDateKey(char, new Date(rule.enabledAt))) {
        return { due: false, date, clock, message: `角色当地 ${clock}，尚未到开启后的首个收尾日（${rule.endTime}）` };
    }
    const entry = records[date];
    if (entry) {
        const messages = {
            done: `${date} 已写好，不重复生成`,
            deleted: `${date} 已删除，不自动重建`,
            error: `${date} 未写完，请打开当天日记手动重试`,
            writing: `${date} 正在写作，如已中断请先核对接口记录`,
        };
        return { due: false, date, clock, message: messages[entry.status] };
    }
    return { due: true, date, clock, message: `角色当地 ${clock}，准备写下 ${date} 的日记` };
}

export function writeDiaryRuntimeStatus(id: string, message: string) {
    try {
        localStorage.setItem('solo_diary_runtime_' + id, JSON.stringify({ message, checkedAt: Date.now() }));
        window.dispatchEvent(new Event(SOLO_DIARY_STATUS));
    } catch { /* Status is advisory. */ }
}

export function readDiaryRuntimeStatus(id: string): { message: string; checkedAt: number } | null {
    try {
        return JSON.parse(localStorage.getItem('solo_diary_runtime_' + id) || 'null');
    } catch {
        return null;
    }
}
