import type { CharacterProfile, DailySchedule, Message } from '../types';
import { selectCharacterContextMessages } from './chatContextRange';
import { isChatPreviewMessage } from './chatMessageVisibility';
import { getLocalDateKey } from './localDate';
import { isScheduleFeatureOn } from './scheduleFeature';
import { getScheduleWallClock } from './scheduleTime';

/** Character-scoped monitor room books. Kept separate from chat and memory data. */
export interface MonitorRoom {
  id: string;
  name: string;
  keywords: string[];
  cameraPrompt?: string;
  enabled: boolean;
  source?: 'home' | 'saved' | 'model' | 'legacy';
  createdAt?: number;
  updatedAt?: number;
}

export const LEGACY_MONITOR_ROOMS: MonitorRoom[] = [
  { id: 'living_room', name: '客厅', keywords: ['客厅', '沙发', '电视', '茶几', '休息', '看电视'], enabled: true, source: 'legacy' },
  { id: 'study', name: '书房', keywords: ['书房', '书桌', '电脑', '写字', '看书', '工作', '学习', '文件'], enabled: true, source: 'legacy' },
  { id: 'bedroom', name: '卧室', keywords: ['卧室', '床上', '睡觉', '起床', '被子', '睡衣'], enabled: true, source: 'legacy' },
  { id: 'kitchen', name: '厨房', keywords: ['厨房', '做饭', '冰箱', '洗碗', '烤箱', '餐桌'], enabled: true, source: 'legacy' },
  { id: 'bathroom', name: '浴室', keywords: ['浴室', '洗澡', '洗手间', '淋浴', '洗漱'], enabled: true, source: 'legacy' },
  { id: 'entrance', name: '玄关', keywords: ['门口', '玄关', '出门', '回家', '鞋柜', '钥匙'], enabled: true, source: 'legacy' },
];

const roomBookKey = (charId: string) => `sully:monitor-rooms:${charId}`;
const normalizeRoom = (value: any, source: MonitorRoom['source'] = 'saved'): MonitorRoom | null => {
  if (!value || typeof value !== 'object') return null;
  const name = String(value.name || value.label || value.roomName || '').trim();
  const id = String(value.id || value.key || value.roomId || name).trim();
  if (!id || !name) return null;
  const keywords = Array.from(new Set([name, ...(Array.isArray(value.keywords) ? value.keywords : Array.isArray(value.aliases) ? value.aliases : [])].map(item => String(item).trim()).filter(Boolean)));
  return { id, name, keywords, cameraPrompt: String(value.cameraPrompt || value.prompt || '').trim() || undefined, enabled: value.enabled !== false, source: value.source || source, createdAt: Number(value.createdAt) || undefined, updatedAt: Number(value.updatedAt) || undefined };
};

export const readMonitorRoomBook = (charId: string): MonitorRoom[] => {
  if (!charId || typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(roomBookKey(charId)) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.map(item => normalizeRoom(item)).filter(Boolean) as MonitorRoom[];
  } catch { return []; }
};

export const writeMonitorRoomBook = (charId: string, rooms: MonitorRoom[]) => {
  if (!charId || typeof localStorage === 'undefined') return;
  const normalized = rooms.map(item => normalizeRoom(item, item.source || 'saved')).filter(Boolean) as MonitorRoom[];
  try { localStorage.setItem(roomBookKey(charId), JSON.stringify(normalized)); } catch { /* local storage is optional */ }
};

export const saveMonitorRoom = (charId: string, room: Partial<MonitorRoom> & Pick<MonitorRoom, 'name'>): MonitorRoom => {
  const now = Date.now();
  const normalized = normalizeRoom({ ...room, id: room.id || `monitor-room-${now}`, createdAt: room.createdAt || now, updatedAt: now, source: 'model' }, 'model');
  if (!normalized) throw new Error('房间名称不能为空');
  const current = readMonitorRoomBook(charId).filter(item => item.id !== normalized.id);
  const saved = { ...normalized, source: 'saved' as const };
  writeMonitorRoomBook(charId, [saved, ...current]);
  return saved;
};

export const removeMonitorRoom = (charId: string, roomId: string) => writeMonitorRoomBook(charId, readMonitorRoomBook(charId).filter(item => item.id !== roomId));

/** Build the candidate set from the role's home layout and explicitly saved monitor rooms. */
export const getMonitorRoomsForCharacter = (character: any): MonitorRoom[] => {
  const localSaved = readMonitorRoomBook(String(character?.id || ''));
  const profileSaved = Array.isArray(character?.monitorConfig?.rooms)
    ? character.monitorConfig.rooms.map((item: any) => normalizeRoom(item, 'saved')).filter(Boolean) as MonitorRoom[]
    : [];
  const saved = [...profileSaved, ...localSaved];
  const hidden = new Set(profileSaved.filter(item => !item.enabled).map(item => item.id));
  const home = Array.isArray(character?.home3D?.rooms) ? character.home3D.rooms.map((room: any) => normalizeRoom({ id: room.id, name: room.name, keywords: [room.name], cameraPrompt: `${room.name}室内固定监控镜头` }, 'home')).filter(Boolean) as MonitorRoom[] : [];
  const merged: MonitorRoom[] = [];
  for (const item of [...saved, ...home]) {
    if (!item.enabled || hidden.has(item.id) || merged.some(existing => existing.id === item.id || existing.name === item.name)) continue;
    merged.push(item);
  }
  return merged.length ? merged : LEGACY_MONITOR_ROOMS.map(item => ({ ...item, keywords: [...item.keywords] }));
};

