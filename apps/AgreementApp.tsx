import React, { useEffect, useRef, useState } from 'react';
import {
  Archive, ArrowCounterClockwise, BookOpen, CalendarDots, CaretDown, CaretLeft, CaretRight,
  Check, Clock, Flower, Image as ImageIcon, Leaf, Notebook, PencilSimple, Plus, Star,
  Trash, UserCircle, X,
} from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import TokenImg from '../components/os/TokenImg';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { useLocalDateKey } from '../hooks/useLocalDateKey';
import type { Agreement, CharacterProfile } from '../types';
import { DB } from '../utils/db';
import { getCalendarDayDifference, getLocalDateKey, parseLocalDateKey } from '../utils/localDate';
import { nowInTimeZone, resolveCharTimeZone } from '../utils/timezone';
import { fitEditorViewport } from '../utils/fitEditorViewport';
import { JournalBear, PlanIllustration } from './PlanIllustrations';
import PlanCalendar from './PlanCalendar';
import './AgreementApp.css';

const colors = ['#f5dddb', '#dfeaec', '#fae2c4', '#e3ecd5', '#f8eabe', '#e9e1f2'];
const changedEvent = 'sully:agreements-changed';
const tabs = [
  ['book', '手帐', BookOpen], ['calendar', '日历', CalendarDots], ['archive', '归档', Archive],
] as const;
type Tab = typeof tabs[number][0];
type OpenItem = (item: Agreement) => void;
type Panel = { type: 'read'; id: string } | { type: 'edit'; draft: Agreement };
type Filter = 'all' | Agreement['kind'];

const compressCover = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(reader.error || new Error('封面读取失败'));
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => reject(new Error('封面解析失败'));
    image.onload = () => {
      const max = 720;
      const scale = Math.min(1, max / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('封面压缩失败'));
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.78));
    };
    image.src = String(reader.result || '');
  };
  reader.readAsDataURL(file);
});

const emptyDraft = (charId: string, kind: Agreement['kind'], today: string): Agreement => ({
  id: '', charId, title: '', description: '', kind, date: kind === 'schedule' ? today : '', plannedTime: '',
  progress: 0, status: 'active', checkins: [], createdAt: 0, updatedAt: 0,
});

function dateLabel(day?: string, full = false) {
  const date = day && parseLocalDateKey(day);
  if (!date) return day;
  return (full ? date.getFullYear() + '年' : '') + (date.getMonth() + 1) + '月' + date.getDate() + '日';
}

function coverStyle(item: Agreement) {
  // Stable across sorting, filtering and reloads, including plans created in chat.
  const seed = Array.from(item.id).reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return { '--tint': item.color || colors[seed % colors.length] } as React.CSSProperties;
}

function Cover({ item }: { item: Agreement }) {
  const [failed, setFailed] = useState<string>();
  return <span className="plan-photo" style={coverStyle(item)}>
    {item.cover && item.cover !== failed
      ? <TokenImg value={item.cover} alt="" loading="lazy" onError={() => setFailed(item.cover)} />
      : <PlanIllustration item={item} />}
  </span>;
}

function Progress({ item }: { item: Agreement }) {
  const progress = Math.min(100, Math.max(0, item.progress || 0));
  return <span className="plan-progress">
    <span className="plan-track" role="progressbar" aria-label="计划进度" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: progress + '%' }}><Star size={16} weight="fill" /></span>
    </span>
    <b>{progress}%</b>
  </span>;
}

function Hero({ today, count, total, picker }: {
  today: string; count: number; total: number; picker: React.ReactNode;
}) {
  return <section className="plan-cover">
    {picker}
    <div className="plan-date">{dateLabel(today)}<span>周{'日一二三四五六'[parseLocalDateKey(today)!.getDay()]}</span></div>
    <p>今天也在好好生活呀。</p>
    <div className="plan-totals">今日安排 <b>{count}</b><i />长期计划 <b>{total}</b></div>
    <div className="plan-bear"><JournalBear /></div>
  </section>;
}

function Timeline({ items, onOpen }: { items: Agreement[]; onOpen: OpenItem }) {
  return <div className="plan-timeline">{items.map(item =>
    <button key={item.id} onClick={() => onOpen(item)}>
      <time>{item.plannedTime || '待定'}</time><i /><span>{item.title}</span><CaretRight size={15} />
    </button>)}</div>;
}

