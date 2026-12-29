import type { CharacterProfile } from '../types';
import { getLocalDateKey } from './localDate';
import { getScheduleWallClock } from './scheduleTime';
import { isFavorite, type MonitorSnapshot } from './monitorReplay';
import type { MonitorRoom } from './monitorRooms';

export function frameInfo(item: MonitorSnapshot, character: CharacterProfile) {
  const meta = item.metadata.monitor;
  const local = getScheduleWallClock(character, new Date(Number(meta.capturedAt) || item.timestamp));
  return {
    item,
    name: String(meta.roomLabel || meta.roomName || '家中'),
    date: /^\d{4}-\d\d-\d\d$/.test(meta.captureDate) ? String(meta.captureDate) : getLocalDateKey(local),
    time: /^\d\d:\d\d:\d\d$/.test(meta.captureTime) ? String(meta.captureTime) : local.toTimeString().slice(0, 8),
    image: String(meta.image || meta.imageToken || ''),
    detected: meta.awarenessDetected === true,
  };
}

export type Frame = ReturnType<typeof frameInfo>;
export type AlbumFilter = 'all' | 'favorites' | 'detected';

export function roomPreview(frames: Frame[], room: MonitorRoom) {
  // New snapshots are prepended. Old cards may only have a label, or a pre-migration camera id.
  return frames.find(f => f.image && (f.item.metadata.monitor.room === room.id || f.name === room.name));
}

export function groupFrames(frames: Frame[], filter: AlbumFilter, room: string, date: string) {
  const groups = new Map<string, Frame[]>();
  for (const frame of frames) {
    if (room && frame.name !== room || date && frame.date !== date) continue;
    if (filter === 'favorites' && !isFavorite(frame.item) || filter === 'detected' && !frame.detected) continue;
    const group = groups.get(frame.date);
    if (group) group.push(frame);
    else groups.set(frame.date, [frame]);
  }
  return Array.from(groups.entries());
}
