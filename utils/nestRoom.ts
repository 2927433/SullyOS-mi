import type { RoomGeneratedState, RoomItem } from '../types';
import type { NestLife } from './nestLife';
import { extractJson } from './safeApi';

const clean = (s: unknown, limit: number) => typeof s === 'string'
    ? s.replace(/\\n/g, '\n').trim().slice(0, limit) : '';

/** The room reads a small snapshot, never the diary body or a list of private gifts. */
export function nestRoomPrompt(life: NestLife, items: RoomItem[], chat: string, clock: string, visit: string, quiet: boolean) {
    const things = items.filter(i => i.isInteractive).map(i => ({
        id: i.id, name: clean(i.name, 50), hint: clean(i.descriptionPrompt, 140),
    }));
    const facts = (['meal', 'plan', 'gift'] as const).flatMap(kind =>
        life.traces.filter(t => t.kind === kind).slice(0, 4).map(t =>
            [t.date, t.time, t.detail, clean(t.title, 64), t.progress == null ? '' : t.progress + '%'].filter(Boolean).join(' ')));
    return [
        '写你自己的小屋，保持人设。当地时间 ' + clock + '。日程：' + [life.presence.label, life.presence.activity].join(' '),
        '最近交流（仅作背景）：' + chat,
        '生活记录：' + (facts.join('；') || '暂无') + '。计划不代表已经完成，不替任何人安排、打卡。',
        '物品：' + JSON.stringify(things),
        '写一句当前状态。用旁观视角写一两处有生活气息的房间细节，如桌上没喝完的咖啡。逐件按 id 写可见细节和自然反应。随笔可留空。',
        quiet ? '现在不会与用户见面。问候和物品反应留空，不知道有人来过。' : '用户来访，写一句见面时的问候。',
        '只返回 JSON。例 {"actorStatus":"…","welcomeMessage":"","traces":["…"],"items":{"物品id":{"description":"…","reaction":""}},"notebookEntry":{"content":""}}',
        visit,
        '来访判断只放在 visit 字段，其他内容不提假设、便签或用户留下的痕迹。',
    ].join('\n');
}

export function readNestRoom(raw: string, items: RoomItem[], quiet: boolean) {
    const parsed = extractJson(raw, { allowTruncated: false, silent: true });
    const result = parsed?.result ?? parsed;
    const state: RoomGeneratedState = {
        actorStatus: clean(result?.actorStatus, 90),
        welcomeMessage: quiet ? '' : clean(result?.welcomeMessage, 120),
        items: {}, actorAction: 'idle',
        traces: Array.isArray(result?.traces)
            ? result.traces.map((s: unknown) => clean(s, 120)).filter(Boolean).slice(0, 3) : [],
    };
    for (const item of items) {
        if (!item.isInteractive || Object.hasOwn(Object.prototype, item.id)) continue;
        const value = result?.items?.[item.id] ?? result?.items?.[item.name];
        const description = clean(value?.description, 400);
        if (description) state.items[item.id] = { description, reaction: quiet ? '' : clean(value.reaction, 100) };
    }
    if (!state.actorStatus && !state.welcomeMessage && !state.traces?.length && !Object.keys(state.items).length)
        throw new Error('没读到房间细节，已保留上一次的布置和记录');
    return { state, note: clean(result?.notebookEntry?.content, 1200), visit: result?.visit };
}

export const nestGiftId = (id: string) => 'nest-gift-' + id;

/** A local, portable sticker, with a wrapped parcel for older gifts without an emoji. */
export function nestGiftIcon(emoji: string) {
    const safe = Array.from(emoji || '').filter(c => /[\p{Extended_Pictographic}\uFE0F\u200D]/u.test(c)).slice(0, 7).join('');
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text font-size="48" x="32" y="51" text-anchor="middle">' +
        (safe || '🎁') + '</text></svg>');
}