function PlanCard({ item, onOpen }: { item: Agreement; onOpen: OpenItem }) {
  const records = item.checkins || [];
  const last = records[records.length - 1];
  return <button className="plan-card" onClick={() => onOpen(item)}>
    <Cover item={item} />
    <span className="plan-card-copy">
      <strong>{item.title}</strong>
      <Progress item={item} />
      <small>{last ? '最近记录 · ' + dateLabel(last.date) :
        item.date ? '目标日 · ' + dateLabel(item.date) : '还没有新的进展'}</small>
    </span>
    <CaretRight size={16} />
  </button>;
}

function Schedules({ items, today, onOpen }: { items: Agreement[]; today: string; onOpen: OpenItem }) {
  const dates = new Map<string, Agreement[]>();
  for (const item of items) {
    const key = item.date || '';
    if (!dates.has(key)) dates.set(key, []);
    dates.get(key)!.push(item);
  }
  // Keep undated and past appointments reachable even when they have no calendar slot today.
  const days = Array.from(dates.keys()).sort((a, b) => {
    const rank = (date: string) => date === today ? 0 : !date ? 1 : date > today ? 2 : 3;
    return rank(a) - rank(b) || (a < today ? b.localeCompare(a) : a.localeCompare(b));
  });
  return <>{days.map(day => <section className="plan-section" key={day}>
    <h2>{!day ? '日期待定' : day === today ? '今天' : dateLabel(day, true)}</h2>
    <Timeline items={dates.get(day)!} onOpen={onOpen} />
  </section>)}</>;
}

function Journal({ schedules, plans, today, picker, onOpen, onAll }: {
  schedules: Agreement[]; plans: Agreement[]; today: string; picker: React.ReactNode; onOpen: OpenItem;
  onAll: (filter: Filter) => void;
}) {
  const appointments = schedules.filter(item => item.date === today);
  return <>
    <Hero today={today} count={appointments.length} total={plans.length} picker={picker} />
    <section className="plan-section">
      <div className="plan-heading">
        <h2><Clock weight="duotone" />今日安排</h2>
        <button onClick={() => onAll('schedule')}>全部日程 <CaretRight size={14} /></button>
      </div>
      {appointments.length ? <Timeline items={appointments.slice(0, 3)} onOpen={onOpen} /> :
        <p className="plan-empty"><Leaf size={25} weight="duotone" />今天还没有写下安排。</p>}
      {appointments.length > 3 && <button className="plan-more" onClick={() => onAll('schedule')}>还有 {appointments.length - 3} 条今日安排 <CaretRight size={13} /></button>}
    </section>
    <section className="plan-section">
      <div className="plan-heading">
        <h2><Flower weight="duotone" />正在努力的事</h2>
        <button onClick={() => onAll('plan')}>长期计划 <CaretRight size={14} /></button>
      </div>
      {plans.length ? plans.map(item => <PlanCard key={item.id} item={item} onOpen={onOpen} />) :
        <p className="plan-empty"><Notebook size={26} weight="duotone" />给下一个想做的事留一页。</p>}
    </section>
  </>;
}

const finished = (item: Agreement) => item.progress >= 100;
function ArchiveDate({ item, zone, showStart }: { item: Agreement; zone?: string; showStart?: boolean }) {
  const day = (stamp: number) => getLocalDateKey(nowInTimeZone(zone, new Date(stamp)));
  if (!item.completedAt) return <small>未记下结束日期</small>;
  const end = day(item.completedAt);
  const duration = item.createdAt ? getCalendarDayDifference(day(item.createdAt), end) : null;
  return <small>{showStart && !!item.createdAt && dateLabel(day(item.createdAt), true) + ' — '}
    {dateLabel(end, true)}{duration != null && duration >= 0 && item.kind === 'plan' &&
    ' · 共 ' + (duration + 1) + ' 天'}</small>;
}

