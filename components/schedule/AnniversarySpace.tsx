import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Camera, CaretRight, EnvelopeSimple, Heart, MagnifyingGlass, PencilSimple, Trash, X } from '@phosphor-icons/react';
import type { Anniversary, CharacterProfile } from '../../types';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import { DB } from '../../utils/db';
import { fitEditorViewport } from '../../utils/fitEditorViewport';
import { getCalendarDayDifference, parseLocalDateKey } from '../../utils/localDate';
import {
  ANNIVERSARY_KINDS, anniversaryDayLabel, anniversaryOccurrence, inferAnniversaryKind, notifyAnniversaryChanged,
} from '../../utils/sharedAnniversaries';
import './anniversarySpace.css';

interface Props {
  characters: CharacterProfile[];
  entries: Anniversary[];
  selectedId: string;
  onSelect: (id: string) => void;
  today: string;
  adding: boolean;
  onCloseAdd: () => void;
  onChanged: () => void;
  onError: (message: string) => void;
  onThought: (entry: Anniversary) => void;
  onMutated?: (before: Anniversary | null, after: Anniversary | null) => void;
  pendingId?: string;
  letterError?: {id: string; message: string};
  jumpId?: string;
  onJumped?: () => void;
}

const categoryOf = (entry: Anniversary) => entry.category || inferAnniversaryKind(entry.title) || 'other';
const kindOptions = Object.entries(ANNIVERSARY_KINDS).map(([id, name]) => <option key={id} value={id}>{name}</option>);
const sourceOf = (entry: Anniversary) => entry.source === 'character' ? 'TA 记下的' : entry.source === 'user' ? '你记下的' : '原有记录';

function nextDay(entry: Anniversary, today: string) {
  if (!parseLocalDateKey(entry.date)) return '';
  const date = anniversaryOccurrence(entry, today);
  const days = getCalendarDayDifference(today, date);
  if (days === null || days < 0) return '';
  const years = Number(date.slice(0, 4)) - Number(entry.date.slice(0, 4));
  if (categoryOf(entry) === 'birthday') return days === 0 ? '今天过生日' : '离生日还有 ' + days + ' 天';
  if (years === 0) return days === 0 ? '就在今天' : '还有 ' + days + ' 天';
  return days === 0 ? '今天满 ' + years + ' 周年' : '距 ' + years + ' 周年还有 ' + days + ' 天';
}

function elapsed(entry: Anniversary, today: string) {
  const days = getCalendarDayDifference(entry.date, today);
  if (days !== null && days >= 0 && categoryOf(entry) === 'relationship') return '在一起的第 ' + (days + 1) + ' 天';
  return anniversaryDayLabel(entry, today);
}

