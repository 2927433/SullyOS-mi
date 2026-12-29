import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Heart, IceCream, Images, Leaf, OrangeSlice, X } from '@phosphor-icons/react';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { loadMeals, reclassifySnacks, type Meal } from '../utils/meals';
import './MealReclassify.css';

const targets = { 甜品: IceCream, 水果: OrangeSlice, 轻食: Leaf };
type Target = keyof typeof targets;
type Review = { meals: Meal[]; target: Target };

function Confirm({ review, busy, cancel, confirm }: {
  review: Review; busy: boolean; cancel: () => void; confirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useLocalBackHandler(() => { if (!busy) cancel(); return true; }, 60);

  return <dialog ref={ref} className="meal-dialog" aria-label="确认更改分类"
    onCancel={e => { e.preventDefault(); if (!busy) cancel(); }}>
    <div className="meal-dialog-head"><h2>把这 {review.meals.length} 条零食改为「{review.target}」？</h2></div>
    <div className="meal-dialog-body meal-stack">
      <p>只更改分类，原来的时间、备注、照片和收藏都会保留。</p>
      <div className="meal-two">
        <button disabled={busy} onClick={cancel}>再看看</button>
        <button disabled={busy} className="meal-primary" onClick={confirm}>{busy ? '整理中…' : '确认更改'}</button>
      </div>
    </div>
  </dialog>;
}

export default function MealReclassify() {
  const [snacks, setSnacks] = useState<Meal[]>();
  const [refresh, setRefresh] = useState(0);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('水果捞');
  const [target, setTarget] = useState<Target>('甜品');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();

  useEffect(() => {
    let active = true;
    setFailed(false);
    setSnacks(undefined);
    loadMeals(false).then(rows => {
      if (active) setSnacks(rows.filter(m => !m.charId && m.kind === '零食')
        .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time)));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [refresh]);

  const matches = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return snacks?.filter(m => m.food.toLowerCase().includes(keyword)) || [];
  }, [snacks, query]);
  const all = matches.length > 0 && selected.size === matches.length;

  function choose(ids: Set<string>) {
    setSelected(ids);
    setNotice(undefined);
  }

  function search(value: string) {
    setQuery(value);
    choose(new Set());
  }

  async function apply() {
    if (busy || !review) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const count = await reclassifySnacks(review.meals, review.target);
      const skipped = review.meals.length - count;
      setNotice({ text: '已将 ' + count + ' 条改为「' + review.target + '」' +
        (skipped ? '，另有 ' + skipped + ' 条记录已变化，已跳过。' : '。') });
      setSelected(new Set());
      setRefresh(n => n + 1);
    } catch {
      setNotice({ text: '这次没整理好，保留了你的勾选，可以再试一次。', error: true });
    } finally {
      setBusy(false);
      setReview(undefined);
    }
  }

  return <div className="meal-stack meal-reclassify">
    <section className="meal-paper meal-stack">
      <div>
        <label htmlFor="reclass-search">在我的零食里找</label>
        <div className="reclass-search">
          <input id="reclass-search" aria-label="搜索零食名称" placeholder="留空查看全部零食" value={query} onChange={e => search(e.target.value)}/>
          {query && <button type="button" aria-label="清空搜索" className="meal-icon" onClick={() => search('')}><X size={18}/></button>}
        </div>
      </div>
      <div className="meal-option">
        <h3>想归到哪一类？</h3>
        <div className="meal-kinds">
          {(Object.keys(targets) as Target[]).map(kind => {
            const Icon = targets[kind];
            return <button key={kind} aria-pressed={target === kind} onClick={() => setTarget(kind)}>
              <Icon weight="duotone" size={19}/>{kind}
            </button>;
          })}
        </div>
        <small>想放进月度水果篮，就选「水果」。</small>
      </div>
    </section>
    {(!notice || !!matches.length || failed) && <section className="meal-paper">
      {failed ? <div className="meal-row">
        <p role="alert">暂时读不到零食记录。</p>
        <button className="meal-link" onClick={() => setRefresh(n => n + 1)}>重新读取</button>
      </div> : !snacks ? <p role="status">正在翻食记…</p> : !matches.length
        ? <p>{!snacks.length ? '我的餐桌里没有待整理的零食。' : '没找到这样的零食，换个名字试试吧。'}</p>
        : <>
          <div className="meal-row">
            <h3>找到 {matches.length} 条零食</h3>
            <button className="meal-link" onClick={() => choose(new Set(all ? [] : matches.map(m => m.id)))}>
              {all ? '取消全选' : '全选'}
            </button>
          </div>
          {matches.map(m => <label className="meal-row reclass-row" key={m.id}>
            <input type="checkbox" checked={selected.has(m.id)} onChange={() => {
              const next = new Set(selected);
              if (next.has(m.id)) next.delete(m.id);
              else next.add(m.id);
              choose(next);
            }}/>
            <span>{m.food}<small>{m.date} · {m.time}</small>{m.note && <small>{m.note}</small>}</span>
            {m.photo && <Images aria-label="有照片" size={18}/>}
            {m.favorite && <Heart aria-label="已收藏" weight="fill" size={18}/>}
          </label>)}
        </>}
    </section>}
    {(notice || !!matches.length) && <div className="meal-stack reclass-action">
      {notice && <p className="meal-hint" role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      {!!matches.length && <button className="meal-primary" disabled={!selected.size || busy}
        onClick={() => setReview({ meals: matches.filter(m => selected.has(m.id)), target })}>
        {selected.size ? '将 ' + selected.size + ' 条改为「' + target + '」' : '勾选要整理的零食'}
      </button>}
    </div>}
    {review && <Confirm review={review} busy={busy} cancel={() => setReview(undefined)} confirm={apply}/>}
  </div>;
}
