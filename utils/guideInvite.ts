import type { Message } from '../types';
import { isVisibleChatMessage } from './chatMessageVisibility';
import { pactRevision } from './timePactDirective';

// Sent only with the originating private reply. Never persist the user's
// message or the assistant's invitation text outside the chat database.
export type GuideInviteTurn = { id: number; revision: number; optIn: string };
type Inbox = { optIn: string; sentAt: number; lastTurn: number; pending: boolean };
const key = (id: string) => 'sully:guidebook:invitation:' + id;
const DAY = 86_400_000;

function inbox(id: string): Inbox {
    const stored = localStorage.getItem(key(id));
    if (stored === null) return { optIn: '', sentAt: 0, lastTurn: 0, pending: false };
    const data: unknown = JSON.parse(stored);
    if (data && typeof data === 'object' && 'optIn' in data && typeof data.optIn === 'string'
        && 'sentAt' in data && typeof data.sentAt === 'number' && Number.isSafeInteger(data.sentAt)
        && 'lastTurn' in data && typeof data.lastTurn === 'number' && Number.isSafeInteger(data.lastTurn)
        && 'pending' in data && typeof data.pending === 'boolean') {
        return { optIn: data.optIn, sentAt: data.sentAt, lastTurn: data.lastTurn, pending: data.pending };
    }
    throw new Error('攻略本邀请暂时无法读取');
}

function write(id: string, state: Inbox) {
    localStorage.setItem(key(id), JSON.stringify(state));
    window.dispatchEvent(new Event('guide-invites-changed'));
}

export function getGuideInviteEnabled(id: string): boolean {
    try { return !!id && !!inbox(id).optIn; }
    catch { return false; }
}

export function setGuideInviteEnabled(id: string, enabled: boolean): void {
    if (!id) return;
    const state = inbox(id);
    if (enabled === !!state.optIn) return;
    const optIn = enabled ? (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)) : '';
    write(id, { ...state, optIn, pending: false });
}

export function getGuideInvite(id: string): { text: string; timestamp: number } | undefined {
    if (!id) return;
    try {
        const state = inbox(id);
        if (state.optIn && state.pending && state.sentAt + 7 * DAY > Date.now()) {
            return { text: '想邀你玩一局《攻略本》', timestamp: state.sentAt };
        }
    } catch { /* Unavailable local storage must not block the rest of the lobby. */ }
}

export function dismissGuideInvite(id: string): void {
    if (!id) return;
    const state = inbox(id);
    if (state.pending) write(id, { ...state, pending: false });
}

function eligible(id: string, m: Message) {
    return !!id && m.charId === id && isVisibleChatMessage(m) && !m.metadata?.hidden
        && m.metadata?.source !== 'story_theater' && !m.metadata?.shijiOrder && !m.metadata?.agreement
        && m.type === 'text' && m.role === 'user' && Number.isSafeInteger(m.id)
        && typeof m.content === 'string' && !!m.content.trim();
}

function due(state: Inbox, turn: number, at: number) {
    return !!state.optIn && turn > state.lastTurn && (!state.sentAt || at - state.sentAt >= (state.pending ? 7 : 3) * DAY);
}

// Only offer one game per turn. When both apps are enabled, explicit requests
// take precedence and occasional shared opportunities rotate between them.
export function guideInviteOpportunity(id: string, m: Message, hasTrpgOffer: boolean) {
    if (!eligible(id, m) || /跑团|剧本杀|TRPG|不想玩|别邀请|别约我/i.test(m.content)) return;
    if (!/攻略本|反向攻略|默契|恋爱游戏|乙女|galgame/i.test(m.content)) {
        if (hasTrpgOffer && m.id % 5 > 1) return;
        if (m.id % 11 && !/无聊|有空|空闲|你了解我|周末|想玩|游戏|来一局|bored|play a game/i.test(m.content)) return;
    }
    try {
        const state = inbox(id);
        if (!due(state, m.id, Date.now())) return;
        const turn: GuideInviteTurn = { id: m.id, revision: pactRevision(m), optIn: state.optIn };
        const prompt = '仅当气氛合适且你真想挑战攻略对方时，才顺口邀玩恋爱游戏。邀请那句用 🎮 开头，带上《攻略本》和问号。平时不提，不催。';
        return { turn, prompt };
    } catch { return; }
}

export function isGuideInviteLine(content: string): boolean {
    // An ordinary visible sentence works unchanged in bilingual and streaming chat.
    return /^🎮\uFE0F?[^<>\r\n]{0,90}《攻略本》[^<>\r\n]{0,90}[?？]/mu.test(content.trim());
}

export async function rememberGuideInvite(id: string, turn: GuideInviteTurn, sentAt = Date.now(), signal?: AbortSignal) {
    if (signal?.aborted || !turn?.optIn || !Number.isSafeInteger(turn.id)
        || !Number.isSafeInteger(sentAt) || sentAt + 7 * DAY <= Date.now()) return;
    const { DB } = await import('./db');
    const source = await DB.getMessageById(turn.id);
    if (signal?.aborted || !source || !eligible(id, source) || pactRevision(source) !== turn.revision) return;
    const state = inbox(id);
    if (state.optIn !== turn.optIn || !due(state, turn.id, sentAt)) return;
    write(id, { optIn: state.optIn, sentAt, lastTurn: turn.id, pending: true });
}
