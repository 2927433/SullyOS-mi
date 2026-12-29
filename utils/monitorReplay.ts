import type { Message } from '../types';
import { cleanMonitorText } from './monitorText';

export type MonitorSnapshot = Message & { metadata: { monitor: Record<string, any> } };
type ReplayAction = 'favorite' | 'unfavorite' | 'delete';

const storageKey = (charId: string) => `sully:monitor-replay:${charId}`;
const belongsTo = (item: Message, charId: string): item is MonitorSnapshot =>
  !!charId && item?.charId === charId && !item.groupId && item.type === 'monitor_card'
  && !!item.metadata?.monitor && typeof item.metadata.monitor === 'object';

const capturedAt = (item: MonitorSnapshot) =>
  Number(item.metadata.monitor.capturedAt || item.metadata.monitor.createdAt || item.timestamp) || 0;

// A shared card gets a new message id and can be sent well after the capture.
export const replayKey = (item: MonitorSnapshot) => String(capturedAt(item) || item.id);
export const isShared = (item: MonitorSnapshot) =>
  item.id >= 0 || item.metadata.monitor.shared === true || item.metadata.monitor.status === 'live';
export const isFavorite = (item: MonitorSnapshot) => item.metadata.monitor.favorite === true;
export const canDelete = (item: MonitorSnapshot) =>
  item.id < 0 && !isShared(item) && !isFavorite(item) && item.metadata.monitor.status !== 'pending';

function withMonitor(item: MonitorSnapshot, fields: Record<string, unknown>): MonitorSnapshot {
  return { ...item, metadata: { ...item.metadata, monitor: { ...item.metadata.monitor, ...fields } } };
}

function normalize(item: MonitorSnapshot): MonitorSnapshot {
  const monitor = item.metadata.monitor;
  return withMonitor({ ...item, content: cleanMonitorText(item.content) }, {
    capturedAt: capturedAt(item),
    roomLabel: cleanMonitorText(monitor.roomLabel || monitor.roomName),
    image: monitor.image || monitor.imageToken,
    description: cleanMonitorText(monitor.description),
    reason: cleanMonitorText(monitor.reason),
    imagePrompt: cleanMonitorText(monitor.imagePrompt),
    awarenessReply: cleanMonitorText(monitor.awarenessReply),
  });
}

function storedRows(charId: string): Message[] {
  const raw = localStorage.getItem(storageKey(charId));
  if (raw === null) return [];
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error('无法读取原有监控回放');
  return rows;
}

export function readMonitorReplay(charId: string): MonitorSnapshot[] {
  return storedRows(charId).filter(item => belongsTo(item, charId)).map(normalize);
}

export function writeMonitorReplay(charId: string, snapshots: MonitorSnapshot[]) {
  if (!charId || snapshots.some(item => !belongsTo(item, charId))) throw new Error('监控回放与当前角色不符');
  // Preserve unrecognized records. A corrupt archive or full quota must never silently
  // replace the old archive with an empty or truncated one.
  const unknown = storedRows(charId).filter(item => !belongsTo(item, charId));
  localStorage.setItem(storageKey(charId), JSON.stringify([...snapshots, ...unknown]));
}

export function mergeMonitorReplay(charId: string, recent: Message[], replay: MonitorSnapshot[]): MonitorSnapshot[] {
  const merged = new Map<string, MonitorSnapshot>();
  for (const item of replay) {
    if (belongsTo(item, charId)) merged.set(replayKey(item), item);
  }
  for (const item of recent) {
    if (!belongsTo(item, charId)) continue;
    const key = replayKey(item);
    const saved = merged.get(key);
    // The chat copy proves sharing, but favorites belong to the local album only.
    merged.set(key, withMonitor(saved || normalize(item), { shared: true, favorite: saved ? isFavorite(saved) : false }));
  }
  return [...merged.values()].sort((a, b) => capturedAt(b) - capturedAt(a));
}

export function changeMonitorReplay(charId: string, selected: MonitorSnapshot[], action: ReplayAction): MonitorSnapshot[] {
  const current = readMonitorReplay(charId);
  const targets = new Map(selected.filter(item => belongsTo(item, charId)).map(item => [replayKey(item), item]));
  if (!targets.size) return current;
  const next: MonitorSnapshot[] = [];
  for (const item of current) {
    const key = replayKey(item);
    const target = targets.get(key);
    if (!target) {
      next.push(item);
      continue;
    }
    targets.delete(key);
    if (action === 'delete') {
      // Recheck against storage in case another tab has starred or shared this photo.
      if (!canDelete(item) || !canDelete(target)) next.push(item);
    } else {
      next.push(withMonitor(item, { favorite: action === 'favorite', shared: isShared(item) || isShared(target) }));
    }
  }
  if (action === 'favorite') {
    // The original album kept just 60 entries. Older shared photos can still be saved from chat.
    for (const item of targets.values()) {
      if (isShared(item)) next.push(withMonitor(normalize(item), { favorite: true, shared: true }));
    }
  }
  writeMonitorReplay(charId, next);
  return next;
}
