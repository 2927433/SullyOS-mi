import type { Message } from '../types';
import { PLAY_KINDS, STORIES, type TRPGStory } from './trpgStories';

type Invitation = { charId: string; storyId: string };
type Answer = 'accepted' | 'later';
type LastTicket = { id: number; sentAt: number; quietUntil: number; storyId: string; pending: boolean };
type Outgoing = Omit<Message, 'id' | 'timestamp'>;

const DAY = 86_400_000;
const EXPIRY = 7 * DAY;
const key = (id: string) => 'sully:trpg-invites:' + id;
const latestKey = (id: string) => 'sully:trpg-ticket:' + id;
export const isTrpgInviteExpired = (timestamp: number) => timestamp + EXPIRY <= Date.now();
const changed = () => window.dispatchEvent(new Event('trpg-invites-changed'));

export function getInviteEnabled(charId: string): boolean {
    try { return !!charId && localStorage.getItem(key(charId)) === '1'; }
    catch { return false; }
}

export function setInviteEnabled(charId: string, enabled: boolean): void {
    if (!charId || enabled === getInviteEnabled(charId)) return;
    if (enabled) localStorage.setItem(key(charId), '1');
    else localStorage.removeItem(key(charId));
    changed();
}

// Index failure must never reject an already saved chat reply or repeat it.
const volatileTickets = new Map<string, LastTicket>();
function remember(charId: string, ticket: LastTicket) {
    try {
        localStorage.setItem(latestKey(charId), JSON.stringify(ticket));
        volatileTickets.delete(charId);
    } catch { volatileTickets.set(charId, ticket); }
}

function lastTicket(charId: string): LastTicket | undefined {
    if (volatileTickets.has(charId)) return volatileTickets.get(charId);
    try {
        const last = JSON.parse(localStorage.getItem(latestKey(charId)) || 'null');
        if (Number.isSafeInteger(last?.id) && Number.isFinite(last.sentAt) && Number.isFinite(last.quietUntil)) return last;
    } catch { /* No local index yet. */ }
}

function canInvite(charId: string, last: LastTicket | undefined): boolean {
    if (!getInviteEnabled(charId)) return false;
    if (!last) return true;
    return Date.now() >= (last.pending ? last.sentAt + EXPIRY : last.quietUntil);
}

// One playable title per genre, no character data or hidden plot in the request.
// The ticket line is also readable as-is on an older notification client.
export function buildTrpgInvitePrompt(charId: string, turn?: Message): string {
    if (!getInviteEnabled(charId)) return '';
    const last = lastTicket(charId);
    if (!canInvite(charId, last)) return '';
    if (turn) {
        if (turn.charId !== charId || turn.role !== 'user' || turn.type !== 'text' || turn.groupId || turn.metadata?.hidden) return '';
        // In a regular conversation only occasionally offer the choice. An existing
        // proactive send (no turn) is itself an opportunity to suggest a game.
        if (turn.id % 5 && !/无聊|放假|下班|有空|周末|闲|想玩|玩[点个一嘛吗啥]|来一局|游戏|跑团|剧本|推理|密室|派对|TRPG|bored|free time|play a game/i.test(turn.content)) return '';
    }
    const titles = Object.entries(PLAY_KINDS).map(([kind, genre]) => {
        const pool = STORIES.filter(s => s.kind === kind && s.id !== last?.storyId);
        const story = pool[(turn?.id ?? last?.id ?? 0) % pool.length];
        return story ? genre.label + '《' + story.title + '》' : '';
    }).filter(Boolean);
    return '仅在你自己有兴致、气氛合适时，才顺口邀对方玩一局，末尾在翻译标签外独占一行写 🎟️《剧名》，仅选一个。别催，不合适就完全不提。可选 ' + titles.join('、');
}

// Match a complete ticket in visible assistant text only. Quoted speech,
// discussion of a title and user-supplied game data cannot open an invite.
export function takeTrpgTicket(text: string): { text: string; story?: TRPGStory } {
    if (!text.includes('🎟') && !text.includes('🎫')) return { text };
    let story: TRPGStory | undefined;
    const rest = text.replace(/^[ \t]*(?:🎟️?|🎫)[ \t]*《([^《》\r\n]{1,40})》[ \t]*[。！!]*[ \t]*\r?$/gmu, (line, title) => {
        const known = STORIES.find(s => s.title === title.trim());
        if (!known) return line;
        story ??= known;
        return '';
    });
    return story ? { text: rest.trim(), story } : { text };
}

