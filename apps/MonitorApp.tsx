import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useOS } from '../context/OSContext';
import { AppID, type CharacterProfile, type Message, type ScheduleSlot } from '../types';
import { DB } from '../utils/db';
import { getDailyScheduleForChar } from '../utils/dailySchedule';
import { loadNaiState, generateNaiImages, type NaiGeneratedImage } from '../utils/naiService';
import { buildNaiRequest } from '../utils/nai';
import TokenImg from '../components/os/TokenImg';

const ROOM_LABELS: Record<string, string> = {
  living_room: '客厅', bedroom: '卧室', user_room: '用户房间', self_room: '角色房间',
  study: '书房', kitchen: '厨房', bathroom: '浴室', entrance: '玄关', balcony: '阳台',
};
const ROOM_KEYS = ['living_room', 'study', 'bedroom', 'kitchen', 'bathroom', 'entrance'];
const ROOM_KEYWORDS: Record<string, string[]> = {
  living_room: ['客厅', '沙发', '电视', '茶几', '休息', '看电视'],
  study: ['书房', '书桌', '电脑', '写字', '看书', '工作', '学习', '文件'],
  bedroom: ['卧室', '床上', '睡觉', '起床', '被子', '睡衣'],
  kitchen: ['厨房', '做饭', '冰箱', '洗碗', '烤箱', '餐桌'],
  bathroom: ['浴室', '洗澡', '洗手间', '淋浴', '洗漱'],
  entrance: ['门口', '玄关', '出门', '回家', '鞋柜', '钥匙'],
};
const roomLabel = (room: string) => ROOM_LABELS[room] || room || '家中';
const monitorReplayKey = (charId: string) => `sully:monitor-replay:${charId}`;
type MonitorSnapshot = Message & { metadata: { monitor: Record<string, any> } };
const readMonitorReplay = (charId: string): MonitorSnapshot[] => {
  try {
    const value = JSON.parse(localStorage.getItem(monitorReplayKey(charId)) || '[]');
    return Array.isArray(value) ? value.filter(item => item && item.metadata?.monitor) as MonitorSnapshot[] : [];
  } catch { return []; }
};
const writeMonitorReplay = (charId: string, snapshots: MonitorSnapshot[]) => {
  try { localStorage.setItem(monitorReplayKey(charId), JSON.stringify(snapshots.slice(0, 60))); } catch { /* storage full is non-fatal */ }
};
const currentSlot = (schedule: { slots?: ScheduleSlot[] } | null): ScheduleSlot | undefined => {
  const now = new Date(); const minutes = now.getHours() * 60 + now.getMinutes();
  return [...(schedule?.slots || [])].reverse().find(slot => {
    const [h, m] = String(slot.startTime || '').split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) && h * 60 + m <= minutes;
  });
};
const inferRoom = (schedule: { slots?: ScheduleSlot[] } | null, messages: Message[]): { room: string; reason: string } => {
  const slot = currentSlot(schedule);
  if (slot?.homePosition?.kind === 'home' && slot.homePosition.roomId) return { room: slot.homePosition.roomId, reason: `当前日程：${slot.activity || '在家活动'}` };
  const text = [slot?.activity, slot?.description, slot?.location, ...messages.slice(-12).map(m => m.content)].filter(Boolean).join(' ');
  let best = 'living_room'; let score = 0;
  for (const [room, words] of Object.entries(ROOM_KEYWORDS)) {
    const next = words.reduce((n, word) => n + (text.includes(word) ? 1 : 0), 0);
    if (next > score) { best = room; score = next; }
  }
  return { room: best, reason: score ? `根据最近聊天关键词推断 · 命中 ${score} 项` : '没有明确线索，使用默认公共区域' };
};

