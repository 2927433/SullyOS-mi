import type { BankTransaction } from '../types';
import { openDB, transactionDone } from './db';
import { getLocalDateKey } from './localDate';
import { roundMoney } from './format';

// The ledger owns the link, price and visibility. Do not copy them into a
// shareable meal, receipt, chat message or model input.
type Source = 'meal' | 'purchase';
export const BANK_TX_STORE = 'bank_transactions';
export type LinkChoice = {
    amount: number;
    hiddenFrom: string[];
    expected: string;
    duplicate?: string;
    cancel?: true;
};

export type SourceExpense = {
    source: Source;
    sourceId: string;
    note: string;
    category: string;
    timestamp: number;
    amount?: number;
    mealTea?: boolean;
};

export const ledgerKey = (row?: BankTransaction) => row
    ? JSON.stringify([row.id, row.amount, row.dateStr, row.note, row.hiddenFrom || []]) : '';

export const findLinked = (rows: BankTransaction[], source: Source, id: string) =>
    rows.find(row => row.source === source && row.sourceId === id);

export const sameDayExpenses = (rows: BankTransaction[], date: string, amount: number) =>
    rows.filter(row => row.kind !== 'income' && row.dateStr === date && roundMoney(row.amount) === amount);

function detach(store: IDBObjectStore, row: BankTransaction, keep = false) {
    if (!keep && !row.linkedExisting) return store.delete(row.id);
    const { source, sourceId, linkedExisting, ...original } = row;
    if (linkedExisting) delete original.mealTea;
    return store.put(original);
}

export function detachMeals(store: IDBObjectStore, rows: BankTransaction[], ids: Set<string>, keep: boolean) {
    for (const row of rows) {
        if (row.source === 'meal' && row.sourceId && ids.has(row.sourceId)) detach(store, row, keep);
    }
}

/** Only invoked inside a read/write transaction covering BOTH stores.
 * Existing links update in place. A new link always needs a user choice.
 * Recheck both visibility and matching candidates under the write lock. */
export function syncExpense(store: IDBObjectStore, rows: BankTransaction[], entry: SourceExpense, choice?: LinkChoice | null) {
    const { source, sourceId, timestamp, note, category, mealTea } = entry;
    const current = findLinked(rows, source, sourceId);
    const stale = () => new Error('账本有了变化，请重新打开这条记录。');
    if (choice && choice.expected !== ledgerKey(current)) throw stale();
    if (choice === null || choice?.cancel) {
        if (current) detach(store, current);
        return;
    }
    if (!choice && !current) return;
    const amount = roundMoney(entry.amount ?? choice?.amount ?? current?.amount ?? 0);
    if (!(amount > 0) || !Number.isFinite(timestamp)) throw new Error('请检查消费金额和日期。');
    if (choice && choice.amount !== amount) throw new Error('请按最新实付金额记账。');
    const dateStr = getLocalDateKey(new Date(timestamp));
    const hiddenFrom = choice?.hiddenFrom ?? current?.hiddenFrom ?? [];
    let original = current;
    if (!current) {
        const matches = sameDayExpenses(rows, dateStr, amount);
        if (choice?.duplicate && choice.duplicate !== 'new') {
            original = matches.find(row => row.id === choice.duplicate);
            if (!original) throw stale();
            // Never replace another source or reprice a life record already
            // represented by its own chat card. Keep all prior privacy choices.
            if (original.source || original.id.startsWith('tx-life-')) {
                const hidden = [...new Set([...(original.hiddenFrom || []), ...hiddenFrom])];
                const updated = { ...original, hiddenFrom: hidden };
                if (updated.review && hidden.includes(updated.review.charId)) delete updated.review;
                store.put(updated);
                return;
            }
        } else if (matches.length && choice?.duplicate !== 'new') {
            throw new Error('这天有同金额的记录，请核对后再保存。');
        }
    }
    const row: BankTransaction = {
        id: original?.id ?? 'sync:' + source + ':' + sourceId, source, sourceId,
        timestamp, dateStr, kind: 'expense', amount, category, note,
        hiddenFrom: current ? hiddenFrom : [...new Set([...(original?.hiddenFrom || []), ...hiddenFrom])],
        ...(source === 'meal' ? { mealTea } : {}),
    };
    if (original && (!current || current.linkedExisting)) {
        row.linkedExisting = true;
        row.note = original.note;
        row.category = original.category;
        if (original.dateStr === dateStr) row.timestamp = original.timestamp;
    }
    if (original?.review && original.amount === amount && original.note === row.note && original.dateStr === dateStr
        && !row.hiddenFrom?.includes(original.review.charId)) row.review = original.review;
    if (original) store.put(row);
    else store.add(row);
}

// Purchase receipts are a single asset. Keep the existing book lock, and
// commit the checked receipt and its expense together or neither.
export async function saveLinkedReceipt(key: string, data: unknown, entry: SourceExpense, choice?: LinkChoice | null) {
    const db = await openDB();
    const tx = db.transaction(['assets', BANK_TX_STORE], 'readwrite');
    const done = transactionDone(tx, '保存购物小票和账目');
    const store = tx.objectStore(BANK_TX_STORE);
    const read = store.getAll();
    let reason: unknown;
    read.onsuccess = () => {
        try {
            syncExpense(store, read.result, entry, choice);
            tx.objectStore('assets').put({ id: key, data });
        } catch (error) { reason = error; tx.abort(); }
    };
    await done.catch(error => { throw reason || error; });
}
