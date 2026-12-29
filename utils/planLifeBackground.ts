import type { CharacterProfile } from '../types';
import { getMemoryPalaceHighWaterMarkForContext, resolveContextRangeMode, selectCharacterContextMessages } from './chatContextRange';
import { isChatPreviewMessage } from './chatMessageVisibility';
import { readableContextMemories } from './contextMemories';
import { DB } from './db';
import { addLocalDays, getLocalDateKey, parseLocalDateKey } from './localDate';
import { nowInTimeZone, resolveCharTimeZone } from './timezone';

function excerpt(raw: string, length: number): string {
    if (typeof raw !== 'string' || /blobref:|blob:|data:|https?:\/\/|\[\[|<think\b/i.test(raw)) return '';
    const text = raw.replace(/\s+/g, ' ').trim();
    if (text.length <= length) return text;
    return text.slice(0, length - 1).replace(/[\uD800-\uDBFF]$/, '') + '…';
}

function earlierMemories(char: CharacterProfile, date: string) {
    // Day and month summaries have no time. Never assume a partial day's summary was already known.
    const { daily, monthly } = readableContextMemories(char);
    const from = addLocalDays(date, -31);
    const notes = daily.flatMap(group => group.entries).flatMap(entry => {
        const parts = /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?$/.exec(entry.date);
        if (!parts) return [];
        const day = [parts[1], parts[2].padStart(2, '0'), parts[3].padStart(2, '0')].join('-');
        const text = excerpt(entry.summary, 80);
        return text && day >= from && day < date && parseLocalDateKey(day) ? [day + ' 记忆：' + text] : [];
    }).sort((a, b) => a.slice(0, 10).localeCompare(b.slice(0, 10))).slice(-2);
    const previousMonth = addLocalDays(date.slice(0, 7) + '-01', -1).slice(0, 7);
    const month = monthly.find(m => m.date === previousMonth);
    const summary = month && excerpt(month.summary, 80);
    if (summary && notes.length < 2 && !notes.some(n => n.startsWith(previousMonth))) {
        notes.unshift(previousMonth + ' 月度记忆：' + summary);
    }
    return notes;
}

/** Read-only inspiration for opt-in goal proposals. At most 2 dated memories + 4 private text excerpts (<550 chars). */
export async function planLifeBackground(char: CharacterProfile, date: string, time: string): Promise<string[]> {
    if (!char?.id || !parseLocalDateKey(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return [];
    try {
        // Use the shared pure range selector. The full chat loader can migrate home history
        // and repair the archive mirror; a background review must not write to either.
        const { messages } = await DB.getRecentMessagesWithCount(char.id, 80);
        let hwm = getMemoryPalaceHighWaterMarkForContext(char.id);
        if (resolveContextRangeMode(char) === 'adaptive') {
            const mirror = await DB.getAssetRaw('mp_hwm_v1_' + char.id);
            const id = typeof mirror === 'number' ? mirror : mirror?.msgId;
            if (Number.isFinite(id)) hwm = Math.max(hwm, id);
        }
        const visible = selectCharacterContextMessages(messages.filter(m => m.charId === char.id), char, hwm);
        const zone = resolveCharTimeZone(char);
        const from = addLocalDays(date, -6);
        const now = Date.now();
        const chat = visible.flatMap(m => {
            if (!isChatPreviewMessage(m) || m.type !== 'text' || m.metadata?.hidden || m.metadata?.shijiOrder
                || m.metadata?.source === 'story_theater' || !Number.isFinite(m.timestamp) || m.timestamp > now) return [];
            const at = nowInTimeZone(zone, new Date(m.timestamp));
            const day = getLocalDateKey(at);
            const clock = at.toTimeString().slice(0, 5);
            if (day < from || day > date || (day === date && clock > time)) return [];
            const text = excerpt(m.content, 66);
            return text ? [day + ' ' + clock + (m.role === 'assistant' ? ' TA：' : ' 对方：') + text] : [];
        });
        return [...earlierMemories(char, date), ...chat.slice(-4)];
    } catch {
        return [];
    }
}
