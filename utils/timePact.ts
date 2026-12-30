import type { Message, Task } from '../types';
import { DB, openDB, transactionDone } from './db';
import { getLocalDateKey, parseLocalDateKey } from './localDate';
import { canKeepPact } from './pactBook';
import { parsePactDate } from './pactDate';
import { pactMatch } from './sharedTasks';
import { parsePactAction, type PactAction } from './timePactDirective';

export const PACT_CHANGED = 'sully:time-pact:changed';
export type PactMode = 'off' | 'ask' | 'auto';
export type PactNote = { id: string; charId: string; title: string; date: string; time?: string };
type Proposal = PactNote & { source: number };
type EventKey = Pick<PactNote, 'date' | 'time' | 'title'>;
type Inbox = { pending: Proposal[]; handled: number[]; declined: EventKey[] };

const modeKey = (charId: string) => 'sully:time-pact:mode:' + charId;
const inboxKey = (charId: string) => 'time-pact:inbox:' + charId;

export function getPactMode(charId: string): PactMode {
    try {
        const mode = charId && localStorage.getItem(modeKey(charId));
        return mode === 'ask' || mode === 'auto' ? mode : 'off';
    } catch { return 'off'; }
}

export function setPactMode(charId: string, mode: PactMode): void {
    if (!charId) return;
    if (mode === 'ask' || mode === 'auto') localStorage.setItem(modeKey(charId), mode);
    else localStorage.removeItem(modeKey(charId));
}

function readInbox(data: Inbox | null | undefined): Inbox {
    if (!data) return {pending: [], handled: [], declined: []};
    if (![data.pending, data.handled, data.declined].every(Array.isArray)) throw new Error('代记纸条读取失败');
    return data;
}

export async function getPactNotes(charId: string): Promise<PactNote[]> {
    if (!charId) return [];
    const {pending} = readInbox(await DB.getAssetRaw(inboxKey(charId)));
    return pending.filter(note => note.charId === charId);
}

function candidate(charId: string, message: Message) {
    if (typeof message?.content !== 'string' || !canKeepPact(message, charId)
        || !Number.isSafeInteger(message.id) || !Number.isFinite(message.timestamp)) return;
    const text = message.content.normalize('NFKC').trim();
    // Require an explicit calendar anchor in this turn, never infer an event
    // from a role's own reply, a hypothetical, a cancellation or a recap.
    if (!text || text.length > 2000 || /如果|假如|要是|也许|说不定|可能|或许|要不|考虑|不确定|还没定|还没决定|取消|不用去|不去|已(?:经)?(?:完成|结束)|[做考开忙试看]完了|结束了|[不别]用?记|别帮我记|不要.*记|不想|假设|要不要|不一定|还没想好|[[\]<>]/.test(text)) return;
    if (!/我|咱|本人/.test(text) && /[你他她您]|[吗呢?]$/.test(text)) return;
    const when = new Date(message.timestamp);
    const {date, time} = parsePactDate(text, when);
    if (!date || !parseLocalDateKey(date)) return;
    const today = getLocalDateKey(when);
    if (date < today || (date === today && time && time < when.toTimeString().slice(0, 5))) return;
    return {text, date, time};
}

export function buildPactPrompt(charId: string, message: Message): string {
    if (getPactMode(charId) === 'off') return '';
    const event = candidate(charId, message);
    if (!event) return '';
    const sample = JSON.stringify({title:'事项', date:event.date, time:event.time});
    return '仅当对方本轮说定自己的重要安排，才在回复末尾另起一行附一条（对方当地）[[PACT:' + sample
        + ']]，标题用原话关键词。假设、重复、已做或不确定则省略，勿宣称已记。';
}

const clean = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
function matches(note: EventKey, other: EventKey) {
    if (note.date !== other.date || (note.time && other.time && note.time !== other.time)) return false;
    const a = clean(note.title), b = clean(other.title);
    return a === b || (Math.min(a.length,b.length) >= 2 && (a.includes(b) || b.includes(a)));
}
function sameEvent(note: PactNote, tasks: Task[]): boolean {
    return tasks.some(t => t.deadline && matches(note,{date:t.deadline, time:t.plannedTime, title:t.title}));
}