function Scrapbook({ items, zone, onOpen }: { items: Agreement[]; zone?: string; onOpen: OpenItem }) {
  const [filter, setFilter] = useState<Filter>('all');
  const visible = items.filter(item => filter === 'all' || item.kind === filter);
  return <section className="plan-section">
    <h2><Archive weight="duotone" />回忆收藏册</h2>
    <div className="plan-pills">{([['all', '全部'], ['schedule', '日程'], ['plan', '长期计划']] as const)
      .map(([key, label]) => <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
    {visible.length ? <div className="plan-collection">{visible.map(item =>
      <button key={item.id} onClick={() => onOpen(item)} className="plan-archive-card" style={coverStyle(item)}>
        <span className="plan-volume">
          <Cover item={item} />
          <span className={finished(item) ? 'plan-stamp' : 'plan-stamp stopped'}>{finished(item) ? 'DONE' : '已结束'}</span>
        </span>
        <strong>{item.title}</strong>
        <ArchiveDate item={item} zone={zone} />
      </button>)}</div> : <p className="plan-empty"><Archive size={26} weight="duotone" />这里还没有收起的回忆。</p>}
  </section>;
}

function PlanSheet({ title, close, editing, children }: {
  title: string; close: () => void; editing?: boolean; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    const cleanup = editing ? fitEditorViewport(el, el.querySelector<HTMLElement>('.plan-sheet-body')!, 'plan') : undefined;
    return () => { cleanup?.(); el.close(); };
  }, [editing]);
  return <dialog ref={ref} className="plan-sheet" aria-label={title}
    onCancel={e => { e.preventDefault(); close(); }}>
    <div className="plan-sheet-head"><h2>{title}</h2>
      <button type="button" className="plan-icon" aria-label="关闭" onClick={close}><X size={19} /></button>
    </div>
    {children}
  </dialog>;
}

function Detail({ item, zone, busy, edit, remove, toggle }: {
  item: Agreement; zone?: string; busy: boolean; edit: () => void; remove: () => void; toggle: () => void;
}) {
  const active = item.status === 'active';
  const records = item.checkins || [];
  const isPlan = item.kind === 'plan';
  return <>
    <div className="plan-sheet-body plan-read overflow-y-auto">
      <div className="plan-detail-head">
        <Cover item={item} />
        <div>
          <small>{isPlan ? '长期计划' : '日程'} · {active ? '进行中' : finished(item) ? '已完成' : '已结束'}</small>
          <h3>{item.title}</h3>
          {(item.date || item.plannedTime) && <small>{[dateLabel(item.date, true), item.plannedTime].filter(Boolean).join(' · ')}</small>}
          {!active && <ArchiveDate item={item} zone={zone} showStart />}
        </div>
      </div>
      {item.description && <p>{item.description}</p>}
      {isPlan && <Progress item={item} />}
      {(isPlan || records.length > 0) && <section>
        <div className="plan-heading"><h2><Leaf weight="duotone" />努力轨迹</h2><small>共 {records.length} 次</small></div>
        {records.length ? <ol className="plan-records">{records.map(record =>
          <li key={record.id}>
            <time>{dateLabel(record.date, true)}</time>
            {record.progress != null && <b>{record.progress}%</b>}
            {record.note && <p>{record.note}</p>}
          </li>)}</ol> : <p className="plan-empty">还没有写下进展。</p>}
      </section>}
    </div>
    <div className="plan-sheet-foot">
      <button disabled={busy} aria-label="删除" className="plan-icon plan-delete" onClick={remove}><Trash size={20} /></button>
      <button disabled={busy} className="plan-soft" onClick={edit}><PencilSimple size={18} />编辑</button>
      <button disabled={busy} className="plan-action" onClick={toggle}>{active ? (isPlan ? '结束计划' : '结束日程')
        : <><ArrowCounterClockwise size={18} />恢复进行</>}</button>
    </div>
  </>;
}

function Editor({ initial, busy, onSave }: {
  initial: Agreement; busy: boolean; onSave: (value: Agreement) => void;
}) {
  const [value, setValue] = useState(initial);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [error, setError] = useState('');
  const photo = useRef<HTMLInputElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const change = (values: Partial<Agreement>) => setValue(prev => ({ ...prev, ...values }));
  return <form className="plan-form" onSubmit={event => {
    event.preventDefault();
    if (!value.title.trim()) { titleField.current?.focus(); return setError('给这一页取个名字吧。'); }
    if (!loadingPhoto && !busy) onSave(value);
  }}>
    <div className="plan-sheet-body plan-fields overflow-y-auto">
      <div className="plan-pills">{(['schedule', 'plan'] as const).map(kind =>
        <button key={kind} type="button" aria-pressed={value.kind === kind} onClick={() => change({ kind })}>
          {kind === 'schedule' ? '日程' : '长期计划'}
        </button>)}</div>
      <label>标题<input ref={titleField} value={value.title} onChange={e => change({ title: e.target.value })}
        placeholder={value.kind === 'plan' ? '例如，学会弹一首新曲子' : '例如，下午去花店'} /></label>
      {error && <p role="alert">{error}</p>}
      <label>说明<textarea value={value.description || ''} rows={3} placeholder="写下想做的事…"
        onChange={e => change({ description: e.target.value })} /></label>
      <div className="plan-when">
        <label>{value.kind === 'plan' ? '目标日期' : '日期'}<input type="date" value={value.date || ''} onChange={e => change({ date: e.target.value })} /></label>
        <label>时间<input type="time" value={value.plannedTime || ''} onChange={e => change({ plannedTime: e.target.value })} /></label>
      </div>
      <div className="plan-cover-edit">
        <Cover item={value} />
        <div>
          <button type="button" className="plan-soft" disabled={loadingPhoto} onClick={() => photo.current?.click()}>
            <ImageIcon size={18} />{loadingPhoto ? '正在处理…' : value.cover ? '更换封面' : '上传封面'}
          </button>
          {value.cover && <button type="button" className="plan-reset" onClick={() => change({ cover: undefined })}>用回插画</button>}
          <input type="file" accept="image/*" hidden ref={photo} aria-label="选择封面" onChange={async e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setLoadingPhoto(true);
            setError('');
            try { change({ cover: await compressCover(file) }); }
            catch { setError('照片没能打开，请换一张试试。'); }
            finally { setLoadingPhoto(false); }
          }} />
          <div className="plan-swatches">
            {colors.map((color, index) => <button key={color} type="button" style={{ background: color }}
              aria-label={['桃粉', '雾蓝', '杏橙', '鼠尾草绿', '奶黄', '浅紫'][index]}
              aria-pressed={value.color === color} onClick={() => change({ color })}>
              {value.color === color && <Check size={13} weight="bold" />}
            </button>)}
          </div>
          <button type="button" className="plan-reset" onClick={() => change({ color: undefined })}>自动配色</button>
        </div>
      </div>
    </div>
    <div className="plan-sheet-foot">
      <button className="plan-action" type="submit" disabled={busy || loadingPhoto}><Check weight="bold" size={16} />保存计划</button>
    </div>
  </form>;
}

