import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera, CaretDown, CaretLeft, CaretRight, GearSix, House, Images, PawPrint, VideoCamera, X,
} from '@phosphor-icons/react';
import { AppID, type CharacterMonitorConfig, type CharacterProfile, type Message } from '../types';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { useLocalDateKey } from '../hooks/useLocalDateKey';
import { resolveCharTimeZone } from '../utils/timezone';
import { DB } from '../utils/db';
import { deleteBlobRefIfUnreferenced } from '../utils/blobRef';
import { getMonitorRoomsForCharacter, removeMonitorRoom, saveMonitorRoom, type MonitorRoom } from '../utils/monitorRooms';
import { captureMonitor, sendMonitorCard, sendMonitorReaction } from '../utils/monitorCapture';
import {
  canDelete, changeMonitorReplay, isShared, mergeMonitorReplay, readMonitorReplay, replayKey,
  writeMonitorReplay, type MonitorSnapshot,
} from '../utils/monitorReplay';
import { frameInfo, roomPreview, type Frame } from '../utils/monitorAlbum';
import TokenImg from '../components/os/TokenImg';
import MonitorCat from './MonitorCat';
import MonitorRoomArt from './MonitorRoomArt';
import MonitorSettings from './MonitorSettings';
import { MonitorAlbum, MonitorCard, type EditAlbum } from './MonitorAlbum';
import './MonitorApp.css';

const tabs = [
  ['monitor', '监控', VideoCamera], ['replay', '回放', Images], ['settings', '设置', GearSix],
] as const;
type Tab = typeof tabs[number][0];