async function readCover(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw Error('请选择相册里的照片');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const scale = Math.min(1, 800 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx || !width || !height) throw Error();
    ctx.fillStyle = '#fffaf2';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const cover = canvas.toDataURL('image/jpeg', .8);
    if (!cover.startsWith('data:image/jpeg;base64,')) throw Error();
    return cover;
  } catch {
    throw Error('这张照片没能贴上，请换一张试试');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Keepsake({ entry }: { entry: Anniversary }) {
  const kind = categoryOf(entry);
  if (kind === 'relationship' || kind === 'birthday') {
    return <svg aria-hidden="true" viewBox="0 0 120 92" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <rect width="120" height="92" fill="#f6deda"/>
      <path d="M0 63q29 5 55 0t65 0v29H0Z" fill="#fff0dc"/>
      <circle cx="60" cy="45" r="37" fill="#fff8ea"/>
      <ellipse cx="60" cy="72" rx="33" ry="6" fill="#ebc2b8"/>
      <g stroke="#97635b" strokeWidth="2">
        <path d="M32 43v23c0 10 56 10 56 0V43Z" fill="#fcc78c"/>
        <path d="M32 55q28 8 56 0v7q-28 8-56 0Z" fill="#ed9594" stroke="none"/>
        <path d="M32 41c0-12 56-12 56 0v11q-7 5-11-3q-4 14-12 6q-5-8-9-1q-10 10-13-2q-13 7-11-11Z" fill="#fffdf5"/>
        <path d="M60 40q-21-13-9-19q6-2 9 3q8-9 13 0q2 6-13 16Z" fill="#ec9498"/>
      </g>
      <path d="M51 27q1-4 5-3" stroke="#fff9f0" strokeWidth="2"/>
      <path fill="#e9b863" d="m25 20 2 6 5 2-5 2-2 6-2-6-5-2 5-2Zm70 28 2 6 5 2-5 2-2 6-2-6-5-2 5-2Z"/>
      <g fill="#c48b95"><circle cx="82" cy="21" r="2"/><circle cx="20" cy="55" r="1.7"/><circle cx="93" cy="13" r="1.5"/></g>
    </svg>;
  }
  if (kind === 'promise' || kind === 'milestone') {
    return <svg aria-hidden="true" viewBox="0 0 120 92" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <rect width="120" height="92" fill="#d8e6df"/>
      <path d="M0 71q35-15 64-5t56-17v43H0Z" fill="#b3cfc5"/>
      <g transform="rotate(-9 60 48)" stroke="#846750" strokeWidth="2">
        <path d="M23 32 60 9l37 23v41H23Z" fill="#ebbf85"/>
        <path d="M32 61V19h56v42Z" fill="#fffdf1"/>
        <path d="M45 29h27M40 36h40M42 43h15" stroke="#bd9f8e"/>
        <path d="m23 32 37 25 37-25v41H23Z" fill="#ffdfaa"/>
        <path d="m23 73 37-23 37 23Z" fill="#ffedc6"/>
        <circle cx="60" cy="53" r="10" fill="#c2898c"/>
        <path d="M60 58q-10-7-5-9q4-1 5 1q3-4 6 0q1 3-6 8Z" fill="#ffe2ce" stroke="none"/>
      </g>
      <path d="m15 15 2 6 5 2-5 2-2 6-2-6-5-2 5-2Zm91 43 2 6 5 2-5 2-2 6-2-6-5-2 5-2Z" fill="#fffef0"/>
    </svg>;
  }
  return <svg aria-hidden="true" viewBox="0 0 120 92">
    <rect width="120" height="92" fill="#dbd9ef"/>
    <path d="M0 34h120v58H0z" fill="#f9dcd5"/>
    <circle cx="80" cy="36" r="18" fill="#fff7d9"/>
    <path d="M0 44Q28 23 66 54T120 44V92H0Z" fill="#b3afcf"/>
    <path d="M0 68Q24 75 64 56T120 59V92H0Z" fill="#8e87b1"/>
    <path d="M0 73Q34 56 91 73T120 81V92H0Z" fill="#736c96"/>
    <path fill="#fffaf0" d="m20 11 1.8 6.2L27 19l-5.2 1.8L20 27l-1.8-6.2L13 19l5.2-1.8Zm80 45 1.3 4.8L106 62l-4.7 1.3L100 68l-1.3-4.7L94 62l4.7-1.2Z"/>
    <g fill="#fff9e8"><circle cx="49" cy="10" r="1.5"/><circle cx="110" cy="20" r="1.5"/><circle cx="67" cy="74" r="2"/><circle cx="74" cy="81" r="1.7"/></g>
  </svg>;
}

function Snapshot({ entry, large = false }: { entry: Anniversary; large?: boolean }) {
  return <span className={'tp-ann-photo' + (large ? ' tp-ann-large' : '')}>
    {entry.cover?.startsWith('data:image/jpeg;base64,')
      ? <img src={entry.cover} alt="纪念日照片" loading={large ? 'eager' : 'lazy'}/>
      : <Keepsake entry={entry}/>}
    <time>{entry.date.replaceAll('-', ' . ')}</time>
  </span>;
}

function AlbumSheet({ title, close, busy, error, children }: {
  title: string; close: () => void; busy: boolean; error: string; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const cleanup = fitEditorViewport(dialog, body.current!, 'tp-ann');
    return () => { cleanup(); dialog.close(); };
  }, []);
  return <dialog ref={ref} className="tp-ann-dialog" aria-label={title}
    onCancel={e => { e.preventDefault(); close(); }}>
    <div className="tp-ann-head"><h3>{title}</h3>
      <button aria-label="关闭纪念日" disabled={busy} onClick={close}><X size={19}/></button>
    </div>
    {error && <p role="alert" className="tp-ann-error">{error}</p>}
    <div ref={body} className="tp-ann-body">{children}</div>
  </dialog>;
}

function newEntry(charId: string, date: string): Anniversary {
  return { id: '', title: '', date, charId, note: '', category: 'other', repeatYearly: true };
}