function putTask(store: IDBObjectStore, note: Proposal) {
    const now = Date.now();
    const task: Task = {
        id:'agenda-' + crypto.randomUUID(), kind:'personal', title:note.title,
        deadline:note.date, plannedTime:note.time, originMessageId:note.source,
        audience:'selected', supervisorId:note.charId, supervisorIds:[note.charId],
        tone:'gentle', isCompleted:false, createdAt:now, updatedAt:now,
    };
    store.add(task);
}

// Read both inbox and tasks under the same lock. A concurrent confirmation,
// duplicate delivery or manual addition must not create a second task.
async function changeInbox<T>(
    charId: string,
    message: Message | null,
    update: (inbox: Inbox, tasks: Task[], store: IDBObjectStore, hasCharacter: boolean) => T | null,
): Promise<T | null> {
    const db = await openDB();
    const tx = db.transaction(['assets','tasks','messages','characters'], 'readwrite');
    const done = transactionDone(tx, '时光契约');
    const assets = tx.objectStore('assets'), tasks = tx.objectStore('tasks');
    const inbox = assets.get(inboxKey(charId));
    const stored = message ? tx.objectStore('messages').get(message.id) : null;
    const profile = tx.objectStore('characters').getKey(charId);
    const all = tasks.getAll();
    let result: T | null = null;
    let failure: unknown;
    all.onsuccess = () => {
        try {
            if (message && (!stored?.result || !candidate(charId, stored.result)
                || stored.result.timestamp !== message.timestamp || stored.result.content !== message.content)) return;
            const data = readInbox(inbox.result?.data);
            result = update(data, all.result, tasks, !!profile.result);
            if (result !== null) assets.put({id:inboxKey(charId), data});
        } catch (e) { failure = e; tx.abort(); }
    };
    try { await done; } catch (error) { throw failure || error; }
    if (result !== null && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(PACT_CHANGED, {detail:{charId}}));
    }
    return result;
}

export async function applyPactAction(
    charId: string, message: Message, action: PactAction, signal?: AbortSignal,
): Promise<'saved' | 'pending' | null> {
    const mode = getPactMode(charId);
    if (mode === 'off' || signal?.aborted) return null;
    const event = candidate(charId, message);
    const parsed = parsePactAction(action);
    if (!event || !parsed || parsed.title === '事项' || parsed.date !== event.date
        || (parsed.time && parsed.time !== event.time)) return null;
    const title = parsed.title;
    // A generated summary must still have an anchor in the actual user's words.
    if (!pactMatch(title, event.text)) return null;
    const note: Proposal = { id:crypto.randomUUID(), charId, source:message.id, title, date:event.date, time:event.time };
    return changeInbox<'saved'|'pending'>(charId, message, (inbox, tasks, store, hasCharacter) => {
        if (!hasCharacter || signal?.aborted || getPactMode(charId) !== mode
            || inbox.handled.includes(message.id) || inbox.declined.some(n => matches(note,n))
            || inbox.pending.some(n => matches(note,n)) || sameEvent(note, tasks)
            || tasks.some(t => t.originMessageId === message.id)) return null;
        inbox.handled = [message.id, ...inbox.handled].slice(0, 200);
        if (mode === 'ask') {
            inbox.pending.unshift(note);
            return 'pending';
        }
        putTask(store, note);
        return 'saved';
    });
}

export async function resolvePactNote(charId: string, id: string, accept: boolean): Promise<void> {
    if (!charId || !id) return;
    await changeInbox(charId, null, (inbox, tasks, store, hasCharacter) => {
        const index = inbox.pending.findIndex(n => n.id === id && n.charId === charId);
        if (index < 0) return null;
        const note = inbox.pending[index];
        if (accept) {
            if (!hasCharacter) throw new Error('这位角色已不存在');
            if (!sameEvent(note, tasks) && !tasks.some(t => t.originMessageId === note.source)) putTask(store, note);
        } else {
            const {title, date, time}=note;
            inbox.declined = [{title, date, time}, ...inbox.declined].slice(0,200);
        }
        inbox.pending.splice(index,1);
        return true;
    });
}