function CharacterPicker({ character, characters, onChange }: {
  character: CharacterProfile; characters: CharacterProfile[]; onChange: (id: string) => void;
}) {
  const [failed, setFailed] = useState<string>();
  return <label className="plan-picker">
    {character.avatar && character.avatar !== failed
      ? <TokenImg alt="" value={character.avatar} onError={() => setFailed(character.avatar)} />
      : <UserCircle weight="duotone" size={27} />}
    <span>{character.name}</span><CaretDown size={13} weight="bold" />
    <select aria-label="切换角色手帐" value={character.id} onChange={e => onChange(e.target.value)}>
      {characters.map(c => <option value={c.id} key={c.id}>{c.name} 的手帐</option>)}
    </select>
  </label>;
}

export default function AgreementApp() {
  const { closeApp, characters, activeCharacterId } = useOS();
  const [selection, select] = useState(activeCharacterId);
  const character = characters.find(char => char.id === selection) || characters[0];
  const [entry, setEntry] = useState<string>();
  useEffect(() => {
    if (activeCharacterId) select(activeCharacterId);
  }, [activeCharacterId]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem('sully:agreement-focus');
      if (raw) {
        localStorage.removeItem('sully:agreement-focus');
        const focus = JSON.parse(raw);
        if (typeof focus?.id === 'string') setEntry(focus.id);
      }
    } catch { /* A broken shortcut should still open the notebook. */ }
  }, []);
  if (!character) return <div className="plan-app">
    <header className="plan-top"><button aria-label="返回" onClick={closeApp}><CaretLeft size={22} /></button><h1>计划</h1></header>
    <div className="plan-none"><JournalBear /><p>有了角色，就有第一本手帐啦。</p></div>
  </div>;

  // A separate keyed instance per character keeps pending reads, editors and filters isolated.
  return <NotebookPage key={character.id} character={character} characters={characters} onChange={select}
    entry={entry} clearEntry={() => setEntry(undefined)} />;
}

