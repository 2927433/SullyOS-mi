import { recordDatabaseRead } from './databaseOpenDiagnostics';

// No database imports: db.ts can report failures without introducing a cycle.
export type DatabaseFailure = { name: string; message: string };
const listeners = new Set<(failure: DatabaseFailure) => void>();

export function databaseFailure(error: unknown): DatabaseFailure {
  try {
    if (error == null) return { name: 'AbortError', message: 'IndexedDB transaction aborted' };
    if (typeof error === 'string') return { name: 'Error', message: error || '未知数据库错误' };
    if (typeof error === 'object') {
      const rec = error as { name?: unknown; message?: unknown; code?: unknown; type?: unknown };
      const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : 'Error';
      if (typeof rec.message === 'string' && rec.message.trim()) return { name, message: rec.message.trim() };
      if (typeof Event !== 'undefined' && error instanceof Event) {
        return { name: error.type || name, message: `浏览器存储事件异常 (${error.type || 'error'})` };
      }
      if (typeof rec.code === 'string' || typeof rec.code === 'number') return { name, message: `code=${String(rec.code)}` };
      return { name, message: name !== 'Error' ? name : '未知数据库错误' };
    }
    return { name: 'Error', message: String(error) };
  } catch {
    return { name: 'Error', message: '未知数据库错误' };
  }
}

export function reportDatabaseFailure(error: unknown) {
  const failure = databaseFailure(error);
  for (const listener of listeners) listener(failure);
}

export function subscribeDatabaseFailure(listener: (failure: DatabaseFailure) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// IndexedDB and localStorage are deliberately separate. When a browser clears an
// IndexedDB database, this local record lets us distinguish a fresh install from
// an unexpected reset and warn before the app seeds empty defaults.
export const DATABASE_NOTICE_PREFIX = 'sullyos_notice_db_';
const KNOWN_KEY = `${DATABASE_NOTICE_PREFIX}known_v1`;
const LOSS_KEY = `${DATABASE_NOTICE_PREFIX}loss_v1`;
export type DatabaseLossSource = 'reported' | 'inferred';
const lossListeners = new Set<() => void>();

function knownDatabases(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KNOWN_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter(name => typeof name === 'string') : [];
  } catch { return []; }
}

export function noteDatabaseOpened(name: string) {
  try {
    const names = knownDatabases();
    if (!names.includes(name)) localStorage.setItem(KNOWN_KEY, JSON.stringify([...names, name]));
  } catch { /* localStorage may be disabled */ }
}

export function noteDatabaseCreated(name: string, browserReportedLoss: boolean): DatabaseLossSource | null {
  let source: DatabaseLossSource | null = null;
  try {
    source = browserReportedLoss ? 'reported' : knownDatabases().includes(name) ? 'inferred' : null;
    if (source) localStorage.setItem(LOSS_KEY, source);
  } catch { /* localStorage may be disabled */ }
  if (source) for (const listener of lossListeners) listener();
  return source;
}

export function forgetDatabase(name: string) {
  try { localStorage.setItem(KNOWN_KEY, JSON.stringify(knownDatabases().filter(known => known !== name))); } catch { /* ignore */ }
}

export function pendingDatabaseLoss(): DatabaseLossSource | null {
  try {
    const source = localStorage.getItem(LOSS_KEY);
    return source === 'reported' || source === 'inferred' ? source : null;
  } catch { return null; }
}

export function acknowledgeDatabaseLoss() {
  try { localStorage.removeItem(LOSS_KEY); localStorage.removeItem(KNOWN_KEY); } catch { /* ignore */ }
}

export function subscribeDatabaseLoss(listener: () => void) {
  lossListeners.add(listener);
  return () => { lossListeners.delete(listener); };
}

/** Read actual storage before mounting providers that seed defaults or start sync. */
export async function checkDatabaseReadable(open: () => Promise<IDBDatabase>): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['characters', 'messages', 'assets'], 'readonly');
      for (const name of ['characters', 'messages', 'assets']) tx.objectStore(name).count();
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('本地数据读取失败'));
    });
  }
  catch (error) { recordDatabaseRead(db, error); throw error; }
  recordDatabaseRead(db);
}
