import React, { useMemo, useState } from 'react';
import { Camera, CaretDown, Check, Eye, Heart, Images, Trash } from '@phosphor-icons/react';
import TokenImg from '../components/os/TokenImg';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { canDelete, isFavorite, isShared, replayKey, type MonitorSnapshot } from '../utils/monitorReplay';
import { groupFrames, type AlbumFilter, type Frame } from '../utils/monitorAlbum';
import { cleanMonitorText } from '../utils/monitorText';
import { addLocalDays } from '../utils/localDate';

export type EditAlbum = (items: MonitorSnapshot[], action: 'delete' | 'favorite' | 'unfavorite') => boolean;

function dayTitle(key: string, today: string) {
  const prefix = key === today ? '今天 · ' : key === addLocalDays(today, -1) ? '昨天 · ' : '';
  return prefix + (key.slice(0, 4) === today.slice(0, 4) ? '' : key.slice(0, 4) + '年')
    + Number(key.slice(5, 7)) + '月' + Number(key.slice(8)) + '日';
}

function HeartButton({ item, edit }: { item: MonitorSnapshot; edit: EditAlbum }) {
  const saved = isFavorite(item);
  return <button type="button" className="mon-star" aria-pressed={saved} aria-label={saved ? '取消收藏' : '收藏'}
    onClick={() => edit([item], saved ? 'unfavorite' : 'favorite')}>
    <Heart size={19} weight={saved ? 'fill' : 'bold'}/>
  </button>;
}