function NotebookPage({ character, characters, onChange, entry, clearEntry }: {
  character: CharacterProfile; characters: CharacterProfile[]; onChange: (id: string) => void;
  entry?: string; clearEntry: () => void;
}) {
  const { closeApp, addToast } = useOS();
  const id = character.id;
  const zone = resolveCharTimeZone(character);
  const today = useLocalDateKey(zone);
  const [list, setList] = useState<Agreement[]>();
  const [tab, setTab] = useState<Tab>('book');
  const [filter, setFilter] = useState<Filter>('all');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reload, refresh] = useState(0);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    let latest = 0;
    async function load() {
      const reading = ++latest;
      try {
        const items = await DB.getAgreementsByCharId(id);
        if (latest !== reading) return;
        setList(items.sort((a, b) => b.updatedAt - a.updatedAt));
        setFailed(false);
      } catch { if (latest === reading) setFailed(true); }
    }
    void load();
    const changed = (e: Event) => {
      const owner = (e as CustomEvent).detail?.charId;
      if (!owner || owner === id) void load();
    };
    window.addEventListener(changedEvent, changed);
    return () => { latest++; window.removeEventListener(changedEvent, changed); };
  }, [id, reload]);

  const item = panel?.type === 'read' ? list?.find(row => row.id === panel.id) : undefined;
  const open = (row: Agreement) => setPanel({ type: 'read', id: row.id });
  useEffect(() => {
    if (!entry || !list) return;
    clearEntry();
    const row = list.find(record => record.id === entry);
    if (row) {
      setTab(row.status === 'active' ? 'book' : 'archive');
      open(row);
    } else addToast('找不到这条计划了', 'info');
  }, [entry, list, clearEntry, addToast]);
  useEffect(() => {
    if (panel?.type === 'read' && !item) setPanel(null);
  }, [panel, item]);
  useEffect(() => { if (main.current) main.current.scrollTop = 0; }, [tab, filter]);

  const closePanel = () => {
    if (busy) return;
    if (panel?.type === 'edit' && panel.draft.id) open(panel.draft);
    else setPanel(null);
  };
  useLocalBackHandler(() => { closePanel(); return true; }, 30, !!panel);
  useLocalBackHandler(() => { setFilter('all'); return true; }, 20, filter !== 'all');
  const switchTab = (next: Tab) => { setTab(next); setFilter('all'); };

  const write = async (action: 'save' | 'toggle' | 'remove', value: Agreement) => {
    if (busy || value.charId !== id) return;
    if (action === 'remove' && !window.confirm('删除「' + value.title + '」和它的记录吗？')) return;
    setBusy(true);
    try {
      // Edits may span an incoming chat update. Only merge editable fields into the newest record.
      const current = value.id ? (await DB.getAgreementsByCharId(id)).find(row => row.id === value.id) : value;
      if (!current || (value.id && current.updatedAt !== value.updatedAt)) {
        setPanel(null);
        refresh(n => n + 1);
        addToast('这页已经有变化了，请重新打开查看', 'info');
        return;
      }
      const now = Date.now();
      if (action === 'remove') {
        await DB.deleteAgreement(value.id);
      } else if (action === 'toggle') {
        const end = current.status === 'active';
        await DB.saveAgreement({
          ...current, status: end ? 'completed' : 'active', updatedAt: now,
          completedAt: end ? now : undefined, progress: end ? current.progress : Math.min(99, current.progress),
        });
        switchTab(end ? 'archive' : 'book');
      } else {
        const next = {
          ...current, charId: id, title: value.title.trim(), kind: value.kind,
          description: value.description?.trim() || undefined, date: value.date || undefined,
          plannedTime: value.plannedTime || undefined, cover: value.cover, color: value.color,
          id: value.id || 'agreement-' + crypto.randomUUID(), createdAt: value.createdAt || now, updatedAt: now,
        };
        await DB.saveAgreement(next);
        if (!value.id) {
          switchTab('book');
          if (next.kind === 'schedule' && next.date !== today) setFilter('schedule');
        } else if (filter !== 'all' && filter !== next.kind) setFilter('all');
      }
      setPanel(null);
      window.dispatchEvent(new CustomEvent(changedEvent, { detail: { charId: id } }));
      addToast(action === 'remove' ? '已删除' : action === 'save' ? '已写进手帐' :
        current.status === 'active' ? '已收进回忆收藏册' : '已恢复进行', 'success');
    } catch {
      addToast('手帐没有保存成功，请再试一次', 'error');
    } finally { setBusy(false); }
  };

  const active = (list || []).filter(row => row.status === 'active');
  const plans = active.filter(row => row.kind === 'plan');
  const schedules = active.filter(row => row.kind === 'schedule')
    .sort((a, b) => (a.plannedTime || '99:99').padStart(5, '0').localeCompare((b.plannedTime || '99:99').padStart(5, '0')));
  const archived = (list || []).filter(row => row.status !== 'active')
    .sort((a, b) => (b.completedAt || b.updatedAt) - (a.completedAt || a.updatedAt));
  const picker = <CharacterPicker character={character} characters={characters} onChange={onChange} />;
  const heading = filter === 'all' ? '计划' : filter === 'schedule' ? '全部日程' : '长期计划';
  return <div className="plan-app">
    <header className="plan-top">
      <button className="plan-icon" aria-label="返回" onClick={() => filter === 'all' ? closeApp() : setFilter('all')}>
        <CaretLeft size={23} weight="bold" />
      </button>
      <h1>{heading}</h1>
      <button className="plan-icon plan-add" aria-label="新建计划" onClick={() =>
        setPanel({ type: 'edit', draft: emptyDraft(id, filter === 'schedule' ? 'schedule' : 'plan', today) })}>
        <Plus size={21} weight="bold" />
      </button>
    </header>
    <main className="plan-scroll overflow-y-auto" ref={main}>
      <div className="plan-page">
        {(tab !== 'book' || filter !== 'all') && <div className="plan-mini">{picker}</div>}
        {failed ? <button className="plan-soft" onClick={() => refresh(n => n + 1)}>重新打开手帐</button> :
          !list ? <p className="plan-empty">正在翻开手帐…</p> :
          tab === 'calendar' ? <PlanCalendar items={list} today={today} onOpen={open} /> :
          tab === 'archive' ? <Scrapbook items={archived} zone={zone} onOpen={open} /> :
          filter === 'schedule' ? schedules.length ? <Schedules items={schedules} today={today} onOpen={open} /> :
            <p className="plan-empty">还没有写下日程。</p> :
          filter === 'plan' ? plans.length ? plans.map(row => <PlanCard key={row.id} item={row} onOpen={open} />) :
            <p className="plan-empty">还没有长期计划。</p> :
          <Journal schedules={schedules} plans={plans} today={today} picker={picker} onOpen={open} onAll={setFilter} />}
      </div>
    </main>
    <nav className="plan-nav" aria-label="手帐导航">
      {tabs.map(([key, label, Icon]) => <button key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => switchTab(key)}>
        <span><Icon size={23} weight={tab === key ? 'duotone' : 'regular'} /></span>{label}
      </button>)}
    </nav>
    {item && <PlanSheet title={item.kind === 'plan' ? '计划详情' : '日程详情'} close={closePanel}>
      <Detail item={item} zone={zone} busy={busy} edit={() => setPanel({ type: 'edit', draft: item })}
        toggle={() => write('toggle', item)} remove={() => write('remove', item)} />
    </PlanSheet>}
    {panel?.type === 'edit' && <PlanSheet title={panel.draft.id ? '编辑计划' : '新建计划'} close={closePanel} editing>
      <Editor initial={panel.draft} busy={busy} onSave={value => write('save', value)} />
    </PlanSheet>}
  </div>;
}
