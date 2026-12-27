import type { APIConfig, CharacterProfile, Message, MonitorRoom, ScheduleSlot } from '../types';
import { extractContent, extractJson, safeFetchJson } from './safeApi';

export interface MonitorTextResult {
  room: string;
  roomReason: string;
  monitorDescription: string;
  imagePrompt: string;
  roomAliases: string[];
  keepRoom?: boolean;
}

const compact = (value: unknown, max = 1800): string => String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);

const fallback = (character: CharacterProfile, room: MonitorRoom | undefined, reason: string): MonitorTextResult => {
  const name = room?.name || '家中';
  return {
    room: name,
    roomReason: reason || '根据角色当前日程与近期聊天判断',
    monitorDescription: `在${name}的固定镜头下，${character.name}正在进行日常活动。`,
    imagePrompt: `固定监控视角，${name}，${room?.cameraPrompt || '自然的室内日常环境'}，角色正在进行日常活动，生活化抓拍，柔和光线，无文字无水印。`,
    roomAliases: room?.keywords || [],
  };
};

/** 一次文本模型调用，同时生成房间判断、监控描述和生图提示词。 */
export async function generateMonitorText(options: {
  api: APIConfig;
  character: CharacterProfile;
  rooms: MonitorRoom[];
  schedule?: { slots?: ScheduleSlot[] } | null;
  messages: Message[];
  currentRoom?: string;
}): Promise<MonitorTextResult> {
  const { api, character, rooms, schedule, messages, currentRoom } = options;
  const baseUrl = String(api.baseUrl || '').replace(/\/+$/, '');
  if (!baseUrl || !api.model) return fallback(character, rooms.find(item => item.id === currentRoom), '未配置文字 API，使用本地描述');
  const recentText = messages.slice(-12).map(message => `${message.role === 'user' ? '用户' : character.name}：${compact(message.content, 360)}`).join('\n');
  const scheduleText = (schedule?.slots || []).slice(-8).map(slot => `${slot.startTime || ''} ${slot.activity || ''} ${slot.location || ''} ${slot.homePosition?.roomId || ''}`).join('\n');
  const roomText = rooms.filter(item => item.enabled !== false).map(item => `${item.id}|${item.name}|${(item.keywords || []).join('、')}|${item.cameraPrompt || ''}`).join('\n');
  const system = '你是家用监控卡片编排器。根据角色设定、日程、近期聊天和房间册，选择角色最可能所在的房间，并生成一段自然、具体、像监控回放旁白的中文描述，以及可直接交给图像模型的英文或中文画面提示词。只返回 JSON，不要 Markdown，不要解释。字段必须包含 room、roomReason、monitorDescription、imagePrompt、roomAliases、keepRoom。keepRoom 仅用于新房间候选，已有房间固定返回 true。';
  const user = `角色：${character.name}\n角色设定：${compact(`${character.description || ''}\n${character.systemPrompt || ''}\n${character.worldview || ''}`, 2600)}\n已有房间册（id|名称|别名|镜头提示）：\n${roomText || '暂无'}\n当前候选房间：${currentRoom || '自动判断'}\n今日/近期日程：\n${scheduleText || '暂无'}\n最近聊天：\n${recentText || '暂无'}\n若判断出房间册中没有的新房间，请给出自然名称和别名，并把 keepRoom 设为 false，等待用户确认是否保留。`;
  const data = await safeFetchJson(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(api.apiKey ? { Authorization: `Bearer ${api.apiKey}` } : {}) },
    body: JSON.stringify({ model: api.model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: api.temperature ?? 0.7, stream: false }),
  }, 0, 45000, { appName: '监控', purpose: '监控文字描述与生图提示词' });
  const parsed = extractJson(extractContent(data), { silent: true });
  if (!parsed || typeof parsed !== 'object') throw new Error('监控文字 API 返回格式无法识别');
  const roomName = compact(parsed.room, 80) || rooms.find(item => item.id === currentRoom)?.name || '家中';
  const known = rooms.find(item => item.id === currentRoom || item.name === roomName || (item.keywords || []).includes(roomName));
  return {
    room: known?.id || roomName,
    roomReason: compact(parsed.roomReason, 240) || '根据角色设定与近期上下文判断',
    monitorDescription: compact(parsed.monitorDescription, 1200) || fallback(character, known, '').monitorDescription,
    imagePrompt: compact(parsed.imagePrompt, 1800) || fallback(character, known, '').imagePrompt,
    roomAliases: Array.isArray(parsed.roomAliases) ? parsed.roomAliases.map((item: unknown) => compact(item, 40)).filter(Boolean).slice(0, 8) : [],
    keepRoom: typeof parsed.keepRoom === 'boolean' ? parsed.keepRoom : Boolean(known),
  };
}
