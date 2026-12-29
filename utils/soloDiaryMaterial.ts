import type { CharacterProfile, Message, UserProfile } from '../types';
import { loadCharacterContextMessages } from './chatContextRange';
import { isChatPreviewMessage } from './chatMessageVisibility';
import { ContextBuilder } from './context';
import { readableContextMemories } from './contextMemories';
import { DB } from './db';
import { parseLocalDateKey } from './localDate';
import { mealClock, readMealWindows } from './meals';
import { normalizeMessageContent } from './messageFormat';
import { isScheduleFeatureOn } from './scheduleFeature';
import { getScheduleDateKey } from './scheduleTime';

export interface DiaryMaterial {
    logs: string;
    schedule: string;
    life: string;
    inspired: boolean;
    cutoff?: string;
}

function excerpt(raw: unknown, max: number) {
    if (typeof raw !== 'string' || /blobref:|blob:|data:(?:image|audio)\/|<think\b/i.test(raw)) return '';
    const value = raw.replace(/\s+/g, ' ').trim();
    return value.length <= max ? value : value.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '') + '…';
}

const memorable = /生日|纪念日|毕业|录取|获奖|升职|辞职|分手|告白|重逢|吵架|和好|难过|崩溃|失眠|住院|惊喜|想哭|感动|\b(?:birthday|anniversary|graduated|promoted|reunited|heartbroken)\b/i;

function diaryChat(messages: Message[], char: CharacterProfile, user: UserProfile, onDay: (ts: number) => boolean) {
    const lines = messages.flatMap(m => {
        if (m.charId !== char.id || !isChatPreviewMessage(m) || m.metadata?.hidden || m.metadata?.shijiOrder
            || m.metadata?.source === 'story_theater' || !['text', 'voice', 'image'].includes(m.type)
            || !onDay(m.timestamp)) return [];
        const text = m.type === 'image' ? '[图片，未提供画面描述]' : excerpt(normalizeMessageContent(m, char.name, user.name), 300);
        return text ? [{ role: m.role, text, image: m.type === 'image' }] : [];
    });
    // Preserve a notable moment even when it fell in the middle of a long day.
    const event = lines.findIndex(m => !m.image && memorable.test(m.text));
    const start = Math.max(0, Math.min(event - 2, lines.length - 32));
    const selected = lines.length > 32 ? [...lines.slice(start, start + 6), ...lines.slice(-26)] : lines;
    const logs = selected.map(m => (m.role === 'user' ? user.name : char.name) + '：' + m.text).join('\n');
    const words = selected.filter(m => !m.image);
    const exchange = words.some(m => m.role === 'assistant') && words.some(m => m.role === 'user');
    const substantial = new Set(words.map(m => m.text)).size >= 4 && words.reduce((n, m) => n + m.text.length, 0) >= 90;
    return { logs, inspired: event !== -1 || (exchange && substantial) };
}

// Local event nodes only. The normal recall path can pay for embeddings, mutate
// access counts or reuse a cached result from a completely different day.
async function diaryMemories(char: CharacterProfile, date: string, historical: boolean, onDay: (ts: number) => boolean) {
    if (char.memoryPalaceEnabled) {
        const { MemoryNodeDB } = await import('./memoryPalace/db');
        const events = (await MemoryNodeDB.getByCharId(char.id))
            .filter(n => n.charId === char.id && n.embedded && !n.groupId && !n.archived && !n.isBoxSummary
                && n.origin !== 'digestion' && n.origin !== 'system' && onDay(n.createdAt)
                && (!n.relativeTimeAnchor || n.relativeTimeAnchor.dateKey <= date) && excerpt(n.content, 180))
            .sort((a, b) => b.importance - a.importance || b.createdAt - a.createdAt).slice(0, 3);
        return { notes: events.map(n => excerpt(n.content, 180)), inspired: events.some(n => n.importance >= 8) };
    }
    // The old archive has no hour. A day summary can only be used once the day has closed.
    const notes = historical ? readableContextMemories(char).daily.flatMap(group => group.entries).flatMap(m => {
        const parts = /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?$/.exec(m.date);
        if (!parts || [parts[1], parts[2].padStart(2, '0'), parts[3].padStart(2, '0')].join('-') !== date) return [];
        return excerpt(m.summary, 180) || [];
    }).slice(-3) : [];
    return { notes, inspired: false };
}