function Panel({ label, close, children, zoom = false }: {
  label: string; close: () => void; children: React.ReactNode; zoom?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useLocalBackHandler(() => { close(); return true; }, zoom ? 55 : 45);
  return <dialog ref={ref} className={zoom ? 'mon-panel mon-zoom' : 'mon-panel'} aria-label={label}
    onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="mon-window">
      <div className="mon-row"><h2>{label}</h2>
        <button className="mon-icon" aria-label="关闭" onClick={close}><X size={19}/></button>
      </div>
      {children}
    </div>
  </dialog>;
}

function MonitorHome({ character, rooms, frames, fixed, select, toggleMode, busy, capture, viewAlbum, children }: {
  character: CharacterProfile; rooms: MonitorRoom[]; frames: Frame[]; fixed?: string;
  select: (id: string) => void; toggleMode: () => void; busy: boolean; capture: () => void;
  viewAlbum: (name?: string) => void; children: React.ReactNode;
}) {
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const fixedName = rooms.find(r => r.id === fixed)?.name;
  return <>
    <section className="mon-hero">
      <MonitorCat/>
      <div className="mon-welcome">
        <span><i/>{fixed ? '固定镜头' : '自动选房'}</span>
        <h2>{fixed ? fixedName : 'TA 在做什么？'}</h2>
        <button className="mon-primary" onClick={capture} disabled={busy || !rooms.length}>
          <Camera weight="bold" size={20}/>{busy ? '对焦中…' : '刷新抓拍'}
        </button>
      </div>
    </section>
    <div className="mon-row"><h2><House/>房间镜头</h2>
      <button onClick={toggleMode} disabled={busy}>{fixed ? '切回自动' : '手动选房'}<CaretRight/></button>
    </div>
    <section className="mon-grid" aria-label={character.name + '的房间镜头'}>
      {rooms.map((room, i) => {
        const frame = roomPreview(frames, room);
        const preview = frame && !broken.has(frame.image);
        return <button key={room.id} className="mon-room" aria-pressed={fixed ? fixed === room.id : undefined}
          disabled={busy || (!fixed && !frame)} onClick={() => fixed ? select(room.id) : viewAlbum(room.name)}>
          <span className="mon-room-scene">
            {preview ? <TokenImg value={frame.image} alt={room.name + '最近的画面'}
              onError={() => setBroken(prev => new Set(prev).add(frame.image))}/> : <MonitorRoomArt name={room.name}/>}
            <span className="mon-cam">CAM {String(i + 1).padStart(2, '0')}</span>
          </span>
          <span className="mon-room-line"><b>{room.name}</b>
            <small>{fixed === room.id ? '已选中' : frame ? frame.time.slice(0, 5) : '待机'}</small>
          </span>
        </button>;
      })}
    </section>
    <div className="mon-row"><h2><Images/>最近抓拍</h2>
      <button onClick={() => viewAlbum()}>查看回放<CaretRight/></button>
    </div>
    {children || <div className="mon-empty"><PawPrint size={27}/>小猫还没拍到 TA 呢。</div>}
  </>;
}

function CharacterMonitor({ character }: { character: CharacterProfile }) {
  const { closeApp, characters, setActiveCharacterId, updateCharacter, apiConfig, apiPresets, addToast, openApp, userProfile } = useOS();
  const id = character.id;
  const config = character.monitorConfig;
  const today = useLocalDateKey(resolveCharTimeZone(character));
  const [tab, setTab] = useState<Tab>('monitor');
  const [manual, setManual] = useState('');
  const [albumRoom, setAlbumRoom] = useState('');
  const [pending, setPending] = useState<MonitorSnapshot | null>(null);
  const [detail, setDetail] = useState('');
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const lock = useRef(false);
  const [recent, setRecent] = useState<Message[]>([]);
  const [replay, setReplay] = useState<MonitorSnapshot[]>([]);
  const rooms = useMemo(() => getMonitorRoomsForCharacter(character), [character]);
  const fixed = config?.autoInferRooms === false ? (rooms.find(r => r.id === manual) || rooms[0])?.id : undefined;
  const frames = useMemo(() => mergeMonitorReplay(id, recent, replay).map(m => frameInfo(m, character)), [id, recent, replay, character]);
  const current = pending ? frameInfo(pending, character) : frames.find(f => replayKey(f.item) === detail);

  useEffect(() => {
    mounted.current = true;
    const load = () => {
      try { setReplay(readMonitorReplay(id)); }
      catch { addToast('本机回放暂时无法读取，原记录已保留', 'error'); }
    };
    load();
    void DB.getRecentMessagesByCharId(id, 120, true).then(items => {
      if (mounted.current) setRecent(items.filter(m => m.type === 'monitor_card'));
    }).catch(() => { if (mounted.current) addToast('暂时无法读取已分享的画面', 'info'); });
    const sync = (e: StorageEvent) => { if (e.key === 'sully:monitor-replay:' + id) load(); };
    window.addEventListener('storage', sync);
    return () => { mounted.current = false; window.removeEventListener('storage', sync); };
  }, [id]);

  const switchTab = (next: Tab, room = '') => {
    setTab(next);
    setAlbumRoom(room);
    scroll.current?.scrollTo(0, 0);
  };
  useLocalBackHandler(() => { switchTab('monitor'); return true; }, 15, tab !== 'monitor');
  const change = (fields: CharacterMonitorConfig) => updateCharacter(id, prev => ({ monitorConfig: { ...prev.monitorConfig, ...fields } }));
  const addRoom = (name: string, keywords: string[], cameraPrompt?: string) => {
    const room = saveMonitorRoom(id, { name, keywords, cameraPrompt, enabled: true });
    change({ rooms: [room, ...rooms.filter(r => r.id !== room.id), ...(config?.rooms || []).filter(r => r.enabled === false)] });
    setManual(room.id);
    return room;
  };
  const deleteRoom = (roomId: string) => {
    if (rooms.length <= 1) return;
    removeMonitorRoom(id, roomId);
    const next = rooms.filter(r => r.id !== roomId || r.source === 'home')
      .map(r => r.id === roomId ? { ...r, enabled: false } : r);
    change({ rooms: [...next, ...(config?.rooms || []).filter(r => r.enabled === false)] });
  };

  const capture = async () => {
    if (lock.current || pending) return;
    lock.current = true;
    setBusy(true);
    try {
      const api = apiPresets.find(p => p.id === config?.textApiPresetId)?.config || apiConfig;
      const result = await captureMonitor({
        api, character, rooms, fixedRoom: fixed, userProfile,
        onFallback: () => addToast('文字接口暂时不可用，已改用简短描述', 'info'),
        onNewRoom: room => {
          if (!mounted.current || !window.confirm('在「' + room.name + '」发现了 ' + character.name + '。要加入房间册吗？取消则仅用于这次抓拍。')) return room;
          return addRoom(room.name, room.keywords, room.cameraPrompt);
        },
      });
      if (mounted.current) setPending(result);
    } catch (error) {
      if (mounted.current) addToast(error instanceof Error ? error.message : '没能拍到画面', 'error');
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const dismiss = () => {
    if (pending) void deleteBlobRefIfUnreferenced(pending.metadata.monitor.image).catch(() => {});
    setPending(null);
    setDetail('');
  };
  const keep = async () => {
    if (lock.current || !pending || pending.charId !== id) return;
    const saved: MonitorSnapshot = { ...pending, metadata: { monitor: { ...pending.metadata.monitor, status: 'replay' } } };
    try {
      const next = [saved, ...readMonitorReplay(id)];
      writeMonitorReplay(id, next);
      setReplay(next);
      setPending(null);
    } catch {
      addToast('保存失败，请检查本机存储空间后重试', 'error');
      return;
    }
    lock.current = true;
    setSending(true);
    try {
      const noticed = await sendMonitorReaction(character, saved);
      addToast(noticed ? '画面已保留，TA 发来了一条私聊' : '已保留到回放', 'success');
    } catch { addToast('画面已保留，私聊未送达', 'info'); }
    finally { lock.current = false; setSending(false); }
  };
  const share = async (item: MonitorSnapshot) => {
    if (lock.current || item.charId !== id) return;
    lock.current = true;
    setSending(true);
    try {
      const rows = readMonitorReplay(id);
      const original = rows.find(r => replayKey(r) === replayKey(item));
      if (!isShared(item) && original && !isShared(original)) {
        const sent = await sendMonitorCard(id, original);
        setRecent(prev => [...prev, sent]);
        try {
          const next = readMonitorReplay(id).map(row => replayKey(row) === replayKey(item)
            ? { ...row, metadata: { ...row.metadata, monitor: { ...row.metadata.monitor, status: 'live', shared: true } } }
            : row);
          writeMonitorReplay(id, next);
          setReplay(next);
        } catch { addToast('已发送，回放标记未能保存', 'info'); }
      } else if (!original && !isShared(item)) {
        addToast('这张回放已移除', 'info');
        return;
      }
      if (mounted.current) { setActiveCharacterId(id); openApp(AppID.Chat); }
    } catch { addToast('无法发送到私聊，请稍后重试', 'error'); }
    finally { lock.current = false; setSending(false); }
  };
  const edit: EditAlbum = (items, action) => {
    const count = items.filter(canDelete).length;
    if (action === 'delete' && (!count || !window.confirm('删除这 ' + count + ' 张回放吗？已收藏、已分享的画面会保留。'))) return false;
    try {
      const next = changeMonitorReplay(id, items, action);
      setReplay(next);
      if (action === 'delete') {
        setDetail('');
        addToast('已删除所选回放', 'info');
      }
      return true;
    } catch { addToast('回放未更改，请检查本机存储空间', 'error'); return false; }
  };
  const card = (frame: Frame, isDraft = false) => <MonitorCard key={replayKey(frame.item)} frame={frame}
    edit={edit} pending={isDraft} sending={sending} share={() => void share(frame.item)} expand={() => setPreview(frame.image)}/>;

  return <div className="mon-app">
    <header className="mon-top">
      <button className="mon-icon" aria-label="返回" onClick={() => tab === 'monitor' ? closeApp() : switchTab('monitor')}><CaretLeft size={22}/></button>
      <h1>监控</h1>
      <label className="mon-switch">
        <select value={id} aria-label="切换监控角色" disabled={busy || sending} onChange={e => setActiveCharacterId(e.target.value)}>
          {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select><CaretDown size={13} weight="bold"/>
      </label>
    </header>
    <div className="mon-scroll" ref={scroll}>
      <main>
        {tab === 'monitor' && <MonitorHome character={character} rooms={rooms} frames={frames} fixed={fixed}
          select={setManual} toggleMode={() => change({ autoInferRooms: !!fixed })} busy={busy || sending}
          capture={() => void capture()} viewAlbum={name => switchTab('replay', name)}>
          {frames[0] && card(frames[0])}
        </MonitorHome>}
        {tab === 'replay' && <MonitorAlbum frames={frames} today={today} edit={edit} initialRoom={albumRoom}
          open={f => setDetail(replayKey(f.item))} capture={() => switchTab('monitor')}/>}
        {tab === 'settings' && <MonitorSettings character={character} rooms={rooms} change={change} deleteRoom={deleteRoom} addRoom={addRoom}/>}
      </main>
    </div>
    <nav className="mon-nav" aria-label="监控导航">
      {tabs.map(([key, label, Icon]) => <button key={key} aria-current={tab === key ? 'page' : undefined}
        disabled={busy} onClick={() => switchTab(key)}><span><Icon size={23} weight={tab === key ? 'fill' : 'regular'}/></span>{label}</button>)}
    </nav>
    {current && <Panel label="监控回放" close={dismiss}>
      <div className="mon-panel-body">{card(current, !!pending)}</div>
      {pending && <div className="mon-choice">
        <button className="mon-soft" onClick={dismiss}>不保留</button>
        <button className="mon-primary" onClick={() => void keep()}>保留监控</button>
      </div>}
    </Panel>}
    {preview && <Panel label="查看大图" zoom close={() => setPreview('')}>
      <button onClick={() => setPreview('')}><TokenImg value={preview} alt="监控抓拍大图"/></button>
    </Panel>}
  </div>;
}

export default function MonitorApp() {
  const { activeCharacterId, characters, closeApp } = useOS();
  const character = characters.find(c => c.id === activeCharacterId) || characters[0];
  if (!character) return <div className="mon-app"><header className="mon-top">
    <button className="mon-icon" aria-label="返回" onClick={closeApp}><CaretLeft size={22}/></button><h1>监控</h1>
  </header><div className="mon-empty"><PawPrint size={29}/>先到神经链接添加一位角色吧。</div></div>;
  return <CharacterMonitor key={character.id} character={character}/>;
}
