import React, { useEffect, useRef, useState } from 'react';
import { Archive, CaretDown, Check, DownloadSimple, Heart, Images, Trash } from '@phosphor-icons/react';
import type { CharacterProfile } from '../types';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { useLocalDateKey } from '../hooks/useLocalDateKey';
import { resolveCharTimeZone } from '../utils/timezone';
import { addLocalDays } from '../utils/localDate';
import { MEAL_EVENT, MEAL_LIBRARY_EVENT } from '../utils/meals';
import {
  applyMealCleanup, formatMealBytes, getMealArchivePolicy, mealArchiveCutoff, mealStorageUsage,
  previewMealCleanup, runMealArchive, setMealArchivePolicy,
  type MealArchivePolicy, type MealCleanupAction, type MealCleanupPreview,
} from '../utils/mealStorage';
import { exportMeals } from '../utils/mealExport';
import './MealPantry.css';

type Usage = Awaited<ReturnType<typeof mealStorageUsage>>[number];
type Review = { preview: MealCleanupPreview; dateLabel: string } & (
  { policy: 'compress' | 'text' } | { action: MealCleanupAction }
);
const choices = { keep: '完整保留', compress: '压缩照片', text: '只留文字' } as const;

function CookieJar() {
  return <svg aria-hidden="true" className="meal-cookie-jar" viewBox="0 0 116 104" fill="none"
    stroke="#835134" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="57" cy="94" rx="41" ry="6" fill="#d78849" opacity=".24" stroke="none"/>
    <path d="M26 27h60v10q10 5 10 14v28q0 15-15 15H32q-15 0-15-15V51q0-10 9-14Z" fill="#fff8e3"/>
    <g fill="#f9c685">
      <circle cx="40" cy="62" r="16"/><circle cx="69" cy="57" r="15"/>
      <circle cx="76" cy="75" r="14"/><circle cx="44" cy="76" r="14"/>
    </g>
    <path d="M33 57h2m7-4 2 1m19-6h2m6 9h2m-43 14h2m50 1h2m-9 11h1M42 84h3" strokeWidth="4"/>
    <path d="M34 69q0-9 8-10c-1-5 4-9 10-8q5-8 11 0 10 0 9 8c9 1 11 15 2 18-1 7-7 9-12 6q-5 5-10 0-10 4-11-6-7-1-7-8Z" fill="#fffdf4"/>
    <path d="M48 66v2m18-2v2m-13 4q2 4 4 0 2 4 4 0"/>
    <path d="M44 72h2m22 0h2" stroke="#f09477" strokeWidth="3.5"/>
    <rect x="21" y="17" width="70" height="13" rx="6" fill="#dc7848"/>
    <path d="M26 24h43" stroke="#ffb581"/>
    <path d="M52 17V11a5 5 0 0 1 10 0v6" fill="#ee965b"/>
    <path d="M12 18v10m-5-5h10m86 23v9m-4-4h8" stroke="#cc8b44"/>
    <path d="M95 14c-9-6-1-13 3-8 5-6 13 1-3 8Z" fill="#e28a63" stroke="none"/>
  </svg>;
}

