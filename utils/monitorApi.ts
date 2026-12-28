import type { APIConfig, CharacterProfile, Message, MonitorRoom, ScheduleSlot, UserProfile } from '../types';
import { extractContent, extractJson, safeFetchJson } from './safeApi';
import { getMonitorScheduleContext } from './monitorRooms';

export interface MonitorTextResult {
  room: string;
  roomReason: string;
  monitorDescription: string;
  imagePrompt: string;
  roomAliases: string[];
  keepRoom?: boolean;
  awarenessDetected?: boolean;
  awarenessReply?: string;
}

const compact = (value: unknown, max = 1800): string => {
  const slash = String.fromCharCode(92);
  let text = String(value || '');
  text = text.replace(new RegExp(`${slash}${slash}+n`, 'g'), ' ').replace(new RegExp(`${slash}${slash}+r`, 'g'), ' ');
  return text.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
};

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
  userProfile?: UserProfile;
  awarenessMode?: 'auto' | 'never' | 'always';
}): Promise<MonitorTextResult> {
  const { api, character, rooms, schedule, messages, currentRoom, userProfile, awarenessMode = 'auto' } = options;
  const baseUrl = String(api.baseUrl || '').replace(/\/+$/, '');
  if (!baseUrl || !api.model) return fallback(character, rooms.find(item => item.id === currentRoom), '未配置文字 API，使用本地描述');
  const recentText = messages.slice(-12).map(message => `${message.role === 'user' ? '互动对象' : character.name}：${compact(message.content, 360)}`).join('\n');
  const scheduleContext = getMonitorScheduleContext(schedule);
  const currentSlot = scheduleContext.currentSlot;
  const scheduleText = scheduleContext.isNightRest
    ? '当前处于凌晨时段，按夜间休息处理。不得提前采用未来日程。'
    : currentSlot
    ? `当前适用日程：${currentSlot.startTime || ''} ${currentSlot.activity || ''} ${currentSlot.description || ''} ${currentSlot.location || ''} ${currentSlot.homePosition?.roomId || ''}`
    : scheduleContext.isBeforeFirstSlot
      ? '当前早于今日第一项日程。按夜间/休息状态处理，不得提前采用未来日程。'
      : '当前没有可用日程。';
  const roomText = rooms.filter(item => item.enabled !== false).map(item => `${item.id}|${item.name}|${(item.keywords || []).join('、')}|${item.cameraPrompt || ''}`).join('\n');
  const memoryText = [
    ...(character.memories || []).slice(-12).map(memory => compact(memory.summary, 280)),
    compact(character.memoryPalaceInjection, 1200),
  ].filter(Boolean).join('\n');
  const userText = userProfile ? `${userProfile.name || ''}${userProfile.bio ? `：${userProfile.bio}` : ''}` : '未提供';
  const awarenessInstruction = awarenessMode === 'always'
    ? '本次监控必定被角色察觉。'
    : awarenessMode === 'never'
      ? '本次监控不会被角色察觉。'
      : '请结合角色的人设、能力和当前状态判断是否察觉到有人在看监控。普通角色通常不察觉，具备超感知、警觉、英雄或特殊侦测能力的角色才可察觉。';
  const system = `你是家用监控卡片编排器。根据角色设定、角色记忆、用户人设、当前适用日程和近期聊天，选择角色最可能所在的房间，并生成一段自然、具体、第三视角的监控回放描述，以及可直接交给图像模型的画面提示词。监控描述必须只写摄像头画面里角色本人和环境可见的内容，使用角色姓名或“他/她/对方”，绝不能出现“用户”“user”“我”“你”“观察者”“推断”“系统”“根据日程”“当前判断”等元话语，也不要描述摄像头外的用户。角色记忆和用户人设只用于保持角色、关系和行为连续性，不要把它们原样写进描述。若当前早于今日第一项日程，按夜间休息处理，严禁提前采用未来日程。${awarenessInstruction} 只有 awarenessDetected 为 true 时才填写 awarenessReply，内容是一句符合角色人设的自然私聊开场，不解释系统或监控机制。只返回 JSON，不要 Markdown，不要解释。字段必须包含 room、roomReason、monitorDescription、imagePrompt、roomAliases、keepRoom、awarenessDetected、awarenessReply。roomReason 仅供内部选房，不会展示给用户。keepRoom 仅用于新房间候选，已有房间固定返回 true。`;
  const user = `角色：${character.name}\n角色设定：${compact(`${character.description || ''}\n${character.systemPrompt || ''}\n${character.worldview || ''}`, 2600)}\n角色记忆：\n${memoryText || '暂无'}\n互动对象设定（只用于理解关系，不得写入画面）：${compact(userText, 500)}\n已有房间册（id|名称|别名|镜头提示）：\n${roomText || '暂无'}\n当前候选房间：${currentRoom || '自动判断'}\n当前时间：${new Date().toLocaleString('zh-CN')}\n当前适用日程：\n${scheduleText}\n最近聊天：\n${recentText || '暂无'}\n若判断出房间册中没有的新房间，请给出自然名称和别名，并把 keepRoom 设为 false，等待用户确认是否保留。`;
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
    monitorDescription: compact(parsed.monitorDescription, 1200).replace(/\buser\b/gi, character.name).replace(/用户/g, character.name).replace(/^(推断|根据[^。]*[。:]?)/, '').trim() || fallback(character, known, '').monitorDescription,
    imagePrompt: compact(parsed.imagePrompt, 1800) || fallback(character, known, '').imagePrompt,
    roomAliases: Array.isArray(parsed.roomAliases) ? parsed.roomAliases.map((item: unknown) => compact(item, 40)).filter(Boolean).slice(0, 8) : [],
    keepRoom: typeof parsed.keepRoom === 'boolean' ? parsed.keepRoom : Boolean(known),
    awarenessDetected: awarenessMode === 'always' ? true : awarenessMode === 'never' ? false : Boolean(parsed.awarenessDetected),
    awarenessReply: compact(parsed.awarenessReply, 500),
  };
}
