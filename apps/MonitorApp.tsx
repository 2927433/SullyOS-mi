import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useOS } from '../context/OSContext';
import { AppID, type CharacterProfile, type Message } from '../types';
import { DB } from '../utils/db';
import { getDailyScheduleForChar } from '../utils/dailySchedule';
import { loadNaiState, generateNaiImages, type NaiGeneratedImage } from '../utils/naiService';
import { buildNaiRequest } from '../utils/nai';
import TokenImg from '../components/os/TokenImg';
import { generateMonitorText, type MonitorTextResult } from '../utils/monitorApi';
import { getMonitorRoomsForCharacter, inferMonitorRoom, removeMonitorRoom, saveMonitorRoom, type MonitorRoom } from '../utils/monitorRooms';
import { cleanMonitorText } from '../utils/monitorText';

const monitorReplayKey = (charId: string) => `sully:monitor-replay:${charId}`;
type MonitorSnapshot = Message & { metadata: { monitor: Record<string, any> } };
const readMonitorReplay = (charId: string): MonitorSnapshot[] => {
  try {
    const value = JSON.parse(localStorage.getItem(monitorReplayKey(charId)) || '[]');
    if (!Array.isArray(value)) return [];
    let changed = false;
    const snapshots = value.filter(item => item?.metadata?.monitor).map(item => {
      const monitor = item.metadata.monitor as Record<string, any>;
      const nextMonitor = { ...monitor, roomLabel: cleanMonitorText(monitor.roomLabel), reason: cleanMonitorText(monitor.reason), description: cleanMonitorText(monitor.description), imagePrompt: cleanMonitorText(monitor.imagePrompt), awarenessReply: cleanMonitorText(monitor.awarenessReply) };
      if (JSON.stringify(nextMonitor) !== JSON.stringify(monitor)) changed = true;
      return { ...item, metadata: { ...item.metadata, monitor: nextMonitor } } as MonitorSnapshot;
    });
    if (changed) writeMonitorReplay(charId, snapshots);
    return snapshots;
  } catch { return []; }
};
const writeMonitorReplay = (charId: string, snapshots: MonitorSnapshot[]) => { try { localStorage.setItem(monitorReplayKey(charId), JSON.stringify(snapshots.slice(0, 60))); } catch { /* optional local cache */ } };
const MonitorApp: React.FC = () => {
  const { closeApp, characters, activeCharacterId, setActiveCharacterId, updateCharacter, apiConfig, apiPresets, addToast, openApp, userProfile } = useOS();
  const [charId, setCharId] = useState(activeCharacterId || characters[0]?.id || '');
  const [tab, setTab] = useState<'monitor' | 'replay' | 'settings'>('monitor');
  const [schedule, setSchedule] = useState<any>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [snapshots, setSnapshots] = useState<MonitorSnapshot[]>([]);
  const [room, setRoom] = useState('');
  const [reason, setReason] = useState('等待推断');
  const [roomBook, setRoomBook] = useState<MonitorRoom[]>([]);
  const [busy, setBusy] = useState(false);
  const [autoInfer, setAutoInfer] = useState(true);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [pendingSnapshot, setPendingSnapshot] = useState<MonitorSnapshot | null>(null);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomKeywords, setNewRoomKeywords] = useState('');
  const character = characters.find(item => item.id === charId);

  useEffect(() => {
    setAutoInfer(character?.monitorConfig?.autoInferRooms !== false);
  }, [charId, character?.id]);

  const load = useCallback(async () => {
    if (!charId || !character) return;
    const [scheduleValue, recentRaw] = await Promise.all([getDailyScheduleForChar(character as CharacterProfile), DB.getRecentMessagesByCharId(charId, 120, true)]);
    const recent = recentRaw.map(message => message.type === 'monitor_card' ? { ...message, content: cleanMonitorText(message.content), metadata: { ...message.metadata, monitor: { ...message.metadata?.monitor, description: cleanMonitorText(message.metadata?.monitor?.description), imagePrompt: cleanMonitorText(message.metadata?.monitor?.imagePrompt) } } } : message);
    const availableRooms = getMonitorRoomsForCharacter(character);
    setRoomBook(availableRooms);
    setSchedule(scheduleValue); setMessages(recent);
    const inferred = inferMonitorRoom(scheduleValue, recent, availableRooms);
    if (autoInfer) { setRoom(inferred.room.id); setReason(inferred.reason); }
    const shared = recent.filter(m => m.type === 'monitor_card') as MonitorSnapshot[];
    const replay = readMonitorReplay(charId);
    const seen = new Set<string>();
    setSnapshots([...shared, ...replay].filter(item => { const key = String(item.metadata?.monitor?.capturedAt || item.timestamp || item.id); if (seen.has(key)) return false; seen.add(key); return true; }).sort((a, b) => b.timestamp - a.timestamp));
  }, [charId, character, autoInfer]);
  useEffect(() => { if (activeCharacterId) setCharId(activeCharacterId); }, [activeCharacterId]);
  useEffect(() => { void load(); }, [load]);

  const textApi = useMemo(() => {
    const selected = character?.monitorConfig?.textApiPresetId ? apiPresets.find(item => item.id === character.monitorConfig?.textApiPresetId) : undefined;
    return selected?.config || apiConfig;
  }, [character, apiConfig, apiPresets]);
  const textApiName = character?.monitorConfig?.textApiPresetId ? apiPresets.find(item => item.id === character.monitorConfig?.textApiPresetId)?.name || '已失效预设，已回退全局' : `跟随系统默认 · ${apiConfig?.model || '未配置'}`;

  const takeSnapshot = async () => {
    if (!character || busy || !roomBook.length) return;
    setBusy(true);
    try {
      const inferred = inferMonitorRoom(schedule, messages, roomBook);
      const selectedRoomId = autoInfer ? inferred.room.id : room;
      const selectedRoom = roomBook.find(item => item.id === selectedRoomId) || inferred.room;
      let text: MonitorTextResult;
      try {
        text = await generateMonitorText({ api: textApi, character, rooms: roomBook, schedule, messages, currentRoom: selectedRoom.id, userProfile, awarenessMode: character.monitorConfig?.awarenessMode || 'auto' });
      } catch (error) {
        text = { room: selectedRoom.id, roomReason: inferred.reason, monitorDescription: `在${selectedRoom.name}的固定镜头下，${character.name}正在进行日常活动。`, imagePrompt: `固定监控视角，${selectedRoom.name}，${selectedRoom.cameraPrompt || '自然的室内日常环境'}，角色正在进行日常活动，生活化抓拍，柔和光线，无文字无水印。`, roomAliases: selectedRoom.keywords || [], keepRoom: true };
        addToast(error instanceof Error ? `监控文字生成失败，已使用简短描述：${error.message}` : '监控文字生成失败，已使用简短描述', 'info');
      }
      const modelRoom = roomBook.find(item => item.id === text.room || item.name === text.room || item.keywords?.includes(text.room));
      let finalRoom = modelRoom || selectedRoom;
      if (!modelRoom && text.room && text.room !== selectedRoom.name) {
        const keep = window.confirm(`模型判断角色在「${text.room}」。\n是否将这个房间保留到${character.name}的房间册？\n选择“取消”只用于本次抓拍。`);
        const candidate = { name: text.room, keywords: [text.room, ...text.roomAliases], cameraPrompt: text.imagePrompt, enabled: true };
        if (keep) {
          finalRoom = saveMonitorRoom(character.id, candidate);
          const nextRooms = [finalRoom, ...roomBook.filter(item => item.id !== finalRoom.id)];
          setRoomBook(nextRooms);
          void updateCharacter(character.id, { monitorConfig: { ...character.monitorConfig, rooms: nextRooms } });
        }
        else finalRoom = { id: `temporary-${Date.now()}`, name: text.room, keywords: [text.room, ...text.roomAliases], cameraPrompt: text.imagePrompt, enabled: true, source: 'model' };
      }
      const state = await loadNaiState();
      const profile = state.characters[character.id];
      if (!profile?.positive.trim()) throw new Error('请先在 AI 生图中为当前角色填写固定外貌');
      const scene = `${text.imagePrompt}, ${profile.positive}, character alone, no camera interface, no text, no watermark`;
      const generationState = { ...state, characters: { ...state.characters, [character.id]: { ...profile, includeUser: false } }, parameters: { ...state.parameters, n_samples: 1 } };
      const request = buildNaiRequest(generationState, character.id, scene, 'user, extra people, split screen, surveillance UI, timestamp, subtitles');
      const generated: NaiGeneratedImage[] = await generateNaiImages(generationState, request, undefined, { useSavedReferences: true, charId: character.id, omitPeople: true });
      const image = generated[0]; if (!image) throw new Error('生图没有返回图片');
      const timestamp = Date.now();
      const replayMessage: MonitorSnapshot = { id: -timestamp, charId: character.id, role: 'assistant', type: 'monitor_card', content: `[监控抓拍] ${finalRoom.name}`, timestamp, metadata: { monitor: { room: finalRoom.id, roomLabel: finalRoom.name, reason: cleanMonitorText(text.roomReason || reason), capturedAt: timestamp, description: cleanMonitorText(text.monitorDescription), imagePrompt: cleanMonitorText(text.imagePrompt), image: image.token, status: 'pending', shared: false, textApiModel: textApi.model, awarenessDetected: Boolean(text.awarenessDetected), awarenessReply: cleanMonitorText(text.awarenessReply || '') } } };
      setPendingSnapshot(replayMessage);
    } catch (error) { addToast(error instanceof Error ? error.message : '监控抓拍失败', 'error'); } finally { setBusy(false); }
  };
  const keepSnapshot = async () => {
    if (!character || !pendingSnapshot) return;
    const snapshot = { ...pendingSnapshot, metadata: { ...pendingSnapshot.metadata, monitor: { ...pendingSnapshot.metadata.monitor, status: 'replay', shared: false } } } as MonitorSnapshot;
    writeMonitorReplay(character.id, [snapshot, ...readMonitorReplay(character.id)]);
    setSnapshots(prev => [snapshot, ...prev.filter(item => item.metadata?.monitor?.capturedAt !== snapshot.metadata.monitor.capturedAt)]);
    setPendingSnapshot(null);
    const monitor = snapshot.metadata.monitor as Record<string, any>;
    if (monitor.awarenessDetected && character.monitorConfig?.awarenessAction === 'proactive' && monitor.awarenessReply) {
      await DB.saveMessage({ charId: character.id, role: 'assistant', type: 'text', content: String(monitor.awarenessReply), timestamp: Date.now(), metadata: { monitorAwareness: true, monitorCapturedAt: monitor.capturedAt } });
      addToast('已保留监控回放，角色似乎察觉到了你的视线', 'success');
    } else addToast('已保留监控回放', 'success');
  };
  const discardSnapshot = () => {
    setPendingSnapshot(null);
    addToast('这次监控回放已放弃', 'info');
  };
  const deleteSnapshot = (message: MonitorSnapshot) => {
    if (!character || message.id >= 0 || (message.metadata?.monitor as Record<string, any>)?.shared) return;
    const capturedAt = message.metadata?.monitor?.capturedAt;
    writeMonitorReplay(character.id, readMonitorReplay(character.id).filter(item => item.id !== message.id && item.metadata?.monitor?.capturedAt !== capturedAt));
    setSnapshots(prev => prev.filter(item => item.id !== message.id && item.metadata?.monitor?.capturedAt !== capturedAt));
    addToast('监控回放已删除', 'info');
  };
  const shareSnapshot = async (message: Message) => {
    if (!character) return; setActiveCharacterId(character.id);
    const monitor = (message.metadata?.monitor || {}) as Record<string, any>;
    if (!monitor.shared && message.id < 0) {
      await DB.saveMessage({ charId: character.id, role: 'user', type: 'monitor_card', content: message.content, timestamp: message.timestamp, metadata: { ...message.metadata, monitor: { ...monitor, status: 'live', shared: true, senderRole: 'user', sharedBy: 'user' } } });
      const sharedMonitor = { ...monitor, status: 'live', shared: true, senderRole: 'user', sharedBy: 'user' };
      const updated = readMonitorReplay(character.id).map(item => item.id === message.id ? { ...item, metadata: { ...item.metadata, monitor: sharedMonitor } } : item);
      writeMonitorReplay(character.id, updated); setSnapshots(prev => prev.map(item => item.id === message.id ? { ...item, metadata: { ...item.metadata, monitor: sharedMonitor } } as MonitorSnapshot : item)); addToast('监控互动卡片已发送到聊天', 'success');
    } else addToast('这张监控卡片已经在私聊里了', 'info'); openApp(AppID.Chat);
  };
  const rooms = useMemo(() => roomBook.map(item => ({ ...item, active: item.id === room })), [roomBook, room]);
  const addRoom = () => { if (!character || !newRoomName.trim()) return; const saved = saveMonitorRoom(character.id, { name: newRoomName.trim(), keywords: newRoomKeywords.split(/[,，、\s]+/).map(item => item.trim()).filter(Boolean), enabled: true }); const next = [saved, ...roomBook.filter(item => item.id !== saved.id)]; setRoomBook(next); void updateCharacter(character.id, { monitorConfig: { ...character.monitorConfig, rooms: next } }); setRoom(saved.id); setNewRoomName(''); setNewRoomKeywords(''); addToast(`已加入房间册：${saved.name}`, 'success'); };
  const deleteRoom = (id: string) => { if (!character) return; removeMonitorRoom(character.id, id); const next = roomBook.filter(item => item.id !== id); setRoomBook(next.length ? next : getMonitorRoomsForCharacter(character)); void updateCharacter(character.id, { monitorConfig: { ...character.monitorConfig, rooms: next.filter(item => item.source !== 'home' && item.source !== 'legacy') } }); if (room === id) setRoom(next[0]?.id || ''); };

  return <div className="h-full overflow-y-auto bg-[#f8f2f0] text-[#56464a]"><header className="sticky top-0 z-20 border-b border-[#e4d5d3] bg-[#fffaf8]/95 px-5 pb-3 pt-[calc(var(--safe-top)+1rem)] backdrop-blur"><div className="flex items-center justify-between"><button onClick={closeApp} className="rounded-full px-2 py-1 text-2xl text-[#876b69]">‹</button><div><div className="text-[10px] tracking-[.35em] text-[#b59599]">HOME MONITOR</div><h1 className="text-xl font-bold">监控</h1></div><span className="rounded-full bg-[#f1dfe0] px-3 py-1 text-[11px] text-[#956d73]">LIVE</span></div><select value={charId} onChange={e => { setCharId(e.target.value); setActiveCharacterId(e.target.value); }} className="mt-3 w-full rounded-2xl border border-[#ead8d4] bg-white/80 px-3 py-2.5 text-sm">{characters.map(item => <option key={item.id} value={item.id}>{item.name} 的家用监控</option>)}</select><nav className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-[#f2e6e3] p-1 text-sm"><button onClick={() => setTab('monitor')} className={`rounded-xl py-2 ${tab === 'monitor' ? 'bg-white font-bold shadow-sm' : 'opacity-60'}`}>监控</button><button onClick={() => setTab('replay')} className={`rounded-xl py-2 ${tab === 'replay' ? 'bg-white font-bold shadow-sm' : 'opacity-60'}`}>回放</button><button onClick={() => setTab('settings')} className={`rounded-xl py-2 ${tab === 'settings' ? 'bg-white font-bold shadow-sm' : 'opacity-60'}`}>设置</button></nav></header><main className="space-y-4 p-4 pb-24">{tab === 'settings' ? <section className="rounded-3xl bg-white/80 p-5 shadow-sm"><h2 className="font-bold">{character?.name || '角色'} · 监控设置</h2><label className="mt-5 flex items-center justify-between rounded-2xl bg-[#fbf3f0] p-4 text-sm"><span><b>根据日程和聊天自动判断房间</b><small className="mt-1 block text-xs text-[#a78c8e]">开启后由当前时间、日程、聊天和房间册自动选房，关闭后才可手动点选</small></span><input type="checkbox" checked={autoInfer} onChange={e => { const enabled = e.target.checked; setAutoInfer(enabled); if (character) void updateCharacter(character.id, { monitorConfig: { ...character.monitorConfig, autoInferRooms: enabled } }); }} /></label><div className="mt-4 rounded-2xl border border-[#eadbd8] bg-white p-3"><b className="text-sm">是否会被察觉</b><select className="mt-2 w-full rounded-xl border border-[#eadbd8] bg-white px-3 py-2 text-sm" value={character?.monitorConfig?.awarenessMode || 'auto'} onChange={e => { if (!character) return; void updateCharacter(character.id, { monitorConfig: { ...character.monitorConfig, awarenessMode: e.target.value as 'auto' | 'never' | 'always' } }); }}><option value="auto">交给角色人设判断</option><option value="never">不会察觉</option><option value="always">一定察觉</option></select><label className="mt-3 flex items-center justify-between text-sm"><span>察觉后主动发私聊</span><input type="checkbox" checked={character?.monitorConfig?.awarenessAction === 'proactive'} onChange={e => { if (!character) return; void updateCharacter(character.id, { monitorConfig: { ...character.monitorConfig, awarenessAction: e.target.checked ? 'proactive' : 'none' } }); }} /></label></div><div className="mt-4 rounded-2xl border border-[#eadbd8] bg-white p-3"><b className="text-sm">监控文字 API</b><select className="mt-2 w-full rounded-xl border border-[#eadbd8] bg-white px-3 py-2 text-sm" value={character?.monitorConfig?.textApiPresetId || ''} onChange={e => { if (!character) return; updateCharacter(character.id, { monitorConfig: { ...character.monitorConfig, textApiPresetId: e.target.value || undefined } }); }}><option value="">跟随系统默认 · {apiConfig?.model || '未配置'}</option>{apiPresets.map(item => <option key={item.id} value={item.id}>{item.name} · {item.config.model || '未设置模型'}</option>)}</select><p className="mt-2 text-xs text-[#a78c8e]">一次生成监控描述和生图提示词，不需要手动填写模型。</p><p className="mt-1 text-xs text-[#a78c8e]">当前：{textApiName}</p></div><div className="mt-4 rounded-2xl border border-[#eadbd8] bg-white p-3"><b className="text-sm">{character?.name || '角色'} 的房间册</b><div className="mt-2 space-y-2">{rooms.map(item => <div key={item.id} className="flex items-center justify-between rounded-xl bg-[#fbf3f0] px-3 py-2 text-sm"><span>{item.name}<small className="ml-2 text-xs text-[#a78c8e]">{item.source === 'home' ? '家园房间' : item.source === 'legacy' ? '默认迁移' : '已保存'}</small></span><button className="text-xs text-[#a16f77]" onClick={() => deleteRoom(item.id)}>删除</button></div>)}</div><div className="mt-3 grid gap-2"><input value={newRoomName} onChange={e => setNewRoomName(e.target.value)} placeholder="新增房间名称，例如实验室" className="rounded-xl border border-[#eadbd8] px-3 py-2 text-sm"/><input value={newRoomKeywords} onChange={e => setNewRoomKeywords(e.target.value)} placeholder="别名，用逗号分隔" className="rounded-xl border border-[#eadbd8] px-3 py-2 text-sm"/><button onClick={addRoom} className="rounded-xl bg-[#b77f88] py-2 text-sm font-bold text-white">加入房间册</button></div></div></section> : tab === 'replay' ? <section className="space-y-3">{snapshots.length ? snapshots.map(message => <SnapshotCard key={message.id} message={message} onShare={() => void shareSnapshot(message)} onDelete={() => deleteSnapshot(message)} onPreview={setPreviewImage} />) : <EmptyState text="还没有监控回放，点击监控页的“刷新抓拍”开始。" />}</section> : <><section className="rounded-3xl bg-white/85 p-5 shadow-sm"><div className="flex items-start justify-between gap-3"><div><div className="text-[10px] tracking-[.25em] text-[#b59599]">REFRESH SNAPSHOT</div><h2 className="mt-1 text-lg font-bold">刷新监控抓拍</h2><p className="mt-2 text-sm leading-6 text-[#8d7779]">由 {character?.name || '角色'} 的人设、日程和房间册判断当前房间，并生成监控描述。</p></div><button disabled={busy || !character} onClick={() => void takeSnapshot()} className="shrink-0 rounded-2xl bg-[#b77f88] px-4 py-3 text-sm font-bold text-white shadow-sm disabled:opacity-50">{busy ? '生成中…' : '刷新抓拍'}</button></div><div className="mt-4 rounded-2xl bg-[#fbf0ed] p-3 text-xs text-[#956f75]"><b>当前推断 · {roomBook.find(item => item.id === room)?.name || '待判断'}</b><span className="mt-1 block opacity-80">{reason}</span></div></section><section className="grid grid-cols-2 gap-3">{rooms.map(item => <button key={item.id} disabled={autoInfer} onClick={() => { if (!autoInfer) { setRoom(item.id); setAutoInfer(false); } }} className={`rounded-3xl border p-4 text-left shadow-sm ${item.active ? 'border-[#d29ba0] bg-[#fff4f1]' : 'border-[#eadbd8] bg-white/80'}`}><div className="flex items-center justify-between"><span className="text-lg">🏠</span><span className="text-[10px] text-[#a88a8d]">{item.active ? '当前房间' : autoInfer ? '自动判断' : '待机'}</span></div><h3 className="mt-4 font-bold">{item.name}</h3><p className="mt-1 text-xs text-[#a88a8d]">{autoInfer ? '按日程自动判断' : '固定镜头 · 点击选择'}</p></button>)}</section>{snapshots[0] && <section><div className="mb-2 flex items-center justify-between"><h2 className="font-bold">最近抓拍</h2><button onClick={() => setTab('replay')} className="text-xs text-[#a16f77]">查看回放 →</button></div><SnapshotCard message={snapshots[0]} onShare={() => void shareSnapshot(snapshots[0])} onDelete={() => deleteSnapshot(snapshots[0])} onPreview={setPreviewImage} /></section>}</>}{pendingSnapshot && <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/45 p-4" onClick={discardSnapshot}><div className="w-full max-w-sm rounded-3xl bg-[#fffaf8] p-4 shadow-2xl" onClick={event => event.stopPropagation()}><div className="mb-3 flex items-center justify-between"><h2 className="font-bold text-[#56464a]">监控回放</h2><button type="button" onClick={discardSnapshot} className="rounded-full px-2 py-1 text-[#a16f77]">×</button></div><SnapshotCard message={pendingSnapshot} onShare={() => undefined} hideActions onPreview={setPreviewImage} /><div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={discardSnapshot} className="rounded-2xl border border-[#ead8d5] py-3 text-sm text-[#8d7779]">不保留</button><button type="button" onClick={() => void keepSnapshot()} className="rounded-2xl bg-[#b77f88] py-3 text-sm font-bold text-white">保留监控</button></div></div></div>}{previewImage && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" onClick={() => setPreviewImage(null)}><div className="relative max-h-full max-w-full" onClick={event => event.stopPropagation()}><TokenImg value={previewImage} className="max-h-[86vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl" alt="监控抓拍大图" /><button type="button" onClick={() => setPreviewImage(null)} className="absolute right-2 top-2 rounded-full bg-white/90 px-3 py-1 text-sm text-[#56464a]">关闭</button></div></div>}</main></div>;
};