function Confirm({ review, name, busy, cancel, confirm }: {
  review: Review; name: string; busy: boolean; cancel: () => void; confirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useLocalBackHandler(() => { if (!busy) cancel(); return true; }, 60);

  const { preview, dateLabel } = review;
  const automatic = 'policy' in review;
  const remove = !automatic && review.action === 'records';
  const title = automatic ? '开启「' + choices[review.policy] + '」？' : remove ? '删除这些记录？' : '清理这些照片？';
  return <dialog className="meal-dialog meal-pantry-confirm" ref={ref} aria-label={title}
    onCancel={e => { e.preventDefault(); if (!busy) cancel(); }}>
    <div className="meal-dialog-head"><h2>{title}</h2></div>
    <div className="meal-dialog-body meal-stack">
      <div className="meal-hint">
        <strong>{name}</strong>
        <p>{dateLabel}</p>
        <h3>{automatic ? '目前有 ' : '共 '}{preview.count} 条记录 · {preview.photos} 张照片</h3>
        {(!automatic || review.policy === 'text') && <p>预计释放 {formatMealBytes(preview.bytes)}</p>}
      </div>
      <p>{automatic
        ? '开启后立即整理，今后满 90 天的照片也会' + (review.policy === 'compress' ? '压缩保存。' : '移除，只保留文字。')
        : remove ? '会删除所选记录和照片，已同步的账单仍留在存钱罐。' : '只移除照片，保留餐点和文字。'}
        {' '}此操作无法撤销，建议先导出。</p>
      <div className="pantry-protected"><Heart weight="fill" size={16}/>跳过 {preview.favorites} 条收藏，已发卡片不受影响</div>
      <div className="meal-two">
        <button disabled={busy} onClick={cancel}>取消</button>
        <button disabled={busy} className="meal-primary" onClick={confirm}>
          {busy ? '整理中…' : automatic ? '确认开启' : remove ? '确认删除' : '确认清理'}
        </button>
      </div>
    </div>
  </dialog>;
}

function Shelf({ owner, char, name, usage, characters, choose, refresh }: {
  owner: string; char?: CharacterProfile; name: string; usage?: Usage; characters: CharacterProfile[];
  choose: (id: string) => void; refresh: () => void;
}) {
  const today = useLocalDateKey(resolveCharTimeZone(char));
  const [policy, setPolicy] = useState(() => getMealArchivePolicy(owner));
  const [limited, setLimited] = useState(false);
  const [from, setFrom] = useState(() => addLocalDays(today, -29));
  const [to, setTo] = useState(today);
  const [action, setAction] = useState<MealCleanupAction>('photos');
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState<'preview' | 'apply' | 'export'>();
  const [notice, setNotice] = useState<{ place: 'policy' | 'range'; message: string; error?: boolean }>();
  const range = limited ? { owner, from, to } : { owner };
  const invalid = limited && (!from || !to || from > to || to > today);
  const noRows = !usage?.count;
  const disabled = !!busy || !!review;
  const change = () => setNotice(undefined);

  async function reviewPolicy(next: MealArchivePolicy) {
    if (disabled || next === policy) return;
    change();
    try {
      if (next === 'keep') {
        setMealArchivePolicy(owner, next);
        setPolicy(next);
        return;
      }
      setBusy('preview');
      const limit = mealArchiveCutoff(char);
      const preview = await previewMealCleanup({ owner, to: limit }, 'photos');
      setReview({ policy: next, preview, dateLabel: limit + ' 及更早' });
    } catch { setNotice({ place: 'policy', message: '暂时无法调整保存方式，请重试。', error: true }); }
    finally { setBusy(undefined); }
  }
  async function prepare() {
    if (invalid || disabled || noRows) return;
    change();
    setBusy('preview');
    try {
      const preview = await previewMealCleanup(range, action);
      if (!preview.count) {
        setNotice({ place: 'range', message: '这段时间没有可整理的' + (action === 'photos' ? '照片。' : '记录。')
          + (preview.favorites ? '已跳过 ' + preview.favorites + ' 条收藏。' : '') });
      } else {
        setReview({ action, preview, dateLabel: limited ? from + ' 至 ' + to : '全部日期' });
      }
    } catch { setNotice({ place: 'range', message: '预览失败，请重试。', error: true }); }
    finally { setBusy(undefined); }
  }
  async function confirm() {
    if (busy || !review) return;
    setBusy('apply');
    const place = 'policy' in review ? 'policy' : 'range';
    try {
      if ('policy' in review) {
        setMealArchivePolicy(owner, review.policy);
        setPolicy(review.policy);
        const count = await runMealArchive(characters, new Date(), owner, review.preview);
        setNotice({ place, message: '已开启「' + choices[review.policy] + '」' + (count ? '，本次整理了 ' + count + ' 条。' : '。') });
      } else {
        const count = await applyMealCleanup(review.preview);
        setNotice({ place, message: '已整理 ' + count + ' 条记录。收藏及预览后有更改的记录会跳过。' });
      }
    } catch {
      setNotice({ place, message: '整理未完成，请检查当前设置与记录。', error: true });
    } finally {
      setBusy(undefined);
      setReview(undefined);
      refresh();
    }
  }
  async function download() {
    if (invalid || disabled || noRows) return;
    change();
    setBusy('export');
    try {
      const { count, missing, cancelled } = await exportMeals(range, name);
      if (!cancelled) setNotice({ place: 'range', message: '已打包 ' + count + ' 条记录。'
        + (missing ? '有 ' + missing + ' 张照片未找到，已保留文字。' : '') });
    } catch (err) {
      setNotice({ place: 'range', message: err instanceof Error ? err.message : '导出失败，请重试。', error: true });
    } finally { setBusy(undefined); }
  }
  const feedback = (place: 'policy' | 'range') => notice?.place === place &&
    <p role={notice.error ? 'alert' : 'status'} className="meal-hint">{notice.message}</p>;

  return <>
    <section className="meal-paper meal-stack pantry-shelf">
      <label className="meal-picker">
        <select aria-label="整理哪张餐桌" value={owner} disabled={disabled} onChange={e => choose(e.target.value)}>
          <option value="">我的餐桌</option>
          {characters.map(c => <option key={c.id} value={c.id}>{c.name} 的餐桌</option>)}
        </select>
        <CaretDown weight="bold" size={16}/>
      </label>
      <div className="pantry-caption">
        <b>{formatMealBytes(usage?.bytes ?? 0)}</b>
        <small>{usage?.count ?? 0} 条 · {usage?.photos ?? 0} 张照片 · {usage?.favorites ?? 0} 条收藏</small>
      </div>
      <div className="pantry-rule">
        <h3><Archive size={20} weight="duotone"/>自动归档</h3>
        <p>30 天前的记录按月收好。照片满 90 天后，按这张餐桌的选择保存。</p>
        <div className="pantry-options" role="group" aria-label="满 90 天的照片">
          {(Object.keys(choices) as MealArchivePolicy[]).map(key => <button key={key} disabled={disabled}
            aria-pressed={policy === key} onClick={() => void reviewPolicy(key)}>{choices[key]}</button>)}
        </div>
        {feedback('policy')}
      </div>
    </section>

    <section className="meal-paper meal-stack pantry-batch">
      <div className="pantry-range-head">
        <h3>按日期整理</h3>
        <label className="meal-row"><small>指定日期</small>
          <input type="checkbox" role="switch" aria-label="指定日期" checked={limited} disabled={disabled}
            onChange={e => { setLimited(e.target.checked); change(); }} />
        </label>
      </div>
      {limited && <div className="meal-two pantry-dates">
        <label>从<input type="date" aria-label="开始日期" max={today} value={from} disabled={disabled}
          onChange={e => { setFrom(e.target.value); change(); }}/></label>
        <label>到<input type="date" aria-label="结束日期" max={today} min={from} value={to} disabled={disabled}
          onChange={e => { setTo(e.target.value); change(); }}/></label>
      </div>}
      {invalid && <p role="alert">请检查日期，结束日应在开始日与今天之间。</p>}
      <div className="pantry-scope">{name} · {limited ? '所选日期' : '全部日期'}</div>
      <button className="pantry-export" disabled={disabled || invalid || noRows} onClick={() => void download()}>
        <DownloadSimple size={18} weight="bold"/>{busy === 'export' ? '打包中…' : '导出记录与照片（含收藏）'}
      </button>
      <div className="pantry-actions" role="group" aria-label="整理内容">
        {(['photos', 'records'] as const).map(key => {
          const Icon = key === 'photos' ? Images : Trash;
          return <button key={key} aria-pressed={action === key} disabled={disabled || noRows}
            onClick={() => { setAction(key); change(); }}>
            <Icon size={20} weight="duotone"/>
            {key === 'photos' ? '只清照片' : '删除记录和照片'}
            {action === key && <Check size={16} weight="bold"/>}
          </button>;
        })}
      </div>
      <button className="meal-primary" disabled={disabled || invalid || noRows} onClick={() => void prepare()}>
        {busy === 'preview' ? '统计中…' : '预览清理范围'}
      </button>
      {feedback('range')}
      <small>占用含关联照片，预计释放量只计算吃咩独占的内容。已发到聊天的卡片会保留。</small>
    </section>
    {review && <Confirm review={review} name={name} busy={!!busy} cancel={() => setReview(undefined)}
      confirm={() => void confirm()} />}
  </>;
}

export default function MealPantry({ characters }: { characters: CharacterProfile[] }) {
  const [owner, setOwner] = useState('');
  const [data, setData] = useState<Usage[]>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    let alive = true;
    setError(false);
    mealStorageUsage().then(rows => { if (alive) setData(rows); }).catch(() => { if (alive) setError(true); });
    window.addEventListener(MEAL_EVENT, refresh);
    window.addEventListener(MEAL_LIBRARY_EVENT, refresh);
    return () => {
      alive = false;
      window.removeEventListener(MEAL_EVENT, refresh);
      window.removeEventListener(MEAL_LIBRARY_EVENT, refresh);
    };
  }, [revision]);

  if (error) return <div className="meal-paper meal-stack"><p role="alert">暂时没能统计餐桌占用。</p>
    <button className="meal-link" onClick={refresh}>重新统计</button></div>;
  if (!data) return <p className="meal-hint" role="status">小羊正在清点餐桌…</p>;
  const char = characters.find(c => c.id === owner);
  const selected = char?.id || '';
  const total = data.reduce((sum, row) => sum + row.bytes, 0);
  return <div className="meal-stack meal-pantry">
    <section className="meal-hero pantry-summary">
      <div>
        <p>餐桌总占用 · 约</p>
        <h2>{formatMealBytes(total)}</h2>
        <span className="pantry-protected"><Heart weight="fill" size={15}/>收藏始终保留</span>
      </div>
      <CookieJar/>
    </section>
    <Shelf key={selected} owner={selected} char={char} name={char ? char.name + ' 的餐桌' : '我的餐桌'}
      usage={data.find(row => row.owner === selected)} characters={characters} choose={setOwner} refresh={refresh}/>
  </div>;
}