export function MonitorPhoto({ frame, onClick, preview = false }: {
  frame: Frame; onClick: () => void; preview?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return <button className="mon-photo" onClick={onClick} aria-label={preview ? '查看监控抓拍大图' : '查看' + frame.name + ' ' + frame.time + '回放'}>
    {frame.image && !failed ? <TokenImg value={frame.image} alt={frame.name + '抓拍'} onError={() => setFailed(true)}/>
      : <span className="mon-missing"><Camera size={24}/>图片已不可用</span>}
    <span className="mon-focus" aria-hidden="true"><i/><i/><i/><i/></span>
    <span className="mon-stamp"><i/>{preview && frame.date.replaceAll('-', '.') + ' '}{frame.time}</span>
  </button>;
}

export function MonitorCard({ frame, edit, share, expand, sending, pending = false }: {
  frame: Frame; edit: EditAlbum; share: () => void; expand: () => void; sending: boolean; pending?: boolean;
}) {
  const { item, name, detected } = frame;
  return <article className="mon-card">
    <div className="mon-image">
      <MonitorPhoto frame={frame} onClick={expand} preview/>
      {!pending && <HeartButton item={item} edit={edit}/>}
    </div>
    <div className="mon-caption">
      <h3><span>{name}</span>{detected && <small><Eye size={15}/>TA 察觉了</small>}</h3>
      <p>{cleanMonitorText(item.metadata.monitor.description || item.content)}</p>
      {!pending && <div className="mon-actions">
        {canDelete(item) && <button className="mon-delete" disabled={sending} onClick={() => edit([item], 'delete')}><Trash size={16}/>删除</button>}
        <button className="mon-soft" onClick={share} disabled={sending}>{isShared(item) ? '打开私聊' : '发送到聊天'}</button>
      </div>}
    </div>
  </article>;
}

const tabs = [['all', '全部', Images], ['favorites', '收藏', Heart], ['detected', 'TA 察觉了', Eye]] as const;

export function MonitorAlbum({ frames, today, edit, open, initialRoom, capture }: {
  frames: Frame[]; today: string; edit: EditAlbum; open: (frame: Frame) => void; initialRoom: string; capture: () => void;
}) {
  const [filter, setFilter] = useState<AlbumFilter>('all');
  const [room, setRoom] = useState(initialRoom);
  const [day, setDay] = useState('');
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const [limit, setLimit] = useState(36);
  const rooms = useMemo(() => Array.from(new Set(frames.map(f => f.name))), [frames]);
  const days = useMemo(() => Array.from(new Set(frames.map(f => f.date))), [frames]);
  const activeRoom = rooms.includes(room) ? room : '';
  const activeDay = days.includes(day) ? day : '';
  const groups = useMemo(() => groupFrames(frames, filter, activeRoom, activeDay), [frames, filter, activeRoom, activeDay]);
  const visible = groups.flatMap(([, rows]) => rows.map(f => f.item));
  // Limit mounted TokenImg instances, not the scope of filtering or "select all".
  let remaining = limit;
  const page = groups.flatMap(([date, rows]) => {
    if (remaining <= 0) return [];
    const shown = rows.slice(0, remaining);
    remaining -= shown.length;
    return [{ date, shown, total: rows.length }];
  });
  const selected = visible.filter(item => selection?.has(replayKey(item)));
  const allStarred = selected.length > 0 && selected.every(isFavorite);
  const deletable = selected.filter(canDelete);
  const change = (action: 'delete' | 'favorite' | 'unfavorite') => {
    if (edit(selected, action)) setSelection(null);
  };
  useLocalBackHandler(() => { setSelection(null); return true; }, 25, !!selection);

  if (!frames.length) return <div className="mon-empty"><Images size={34}/><b>还没有回放</b>
    <p>保留的画面会按日期收在这里。</p><button className="mon-soft" onClick={capture}>去看看 TA</button></div>;
  return <>
    <div className="mon-row mon-album-top"><h2><Images/>回放相册</h2>
      <button disabled={!selection && !visible.length} onClick={() => setSelection(selection ? null : new Set())}>{selection ? '取消' : '批量管理'}</button>
    </div>
    {!selection ? <>
      <div className="mon-filters">{tabs.map(([key, label, Icon]) =>
        <button key={key} aria-pressed={filter === key} onClick={() => { setLimit(36); setFilter(key); }}><Icon size={16}/>{label}</button>)}</div>
      <div className="mon-filter-line">
        <label className="mon-select"><select aria-label="筛选房间" value={activeRoom} onChange={e => { setLimit(36); setRoom(e.target.value); }}>
          <option value="">所有房间</option>{rooms.map(name => <option key={name}>{name}</option>)}
        </select><CaretDown/></label>
        <label className="mon-select"><select aria-label="筛选日期" value={activeDay} onChange={e => { setLimit(36); setDay(e.target.value); }}>
          <option value="">全部日期</option>{days.map(key => <option value={key} key={key}>{dayTitle(key, today)}</option>)}
        </select><CaretDown/></label>
      </div>
    </> : <div className="mon-selection">
      <div className="mon-row"><b>已选 {selected.length} / {visible.length}</b>
        <button onClick={() => setSelection(new Set(selected.length === visible.length ? [] : visible.map(replayKey)))}>
          {selected.length === visible.length ? '取消全选' : '全选'}
        </button>
      </div>
      <div className="mon-batch">
        <button disabled={!selected.length} onClick={() => change(allStarred ? 'unfavorite' : 'favorite')}><Heart size={17}/>{allStarred ? '取消收藏' : '收藏'}</button>
        <button disabled={!deletable.length} onClick={() => change('delete')}><Trash size={17}/>删除 {deletable.length || ''}</button>
      </div>
      <small>删除时跳过已收藏、已发到私聊的画面。</small>
    </div>}
    {!groups.length && <div className="mon-empty"><Heart size={30}/><p>这里还没有这样的画面。</p>
      <button className="mon-soft" onClick={() => { setFilter('all'); setRoom(''); setDay(''); }}>查看全部</button></div>}
    {page.map(({date, shown, total}) => <section className="mon-day" key={date}>
      <h3>{dayTitle(date, today)}<small>{total} 张</small></h3>
      <div className="mon-grid">{shown.map(frame => {
        const { item } = frame;
        const key = replayKey(item);
        const checked = !!selection?.has(key);
        const toggle = () => {
          if (!selection) { open(frame); return; }
          const next = new Set(selection);
          if (checked) next.delete(key); else next.add(key);
          setSelection(next);
        };
        return <article key={key} className="mon-thumb" data-selected={checked}>
          <MonitorPhoto frame={frame} onClick={toggle}/>
          {!selection && <HeartButton edit={edit} item={item}/>}
          {selection && <span className="mon-check">{checked ? <Check size={17} weight="bold"/> : null}</span>}
          <button className="mon-thumb-title" aria-pressed={selection ? checked : undefined} onClick={toggle}>
            <b>{frame.name}</b>{frame.detected && <Eye size={16} aria-label="TA 察觉了"/>}
          </button>
        </article>;
      })}</div>
    </section>)}
    {limit < visible.length && <button className="mon-soft mon-more" onClick={() => setLimit(limit + 36)}>更多回放 · 还有 {visible.length - limit} 张</button>}
  </>;
}
