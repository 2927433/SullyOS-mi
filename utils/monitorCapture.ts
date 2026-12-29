import type { APIConfig, CharacterProfile, Message, UserProfile } from '../types';
import { DB } from './db';
import { getDailyScheduleForChar } from './dailySchedule';
import { buildNaiRequest } from './nai';
import { generateNaiImages, loadNaiState } from './naiService';
import { generateMonitorText, type MonitorTextResult } from './monitorApi';
import { inferMonitorRoom, type MonitorRoom } from './monitorRooms';
import { cleanMonitorText } from './monitorText';
import { isShared, replayKey, type MonitorSnapshot } from './monitorReplay';
import { getScheduleWallClock } from './scheduleTime';
import { getLocalDateKey } from './localDate';

interface CaptureOptions {
  character: CharacterProfile;
  userProfile: UserProfile;
  rooms: MonitorRoom[];
  fixedRoom?: string;
  api: APIConfig;
  onFallback: (error: unknown) => void;
  onNewRoom: (room: MonitorRoom) => MonitorRoom;
}

// Read the clock, dialogue and schedule at shutter time, even when the tab was open overnight.
export async function captureMonitor({ character, userProfile, rooms, fixedRoom, api, onFallback, onNewRoom }: CaptureOptions) {
  const now = Date.now();
  const local = getScheduleWallClock(character, new Date(now));
  const charId = character.id;
  const [state, schedule, messages] = await Promise.all([
    loadNaiState(), getDailyScheduleForChar(character, new Date(now)).catch(() => null),
    DB.getRecentMessagesByCharId(charId, 120, true).catch(() => []),
  ]);
  const profile = state.characters[charId];
  if (!profile?.positive.trim()) throw new Error('请先在 AI 生图中为当前角色填写固定外貌');
  const selected = rooms.find(r => r.id === fixedRoom) || inferMonitorRoom(schedule, messages, rooms, { character, now }).room;
  let text: MonitorTextResult;
  try {
    text = await generateMonitorText({
      api, character, rooms, schedule, messages, currentRoom: selected.id, userProfile, now, autoInfer: !fixedRoom,
    });
  } catch (error) {
    onFallback(error);
    text = {
      room: selected.id, roomReason: '', roomAliases: [],
      monitorDescription: selected.name + '里，' + character.name + '的身影落在画面中央。',
      imagePrompt: '固定高处俯拍，' + selected.name + '，' + (selected.cameraPrompt || '自然的室内日常环境') + '，生活化抓拍，柔和光线',
    };
  }
  const known = rooms.find(r => r.id === text.room) || rooms.find(r => r.name === text.room || r.keywords.includes(text.room));
  const room = fixedRoom || !text.room ? selected : known || onNewRoom({
    id: 'temporary-' + now, name: text.room, keywords: [text.room, ...text.roomAliases],
    cameraPrompt: text.room + '室内固定高处镜头', enabled: true, source: 'model',
  });
  const generationState = {
    ...state, characters: { ...state.characters, [charId]: { ...profile, includeUser: false } },
    parameters: { ...state.parameters, n_samples: 1 },
  };
  const scene = [text.imagePrompt, profile.positive, 'character alone, no camera interface, no text, no watermark'].join(', ');
  const request = buildNaiRequest(generationState, charId, scene, 'user, extra people, split screen, surveillance UI, timestamp, subtitles');
  const [image] = await generateNaiImages(generationState, request, undefined, { useSavedReferences: true, charId, omitPeople: true });
  if (!image) throw new Error('生图没有返回图片');
  const snapshot: MonitorSnapshot = {
    id: -now, charId, role: 'assistant', type: 'monitor_card', timestamp: now, content: '[监控抓拍] ' + room.name,
    metadata: { monitor: {
      room: room.id, roomLabel: room.name, capturedAt: now, captureDate: getLocalDateKey(local),
      captureTime: local.toTimeString().slice(0, 8), description: cleanMonitorText(text.monitorDescription),
      imagePrompt: cleanMonitorText(text.imagePrompt), image: image.token, textApiModel: api.model,
      status: 'pending', shared: false, awarenessDetected: text.awarenessDetected === true,
      awarenessReply: cleanMonitorText(text.awarenessReply),
    } },
  };
  return snapshot;
}

// The optional reaction was already written by the original capture request.
export async function sendMonitorReaction(character: CharacterProfile, saved: MonitorSnapshot) {
  const meta = saved.metadata.monitor;
  if (saved.charId !== character.id || meta.status !== 'replay' || character.monitorConfig?.awarenessAction !== 'proactive'
      || !meta.awarenessDetected || !meta.awarenessReply || character.monitorConfig.awarenessMode === 'never') return false;
  await DB.saveMessage({ charId: saved.charId, role: 'assistant', type: 'text', content: meta.awarenessReply,
    metadata: { monitorAwareness: true, monitorCapturedAt: meta.capturedAt } });
  return true;
}

export async function sendMonitorCard(charId: string, snapshot: MonitorSnapshot): Promise<Message> {
  if (snapshot.charId !== charId || isShared(snapshot) || snapshot.metadata.monitor.status === 'pending') {
    throw new Error('请先保留这张抓拍');
  }
  const { favorite, awarenessReply, imagePrompt, reason, textApiModel, ...picture } = snapshot.metadata.monitor;
  const message = {
    charId, role: 'user' as const, type: 'monitor_card' as const, content: snapshot.content, timestamp: Date.now(),
    metadata: { monitor: { ...picture, capturedAt: Number(replayKey(snapshot)), status: 'live', shared: true, senderRole: 'user', sharedBy: 'user' } },
  };
  const id = await DB.saveMessage(message);
  return { ...message, id };
}