export default function AnniversarySpace({
  characters, entries, selectedId, onSelect, today, adding, onCloseAdd, onChanged, onError,
  onThought, pendingId, jumpId, onJumped, onMutated, letterError,
}: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [openedId, setOpenedId] = useState('');
  const [draft, setDraft] = useState<Anniversary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(16);
  const fileInput = useRef<HTMLInputElement>(null);
  const owners = useMemo(() => {
    const list = characters.map(c => ({ id: c.id, name: c.name }));
    for (const e of entries) if (!list.some(c => c.id === (e.charId || ''))) {
      list.push({ id: e.charId || '', name: e.charId ? '已移除角色 · ' + e.charId.slice(-6) : '未关联的旧记录' });
    }
    return list;
  }, [characters, entries]);
  const owner = characters.find(c => c.id === selectedId);
  const own = entries.filter(e => (e.charId || '') === selectedId);
  const opened = own.find(e => e.id === openedId);
  const visible = own.filter(e => (category === 'all' || categoryOf(e) === category)
    && [e.title, e.note, e.date].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b) => b.date.localeCompare(a.date));
  const next = own.map(e => ({ entry: e, date: anniversaryOccurrence(e, today) }))
    .filter(e => e.date >= today && parseLocalDateKey(e.date)).sort((a,b) => a.date.localeCompare(b.date))[0];

  useEffect(() => {
    if (owners.length && !owners.some(c => c.id === selectedId)) onSelect(owners[0].id);
  }, [owners, selectedId, onSelect]);
  useLayoutEffect(() => {
    if (adding) {
      setOpenedId('');
      setError('');
      setDraft(newEntry(selectedId, today));
    }
  }, [adding]);
  useEffect(() => {
    if (jumpId && entries.some(e => e.id === jumpId && (e.charId || '') === selectedId)) {
      setOpenedId(jumpId);
      onJumped?.();
    }
  }, [jumpId, entries, selectedId, onJumped]);
  const close = () => {
    if (busy) return;
    setError('');
    if (draft) {
      setDraft(null);
      if (adding) onCloseAdd();
    } else setOpenedId('');
  };
  useLocalBackHandler(() => { close(); return true; }, 70, !!opened || !!draft);
  const resetFilters = () => { setCategory('all'); setQuery(''); setLimit(16); };
  const pickCover = async (file: File) => {
    setBusy(true);
    setError('');
    try {
      const cover = await readCover(file);
      setDraft(d => d && { ...d, cover });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!draft || busy) return;
    const title = draft.title.trim();
    if (!title || !parseLocalDateKey(draft.date)) { setError('请填写名称和有效日期'); return; }
    if (!characters.some(c => c.id === draft.charId)) { setError('请为这段回忆选择一位角色'); return; }
    if (draft.id && !opened) { setError('原记录已移除'); return; }
    const sameOwner = opened?.charId === draft.charId;
    const keepThought = sameOwner && opened?.date === draft.date && opened?.title === title;
    const record: Anniversary = {
      ...draft, id: draft.id || 'anni-' + crypto.randomUUID(), title,
      note: draft.note?.trim(), createdAt: draft.createdAt ?? Date.now(),
      source: sameOwner ? draft.source : 'user',
      aiThought: keepThought ? opened?.aiThought : undefined,
      lastThoughtGeneratedAt: keepThought ? opened?.lastThoughtGeneratedAt : undefined,
    };
    setBusy(true);
    try {
      await DB.saveAnniversary(record);
      setDraft(null);
      if (adding) onCloseAdd();
      if (selectedId !== record.charId) onSelect(record.charId);
      setOpenedId(record.id);
      setError('');
      resetFilters();
      onMutated?.(opened ?? null, record);
      notifyAnniversaryChanged();
      onChanged();
    } catch { setError('保存失败，草稿保留，请重试'); }
    finally { setBusy(false); }
  };
  const remove = async (entry: Anniversary) => {
    if (busy || !window.confirm('删除「' + entry.title + '」这条纪念记录？')) return;
    setBusy(true);
    try {
      await DB.deleteAnniversary(entry.id);
      setOpenedId('');
      onMutated?.(entry, null);
      notifyAnniversaryChanged();
      onChanged();
    } catch { onError('删除失败，原记录仍保留'); setError('删除失败，原记录仍保留'); }
    finally { setBusy(false); }
  };

  return <section className="tp-ann">
    <label className="tp-ann-owner">和谁的纪念册
      <select aria-label="纪念手账角色" value={selectedId} disabled={!owners.length}
        onChange={e => { onSelect(e.target.value); setOpenedId(''); resetFilters(); }}>
        {!owners.length && <option value="">暂无角色</option>}
        {owners.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
    {!!next && !query && category === 'all' && <button className="tp-ann-next" onClick={() => setOpenedId(next.entry.id)}>
      <Heart size={19} weight="fill"/><span><small>下一次 · {next.date}</small><b>{next.entry.title}</b></span>
      <span>{nextDay(next.entry, today)}</span>
    </button>}
    <div className="tp-ann-filters">
      <label><MagnifyingGlass size={17}/><input type="search" aria-label="搜索纪念日" placeholder="名称、日期或故事"
        value={query} onChange={e => { setQuery(e.target.value); setLimit(16); }}/></label>
      <select aria-label="纪念日分类" value={category} onChange={e => { setCategory(e.target.value); setLimit(16); }}>
        <option value="all">全部分类</option>{kindOptions}
      </select>
    </div>
    <small>珍藏了 {own.length} 个日子</small>
    {visible.slice(0, limit).map(entry =>
      <button className="tp-ann-record" onClick={() => setOpenedId(entry.id)} key={entry.id}>
        <Snapshot entry={entry}/>
        <span className="tp-ann-info">
          <small>{ANNIVERSARY_KINDS[categoryOf(entry)]} · {sourceOf(entry)}</small>
          <strong>{entry.title}</strong>
          <span>{elapsed(entry, today)}</span>
          {entry.aiThought && <small className="tp-ann-written"><EnvelopeSimple size={15}/>有一封寄语</small>}
        </span>
        <CaretRight size={16}/>
      </button>)}
    {visible.length > limit && <button className="tp-ann-soft" onClick={() => setLimit(n => n + 16)}>再翻一页</button>}
    {!visible.length && <div className="tp-ann-empty">
      <Camera size={35} weight="duotone"/>
      {query || category !== 'all' ? '这页没找到相符的回忆。' : '还没有照片，点 ＋ 记下你们的第一个日子。'}
    </div>}
    {draft ? <AlbumSheet key="edit" title={draft.id ? '编辑纪念日' : '添加纪念日'} close={close} busy={busy} error={error}>
      <fieldset disabled={busy} className="tp-ann-editor">
        <div className="tp-ann-upload">
          <Snapshot entry={draft}/>
          <div>
            <input type="file" accept="image/*" aria-label="上传纪念日照片" ref={fileInput} hidden
              onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void pickCover(file); }}/>
            <button className="tp-ann-soft" onClick={() => fileInput.current?.click()}>
              <Camera size={18}/>{draft.cover ? '更换照片' : '贴上照片'}
            </button>
            {draft.cover && <button onClick={() => setDraft({ ...draft, cover: undefined })}>移除照片</button>}
          </div>
        </div>
        <label>名称<input aria-label="纪念日名称" maxLength={100} value={draft.title}
          onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="我们确认关系的那一天"/></label>
        <label>原事件日期<input aria-label="纪念日日期" type="date" value={draft.date}
          onChange={e => setDraft({ ...draft, date: e.target.value })}/></label>
        <label>所属角色<select aria-label="所属角色" value={draft.charId} onChange={e => setDraft({ ...draft, charId: e.target.value })}>
          <option value="" disabled>请选择角色</option>
          {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        <label>分类<select aria-label="编辑纪念日分类" value={draft.category}
          onChange={e => setDraft({ ...draft, category: e.target.value as Anniversary['category'] })}>{kindOptions}</select></label>
        <label>那一天的故事<textarea aria-label="纪念日备注" rows={4} maxLength={2000} value={draft.note || ''}
          onChange={e => setDraft({ ...draft, note: e.target.value })} placeholder="那天的风、TA 的表情，还有一句没说完的话……"/></label>
        <label className="tp-ann-repeat"><input type="checkbox" checked={!!draft.repeatYearly}
          onChange={e => setDraft({ ...draft, repeatYearly: e.target.checked })}/>每年纪念这一天</label>
        {draft.repeatYearly && draft.date.endsWith('02-29') && <small>非闰年在 2 月 28 日纪念，原日期不变。</small>}
        <button className="tp-ann-primary" onClick={save}>{busy ? '稍等…' : '保存这一天'}</button>
      </fieldset>
    </AlbumSheet> : opened && <AlbumSheet key="read" title="那一天的故事" close={close} busy={busy} error={error}>
      <article className="tp-ann-detail">
        <Snapshot entry={opened} large/>
        <small>{ANNIVERSARY_KINDS[categoryOf(opened)]} · {sourceOf(opened)}</small>
        <h3>{opened.title}</h3>
        <b>{elapsed(opened, today)}</b>
        {opened.repeatYearly && parseLocalDateKey(opened.date) && <small>
          每年纪念 · {anniversaryOccurrence(opened, today)}{opened.date < today && ' · ' + nextDay(opened, today)}
        </small>}
        {opened.note && <p>{opened.note}</p>}
        <div className="tp-ann-letter">
          <h4><EnvelopeSimple size={18}/>{owner ? owner.name : 'TA'} 的寄语</h4>
          {opened.aiThought && <p>{opened.aiThought}</p>}
          {letterError?.id===opened.id && <p role="alert" className="tp-ann-error">{letterError.message}</p>}
          {owner && parseLocalDateKey(opened.date) && <button disabled={!!pendingId} onClick={() => onThought(opened)}>
            {pendingId === opened.id ? '落笔中…' : opened.aiThought ? '再写一封' : '请 TA 写一句'}
          </button>}
        </div>
        <div className="tp-ann-actions">
          <button disabled={busy || pendingId === opened.id} onClick={() => setDraft({ ...opened, category: categoryOf(opened) })}>
            <PencilSimple size={17}/>编辑与补充
          </button>
          <button disabled={busy} onClick={() => remove(opened)}><Trash size={17}/>删除</button>
        </div>
      </article>
    </AlbumSheet>}
  </section>;
}