const MonitorApp: React.FC = () => {
  const { closeApp, characters, activeCharacterId, setActiveCharacterId, addToast, openApp } = useOS();
  const [charId, setCharId] = useState(activeCharacterId || characters[0]?.id || '');
  const [tab, setTab] = useState<'monitor' | 'replay' | 'settings'>('monitor');
  const [schedule, setSchedule] = useState<any>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [snapshots, setSnapshots] = useState<Message[]>([]);
  const [room, setRoom] = useState('living_room');
  const [reason, setReason] = useState('等待推断');
  const [busy, setBusy] = useState(false);
  const [autoInfer, setAutoInfer] = useState(true);
  const character = characters.find(item => item.id === charId);

  const load = useCallback(async () => {
    if (!charId) return;
    const [scheduleValue, recent] = await Promise.all([getDailyScheduleForChar(characters.find(c => c.id === charId) as CharacterProfile), DB.getRecentMessagesByCharId(charId, 120, true)]);
    setSchedule(scheduleValue); setMessages(recent);
    const inferred = inferRoom(scheduleValue, recent);
    if (autoInfer) { setRoom(inferred.room); setReason(inferred.reason); }
    const shared = recent.filter(m => m.type === 'monitor_card');
    const replay = readMonitorReplay(charId);
    const seen = new Set<string>();
    const merged = [...shared, ...replay].filter(item => {
      const monitor = item.metadata?.monitor || {};
      const key = String(monitor.capturedAt || item.timestamp || item.id);
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).sort((a, b) => b.timestamp - a.timestamp);
    setSnapshots(merged);
  }, [charId, characters, autoInfer]);
  useEffect(() => { if (activeCharacterId) setCharId(activeCharacterId); }, [activeCharacterId]);
  useEffect(() => { void load(); }, [load]);

  const takeSnapshot = async () => {
    if (!character || busy) return;
    setBusy(true);
    try {
      const latest = inferRoom(schedule, messages);
      const selectedRoom = autoInfer ? latest.room : room;
      const selectedReason = autoInfer ? latest.reason : '手动选择房间';
      const state = await loadNaiState();
      const profile = state.characters[character.id];
      if (!profile?.positive.trim()) throw new Error('请先在 AI 生图中为当前角色填写固定外貌');
      const scene = `home security camera snapshot, ${roomLabel(selectedRoom)}, fixed ceiling camera, candid observation, ${profile.positive}, character alone, natural daily action, soft warm light, no camera interface, no text, no watermark`;
      const generationState = { ...state, characters: { ...state.characters, [character.id]: { ...profile, includeUser: false } }, parameters: { ...state.parameters, n_samples: 1 } };
      const request = buildNaiRequest(generationState, character.id, scene, 'user, extra people, split screen, surveillance UI, timestamp, subtitles');
      const generated: NaiGeneratedImage[] = await generateNaiImages(generationState, request, undefined, { useSavedReferences: true, charId: character.id, omitPeople: true });
      const image = generated[0];
      if (!image) throw new Error('生图没有返回图片');
      const timestamp = Date.now();
      const replayMessage: MonitorSnapshot = { id: -timestamp, charId: character.id, role: 'assistant', type: 'monitor_card', content: `[监控抓拍] ${roomLabel(selectedRoom)}`, timestamp, metadata: { monitor: { room: selectedRoom, roomLabel: roomLabel(selectedRoom), reason: selectedReason, capturedAt: timestamp, description: `在${roomLabel(selectedRoom)}的固定镜头下，${character.name}正在进行日常活动。`, image: image.token, status: 'replay', shared: false } } };
      const nextReplay = [replayMessage, ...readMonitorReplay(character.id)];
      writeMonitorReplay(character.id, nextReplay);
      setSnapshots(prev => [replayMessage, ...prev.filter(item => item.metadata?.monitor?.capturedAt !== timestamp)]);
      addToast(`已保存${roomLabel(selectedRoom)}抓拍，发送到聊天后才会分享`, 'success');
      await load();
    } catch (error) { addToast(error instanceof Error ? error.message : '监控抓拍失败', 'error'); }
    finally { setBusy(false); }
  };
  const shareSnapshot = async (message: Message) => {
    if (!character) return;
    setActiveCharacterId(character.id);
    const monitor = (message.metadata?.monitor || {}) as Record<string, any>;
    if (!monitor.shared && message.id < 0) {
      await DB.saveMessage({ charId: character.id, role: 'assistant', type: 'monitor_card', content: message.content, timestamp: message.timestamp, metadata: { ...message.metadata, monitor: { ...monitor, status: 'live', shared: true } } });
      const updated = readMonitorReplay(character.id).map(item => item.id === message.id ? { ...item, metadata: { ...item.metadata, monitor: { ...monitor, status: 'live', shared: true } } } : item);
      writeMonitorReplay(character.id, updated);
      setSnapshots(prev => prev.map(item => item.id === message.id ? { ...item, metadata: { ...item.metadata, monitor: { ...monitor, status: 'live', shared: true } } } as MonitorSnapshot : item));
      addToast('监控互动卡片已发送到聊天', 'success');
    } else addToast('这张监控卡片已经在私聊里了', 'info');
    openApp(AppID.Chat);
  };
  const rooms = useMemo(() => ROOM_KEYS.map(key => ({ key, label: roomLabel(key), active: key === room })), [room]);

  return <div className="h-full overflow-y-auto bg-[#f8f2f0] text-[#56464a]">
    <header className="sticky top-0 z-20 border-b border-[#e4d5d3] bg-[#fffaf8]/95 px-5 pb-3 pt-[calc(var(--safe-top)+1rem)] backdrop-blur">
      <div className="flex items-center justify-between"><button onClick={closeApp} className="rounded-full px-2 py-1 text-2xl text-[#876b69]">‹</button><div><div className="text-[10px] tracking-[.35em] text-[#b59599]">HOME MONITOR</div><h1 className="text-xl font-bold">监控</h1></div><span className="rounded-full bg-[#f1dfe0] px-3 py-1 text-[11px] text-[#956d73]">LIVE</span></div>
      <select value={charId} onChange={e => { setCharId(e.target.value); setActiveCharacterId(e.target.value); }} className="mt-3 w-full rounded-2xl border border-[#ead8d4] bg-white/80 px-3 py-2.5 text-sm">{characters.map(item => <option key={item.id} value={item.id}>{item.name} 的家用监控</option>)}</select>
      <nav className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-[#f2e6e3] p-1 text-sm"><button onClick={() => setTab('monitor')} className={`rounded-xl py-2 ${tab === 'monitor' ? 'bg-white font-bold shadow-sm' : 'opacity-60'}`}>监控</button><button onClick={() => setTab('replay')} className={`rounded-xl py-2 ${tab === 'replay' ? 'bg-white font-bold shadow-sm' : 'opacity-60'}`}>回放</button><button onClick={() => setTab('settings')} className={`rounded-xl py-2 ${tab === 'settings' ? 'bg-white font-bold shadow-sm' : 'opacity-60'}`}>设置</button></nav>
    </header>
    <main className="space-y-4 p-4 pb-24">
      {tab === 'settings' ? <section className="rounded-3xl bg-white/80 p-5 shadow-sm"><h2 className="font-bold">监控设置</h2><label className="mt-5 flex items-center justify-between rounded-2xl bg-[#fbf3f0] p-4 text-sm"><span><b>根据日程和关键词自动判断房间</b><small className="mt-1 block text-xs text-[#a78c8e]">关闭后每次使用下方手动选择的房间</small></span><input type="checkbox" checked={autoInfer} onChange={e => setAutoInfer(e.target.checked)} /></label><div className="mt-4 grid grid-cols-2 gap-2">{rooms.map(item => <button key={item.key} onClick={() => setRoom(item.key)} className={`rounded-2xl border p-3 text-sm ${item.active ? 'border-[#c48f96] bg-[#f4dfe0] font-bold' : 'border-[#eadbd8] bg-white'}`}>{item.label}</button>)}</div></section> : tab === 'replay' ? <section className="space-y-3">{snapshots.length ? snapshots.map(message => <SnapshotCard key={message.id} message={message} onShare={() => void shareSnapshot(message)} />) : <EmptyState text="还没有监控回放，点击监控页的“刷新抓拍”开始。" />}</section> : <>
        <section className="rounded-3xl bg-white/85 p-5 shadow-sm"><div className="flex items-start justify-between gap-3"><div><div className="text-[10px] tracking-[.25em] text-[#b59599]">REFRESH SNAPSHOT</div><h2 className="mt-1 text-lg font-bold">刷新监控抓拍</h2><p className="mt-2 text-sm leading-6 text-[#8d7779]">按今天的日程和最近聊天，推断 {character?.name || '角色'} 正在哪个房间。</p></div><button disabled={busy || !character} onClick={() => void takeSnapshot()} className="shrink-0 rounded-2xl bg-[#b77f88] px-4 py-3 text-sm font-bold text-white shadow-sm disabled:opacity-50">{busy ? '生成中…' : '刷新抓拍'}</button></div><div className="mt-4 rounded-2xl bg-[#fbf0ed] p-3 text-xs text-[#956f75]"><b>当前推断 · {roomLabel(room)}</b><span className="mt-1 block opacity-80">{reason}</span></div></section>
        <section className="grid grid-cols-2 gap-3">{rooms.map(item => <button key={item.key} onClick={() => { setRoom(item.key); setAutoInfer(false); }} className={`rounded-3xl border p-4 text-left shadow-sm ${item.active ? 'border-[#d29ba0] bg-[#fff4f1]' : 'border-[#eadbd8] bg-white/80'}`}><div className="flex items-center justify-between"><span className="text-lg">{item.key === 'living_room' ? '🛋️' : item.key === 'study' ? '📚' : item.key === 'bedroom' ? '🛏️' : item.key === 'kitchen' ? '🍵' : item.key === 'bathroom' ? '🫧' : '🚪'}</span><span className="text-[10px] text-[#a88a8d]">{item.active ? '当前房间' : '待机'}</span></div><h3 className="mt-4 font-bold">{item.label}</h3><p className="mt-1 text-xs text-[#a88a8d]">固定镜头 · 点击选择</p></button>)}</section>
        {snapshots[0] && <section><div className="mb-2 flex items-center justify-between"><h2 className="font-bold">最近抓拍</h2><button onClick={() => setTab('replay')} className="text-xs text-[#a16f77]">查看回放 →</button></div><SnapshotCard message={snapshots[0]} onShare={() => void shareSnapshot(snapshots[0])} /></section>}
      </>}
    </main>
  </div>;
};

const EmptyState: React.FC<{ text: string }> = ({ text }) => <section className="rounded-3xl bg-white/70 p-10 text-center text-sm text-[#a58d8e]">{text}</section>;
const SnapshotCard: React.FC<{ message: Message; onShare: () => void }> = ({ message, onShare }) => {
  const monitor = (message.metadata?.monitor || {}) as Record<string, any>;
  return <article className="overflow-hidden rounded-3xl border border-[#ead8d5] bg-white/90 shadow-sm"><div className="relative aspect-[16/10] bg-[#efe5e3]">{monitor.image ? <TokenImg value={monitor.image} className="h-full w-full object-cover" alt="监控抓拍" /> : <div className="flex h-full items-center justify-center text-sm text-[#a58d8e]">图片已不可用</div>}<span className="absolute left-3 top-3 rounded-full bg-white/85 px-2 py-1 text-[10px] text-[#8b6b70]">● LIVE · {monitor.roomLabel || '家中'}</span></div><div className="p-4"><div className="flex items-center justify-between"><h3 className="font-bold">{monitor.roomLabel || '家中'} · 抓拍</h3><span className="text-[10px] text-[#aa9292]">{monitor.capturedAt ? new Date(monitor.capturedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span></div><p className="mt-2 text-sm leading-6 text-[#806e70]">{monitor.description || message.content}</p><div className="mt-3 flex items-center justify-between text-xs text-[#a48a8c]"><span>{monitor.reason || '来自监控'}</span><button onClick={onShare} className="rounded-full bg-[#f2dfe0] px-3 py-1.5 font-semibold text-[#986b73]">{monitor.shared ? '打开私聊' : '发送到聊天'}</button></div></div></article>;
};

export default MonitorApp;