export function createTrpgInvitation(charId: string, story: TRPGStory) {
    return {
        charId, role: 'assistant' as const, type: 'trpg_card' as const,
        content: '邀请你一起玩《' + story.title + '》',
        metadata: { trpgInvite: { charId, storyId: story.id }, status: 'pending' },
    };
}

const running = new Set<string>();
async function exclusive(charId: string, task: () => Promise<boolean>) {
    // The same reply can arrive from the local chat and an inbox catch-up.
    if (typeof navigator !== 'undefined' && navigator.locks)
        return navigator.locks.request(key(charId), task);
    if (running.has(charId)) return false;
    running.add(charId);
    try { return await task(); }
    finally { running.delete(charId); }
}

export async function deliverTrpgInvitation(
    charId: string, story: TRPGStory, persist: (msg: Outgoing) => Promise<number>, sentAt = Date.now(),
): Promise<boolean> {
    return exclusive(charId, async () => {
        const previous = lastTicket(charId);
        if (!canInvite(charId, previous) || sentAt + EXPIRY <= Date.now() || (previous && sentAt < previous.quietUntil)) return false;
        const id = await persist(createTrpgInvitation(charId, story));
        const ticket: LastTicket = { id, sentAt, quietUntil: sentAt + DAY, storyId: story.id, pending: true };
        remember(charId, ticket);
        changed();
        return true;
    });
}

function validTicket(m: Message | null, charId: string, last: LastTicket): m is Message {
    return !!m && m.charId === charId && !m.groupId && m.role === 'assistant' && m.type === 'trpg_card'
        && m.id === last.id && m.metadata?.status === 'pending'
        && m.metadata?.trpgInvite?.charId === charId && m.metadata.trpgInvite.storyId === last.storyId
        && STORIES.some(s => s.id === last.storyId);
}

async function pending(charId: string) {
    const last = lastTicket(charId);
    if (!getInviteEnabled(charId) || !last?.pending || last.sentAt + EXPIRY <= Date.now()) return null;
    const { DB } = await import('./db');
    const m = await DB.getMessageById(last.id);
    if (validTicket(m, charId, last) && getInviteEnabled(charId)) return m;
    // Deleting a message cannot make a previously issued ticket usable again.
    if (!m && lastTicket(charId)?.id === last.id)
        remember(charId, { ...last, pending: false });
    return null;
}

export async function getPendingTrpgInvites(charIds: string[]): Promise<Message[]> {
    const results = await Promise.all(Array.from(new Set(charIds), pending));
    return results.filter((m): m is Message => !!m).sort((a, b) => b.timestamp - a.timestamp);
}

let launch: Invitation | null = null;
export function consumeTrpgLaunch(): Invitation | null {
    const current = launch;
    launch = null;
    return current;
}

export async function answerTrpgInvite(message: Message, answer: Answer): Promise<boolean> {
    const { charId } = message;
    return exclusive(charId, async () => {
        const current = await pending(charId);
        const last = lastTicket(charId);
        if (!current || !last || !validTicket(message, charId, last) || current.id !== message.id) return false;
        const { DB } = await import('./db');
        if (!getInviteEnabled(charId)) return false;
        let applied = false;
        await DB.updateMessageMetadata(message.id, previous => {
            if (previous?.status !== 'pending' || previous?.trpgInvite?.charId !== charId || previous.trpgInvite.storyId !== last.storyId)
                return previous;
            applied = true;
            return { ...previous, status: answer };
        });
        if (!applied) return false;
        const quietUntil = answer === 'later' ? Date.now() + 3 * DAY : last.quietUntil;
        remember(charId, { ...last, pending: false, quietUntil });
        changed();
        if (answer === 'accepted') {
            launch = { charId, storyId: last.storyId };
            window.dispatchEvent(new Event('trpg-launch'));
        }
        return true;
    });
}
