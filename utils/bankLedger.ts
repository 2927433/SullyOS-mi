import type { BankMode, BankNote, BankTransaction } from '../types';
import { roundMoney, sumMoney } from './format';
import { openDB, transactionDone } from './db';

export const BANK_MODES = {
  quiet: '安静记账', sometimes: '偶尔聊聊', always: '每笔回应',
} as const;

export const visibleExpenses = (txs: BankTransaction[], charId: string) =>
  txs.filter(t => t.kind !== 'income' && !t.hiddenFrom?.includes(charId));

export function spentOn(txs: BankTransaction[], day: string) {
  return sumMoney(txs.filter(t => t.kind !== 'income' && t.dateStr === day).map(t => t.amount));
}

export function savedPoints(txs: BankTransaction[], day: string, budget: number) {
  if (!txs.some(t => t.dateStr === day && t.kind !== 'income')) return 0;
  return Math.max(0, Math.floor(roundMoney(budget - spentOn(txs, day))));
}

export function wantsReview(mode: BankMode, charId: string, tx: BankTransaction, txs: BankTransaction[], budget: number) {
  if (!charId || tx.review || tx.hiddenFrom?.includes(charId) || mode === 'quiet') return false;
  if (mode === 'always') return true;
  if (mode !== 'sometimes' || tx.kind === 'income') return false;
  const prior = visibleExpenses(txs, charId).filter(t => t.id !== tx.id && t.dateStr === tx.dateStr);
  // Make the decision locally and at most once for an occasional buddy per day.
  if (prior.some(t => t.review?.charId === charId)) return false;
  const spent = sumMoney(prior.map(t => t.amount));
  return tx.amount >= Math.max(50, budget / 2)
    || (budget > 0 && spent <= budget && roundMoney(spent + tx.amount) > budget)
    || prior.some(t => t.note === tx.note)
    || /限定|礼物|生日|演唱会|周边|谷子|手办|机票/.test(tx.note);
}

export const looksLikeSameEntry = (a: BankTransaction, b: BankTransaction) =>
  a.id !== b.id && a.dateStr === b.dateStr && a.amount === b.amount
  && (a.kind ?? 'expense') === (b.kind ?? 'expense')
  && (a.note.trim() === b.note.trim() || !!b.source || !!a.source);

// Compare and update in the same transaction. Slow replies must never recreate a
// deleted entry, undo a source price change or make a hidden purchase visible.
export async function changeBankEntry(id: string, change: (current: BankTransaction) => BankTransaction | null) {
  const db = await openDB();
  const tx = db.transaction('bank_transactions', 'readwrite');
  const done = transactionDone(tx, 'changeBankEntry');
  const store = tx.objectStore('bank_transactions');
  const get = store.get(id);
  let updated: BankTransaction | null = null;
  get.onsuccess = () => {
    if (!get.result) return;
    updated = change(get.result);
    if (updated) store.put(updated);
  };
  await done;
  return updated;
}

export function attachReview(entry: BankTransaction, review: BankNote) {
  return changeBankEntry(entry.id, row => {
    if (row.review || row.hiddenFrom?.includes(review.charId)
      || row.amount !== entry.amount || row.note !== entry.note || row.kind !== entry.kind
      || row.dateStr !== entry.dateStr || row.sourceId !== entry.sourceId || row.category !== entry.category) return null;
    return { ...row, review };
  });
}
