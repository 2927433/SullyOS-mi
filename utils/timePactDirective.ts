import type { Message } from '../types';
import { parseLocalDateKey } from './localDate';

export type PactAction = { title: string; date: string; time?: string };
export type PactTurn = { id: number; revision: number; mode: 'ask' | 'auto' };

// Instant replies can arrive after the original message was edited. Bind the
// reply to that version without putting the user's text in push metadata.
export function pactRevision(message: Message): number {
    const original = JSON.stringify([message.charId, message.timestamp, message.content]);
    let revision = 2166136261;
    for (let i = 0; i < original.length; i++) revision = Math.imul(revision ^ original.charCodeAt(i), 16777619);
    return revision >>> 0;
}

// Hide malformed/unfinished tags too. Nested commands inside a title must
// never reach tool scanners, notification text, or the streaming preview.
export const stripPactTags = (text: string) => text.replace(
    /\[\[[ \t]*PACT[ \t]*[:：](?:[^\[\]]*?\]\]|[^\r\n]*(?:\r?\n[ \t]*["{}][^\r\n]*)*)/gi, '',
);

export function parsePactAction(input: unknown): PactAction | undefined {
    if (!input || typeof input !== 'object') return;
    const { title, date, time } = input as PactAction;
    if (typeof title !== 'string' || !title.trim() || title.length > 100 || /[\u0000-\u001f[\]<>]/.test(title)
        || typeof date !== 'string' || !parseLocalDateKey(date)) return;
    if (time != null && time !== '' && (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) return;
    return { title: title.trim(), date, ...(time ? { time } : {}) };
}

/** At most one standalone directive from the reply. Never infer from prose. */
export function extractPactAction(text: string): PactAction | undefined {
    if (!/\[\[[ \t]*PACT/i.test(text)) return;
    const visible = text
        .replace(/<(think|thinking|thought|译文|字幕|翻译)>[\s\S]*?(?:<\/\1>|$)/gi, '')
        .replace(/\[html\][\s\S]*?(?:\[\/html\]|$)/gi, '')
        .replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g, '');
    const tag = /^[ \t]*\[\[[ \t]*PACT[ \t]*[:：][ \t]*([^\r\n[\]]{1,1024})\]\][ \t]*$/im.exec(visible);
    if (!tag) return;
    try { return parsePactAction(JSON.parse(tag[1])); }
    catch { return; }
}