const scheduleMinutes = (value: unknown): number | null => {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60 ? hours * 60 + minutes : null;
};

/** Use one capture instant for the character's clock, schedule, meals and plans. */
export const getMonitorScheduleContext = (schedule: Partial<DailySchedule> | null | undefined,
  at: Date = new Date(), character?: CharacterProfile) => {
  const local = getScheduleWallClock(character, at);
  const date = getLocalDateKey(local);
  const valid = (!character || isScheduleFeatureOn(character))
    && (!schedule?.charId || !character || schedule.charId === character.id)
    && (!schedule?.date || schedule.date === date)
    && (schedule?.generatedAt == null || (schedule.generatedAt <= at.getTime()
      && getLocalDateKey(getScheduleWallClock(character, new Date(schedule.generatedAt))) === date));
  const slots = (valid && Array.isArray(schedule?.slots) ? schedule.slots : [])
    .map(slot => ({ slot, minutes: scheduleMinutes(slot?.startTime) }))
    .filter(item => item.minutes !== null)
    .sort((a, b) => (a.minutes as number) - (b.minutes as number));
  const nowMinutes = local.getHours() * 60 + local.getMinutes();
  const first = slots[0];
  const current = slots.filter(item => (item.minutes as number) <= nowMinutes).at(-1);
  const beforeFirst = Boolean(first && nowMinutes < (first.minutes as number));
  const explicitAwakeAtNight = current && !/睡|梦乡|就寝|休息|熟眠|补眠|bedtime|sleep/i.test(current.slot.activity);
  return {
    date, time: local.toTimeString().slice(0, 5),
    currentSlot: current?.slot,
    firstSlot: first?.slot,
    isBeforeFirstSlot: beforeFirst,
    isNightRest: nowMinutes < 6 * 60 && !explicitAwakeAtNight,
    nowMinutes,
  };
};

/** Limit room hints and the actual request to the same visible private dialogue. */
export const monitorConversation = (character: CharacterProfile, messages: Message[], now: number, hwm?: number) =>
  selectCharacterContextMessages(messages.filter(m => m.charId === character.id), character, hwm)
    .filter(m => isChatPreviewMessage(m) && (m.type === 'text' || m.type === 'voice')
      && !m.metadata?.hidden && !m.metadata?.shijiOrder && m.metadata?.source !== 'story_theater'
      && m.timestamp <= now && !/blobref:|data:|blob:|\[\[|<think\b/i.test(m.content)).slice(-12);

export const inferMonitorRoom = (schedule: Partial<DailySchedule> | null | undefined, messages: Message[], rooms: MonitorRoom[],
  { character, now = Date.now() }: { character?: CharacterProfile; now?: number } = {}): { room: MonitorRoom; reason: string } => {
  const context = getMonitorScheduleContext(schedule, new Date(now), character);
  const dialogue = character ? monitorConversation(character, messages, now) : messages.slice(-12);
  return matchMonitorRoom(context, dialogue, rooms, now);
};

export const matchMonitorRoom = (context: ReturnType<typeof getMonitorScheduleContext>, dialogue: Message[],
  rooms: MonitorRoom[], now: number) => {
  const slot = context.currentSlot;
  const slotRoomId = slot?.homePosition?.kind === 'home' ? slot.homePosition.roomId : undefined;
  const exact = rooms.find(item => item.id === slotRoomId) || rooms.find(item => item.name === slot?.location);
  if (exact) return { room: exact, reason: '当前日程所在房间' };
  if (context.isNightRest) {
    // 「客厅」也可能含有「休息」这个别名，不能因此遮住卧室。
    const restRoom = rooms.find(item => /卧室|主卧|寝室|寝房|bedroom/i.test(item.name))
      || rooms.find(item => item.keywords.some(keyword => /卧室|睡|床|bedroom|sleep/i.test(keyword)));
    return {
      room: restRoom || rooms[0] || LEGACY_MONITOR_ROOMS[2],
      reason: context.isBeforeFirstSlot ? '当前时间早于今日第一项日程，按夜间休息处理' : '当前处于凌晨时段，默认按夜间休息处理',
    };
  }
  const text = dialogue.filter(m => m.role === 'assistant' && now - m.timestamp < 3_600_000)
    .map(m => m.content).join(' ');
  const activity = [slot?.activity, slot?.description, slot?.location].filter(Boolean).join(' ');
  let best = rooms[0];
  let score = 0;
  for (const item of rooms) {
    const scheduled = item.keywords.some(keyword => activity.includes(keyword));
    const next = (scheduled ? 2 : 0) + (item.keywords.some(keyword => text.includes(keyword)) ? 1 : 0);
    if (next > score) { best = item; score = next; }
  }
  return { room: best || LEGACY_MONITOR_ROOMS[0], reason: score ? '近期房间线索' : '角色房间册中的默认房间' };
};

export const monitorRoomLabel = (room: MonitorRoom | string | undefined) => typeof room === 'object' ? room.name : String(room || '家中');