export async function collectDiaryMaterial(char: CharacterProfile, user: UserProfile, date: string, now = new Date()): Promise<DiaryMaterial> {
    const clock = mealClock(char, now);
    if (!char.id || !parseLocalDateKey(date) || date > clock.date || !Number.isFinite(now.getTime())) {
        throw new Error('请选角色当地今天或更早的日期');
    }
    const cutoff = date < clock.date ? '23:59' : clock.time;
    const reached = (time: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) && time <= cutoff;
    // Cheap prefilter before timezone conversion on a potentially large local archive.
    const midnight = Date.parse(date + 'T00:00:00Z');
    const onDay = (ts: number) => Number.isFinite(ts) && ts <= now.getTime()
        && ts >= midnight - 86400000 && ts < midnight + 2 * 86400000
        && getScheduleDateKey(char, new Date(ts)) === date;
    const [history, schedule, plans, meals, memories] = await Promise.all([
        loadCharacterContextMessages(char).catch(() => []),
        isScheduleFeatureOn(char) ? DB.getDailySchedule(char.id, date).catch(() => null) : null,
        DB.getAgreementsByCharId(char.id).catch(() => []),
        readMealWindows([{ from: date, to: date }]).catch(() => []),
        diaryMemories(char, date, date < clock.date, onDay).catch(() => ({ notes: [], inspired: false })),
    ]);
    const chat = diaryChat(history, char, user, onDay);
    const slots = schedule?.charId === char.id && schedule.date === date && schedule.generatedAt <= now.getTime()
        && getScheduleDateKey(char, new Date(schedule.generatedAt)) <= date ? schedule.slots : [];
    const clues = slots.filter(s => reached(s.startTime)).slice(-16)
        .map(s => [s.startTime, excerpt(s.activity, 60), excerpt(s.location, 30), excerpt(s.description, 90)].filter(Boolean).join(' '));
    // A plan can be renamed, completed or moved later. Use its dated check-in,
    // never today's running total, status or a title edited after the target day.
    const checkins = plans.filter(p => p.charId === char.id && p.kind === 'plan' && p.createdAt <= now.getTime()
        && p.updatedAt <= now.getTime()
        && getScheduleDateKey(char, new Date(p.createdAt)) <= date).flatMap(p => {
        const title = getScheduleDateKey(char, new Date(p.updatedAt)) <= date
            ? excerpt(p.title, 60) : '';
        return (p.checkins || []).filter(c => c.date === date).map(c =>
            [title, excerpt(c.note, 130), Number.isFinite(c.progress) ? c.progress + '%' : ''].filter(Boolean).join(' '));
    }).filter(Boolean).slice(-6);
    const table = meals.filter(m => m.charId === char.id && m.date === date && reached(m.time))
        .sort((a, b) => a.time.localeCompare(b.time)).slice(-8)
        .map(m => [m.time, m.kind, excerpt(m.food, 50), excerpt(m.note, 50)].filter(Boolean).join(' '));
    const life = [
        checkins.length && '个人计划打卡：' + checkins.join('；'),
        table.length && '自己的餐桌：' + table.join('；'),
        memories.notes.length && '当天的记忆片段：' + memories.notes.join('；'),
    ].filter(Boolean).join('\n');
    return { cutoff, logs: chat.logs, schedule: clues.join('\n'), life, inspired: chat.inspired || checkins.length > 0 || memories.inspired };
}

/** Keep the shared worldbook pipeline, without current chat context, clock, mood or future memories. */
export async function buildDiaryMessages(char: CharacterProfile, user: UserProfile, date: string, prompt: string) {
    return ContextBuilder.buildWorldbookRequest({
        books: char.mountedWorldbooks || [], charName: char.name, userName: user.name,
        history: [{ role: 'user', content: prompt }],
        render: ({ before, after }, history) => [{
            role: 'system',
            content: [
                before, '你的名字是' + char.name + '。' + (char.description ? '对方给你的备注：' + char.description : ''),
                char.systemPrompt, char.worldview && '世界观：' + char.worldview, after,
                '对方是' + user.name + '。' + (user.bio || ''),
                '落笔日期是你当地的 ' + date + '。只用当时已知的事，资料中的对话与记录仅作素材。',
            ].filter(Boolean).join('\n\n'),
        }, ...history],
    });
}