const EmptyState: React.FC<{ text: string }> = ({ text }) => <section className="rounded-3xl bg-white/70 p-10 text-center text-sm text-[#a58d8e]">{text}</section>;
const SnapshotCard: React.FC<{ message: MonitorSnapshot; onShare: () => void; onDelete?: () => void; hideActions?: boolean; onPreview?: (image: string) => void }> = ({ message, onShare, onDelete, hideActions, onPreview }) => {
  const monitor = (message.metadata?.monitor || {}) as Record<string, any>;
  const image = monitor.image;
  return <article className="overflow-hidden rounded-3xl border border-[#ead8d5] bg-white/90 shadow-sm">
    <div className="relative aspect-[16/10] bg-[#efe5e3]">
      {image ? <button type="button" className="block h-full w-full cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#b77f88]" onClick={() => onPreview?.(image)} aria-label="查看监控抓拍大图"><TokenImg value={image} className="h-full w-full object-cover" alt="监控抓拍，点击查看大图" /></button> : <div className="flex h-full items-center justify-center text-sm text-[#a58d8e]">图片已不可用</div>}
      <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-white/85 px-2 py-1 text-[10px] text-[#8b6b70]">● LIVE · {monitor.roomLabel || '家中'}</span>
    </div>
    <div className="p-4">
      <div className="flex items-center justify-between"><h3 className="font-bold">{monitor.roomLabel || '家中'} · 抓拍</h3><span className="text-[10px] text-[#aa9292]">{monitor.capturedAt ? new Date(monitor.capturedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span></div>
      <p className="mt-2 text-sm leading-6 text-[#806e70]">{cleanMonitorText(monitor.description || message.content)}</p>
      {!hideActions && <div className="mt-3 flex items-center justify-end gap-2 text-xs text-[#a48a8c]">{!monitor.shared && onDelete && <button type="button" onClick={event => { event.stopPropagation(); onDelete(); }} className="rounded-full border border-[#ead8d5] px-3 py-1.5 text-[#a16f77]">删除</button>}<button type="button" onClick={onShare} className="rounded-full bg-[#f2dfe0] px-3 py-1.5 font-semibold text-[#986b73]">{monitor.shared ? '打开私聊' : '发送到聊天'}</button></div>}\n    </div>\n  </article>;
};

export default MonitorApp;

