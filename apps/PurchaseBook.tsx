import React, { useMemo, useState } from 'react';
import { CaretDown, CaretRight, Heart, Plus, Receipt } from '@phosphor-icons/react';
import { useLocalDateKey } from '../hooks/useLocalDateKey';
import type { PurchaseApproval, PurchaseApprovalDecision } from '../utils/purchaseApproval';
import { monthSummary, reviewsOf, tallyReviews } from '../utils/purchaseTicket';
import { BunnyClerk } from './PurchaseArt';
import { dateKey, decisions, money, ReceiptRow } from './PurchaseReceipt';

export function PurchaseBook({ items, archive, start, history, open, running }: {
  items: PurchaseApproval[]; archive: boolean; start: () => void; history: () => void;
  open: (id: string) => void; running: string;
}) {
  const today = useLocalDateKey();
  const [role, setRole] = useState('');
  const [decision, setDecision] = useState<PurchaseApprovalDecision | ''>('');
  const [month, setMonth] = useState('');
  const [favorites, setFavorites] = useState(false);
  const [limit, setLimit] = useState(20);
  const { book, names, months } = useMemo(() => {
    const names = new Map<string, string>();
    const months = new Set([today.slice(0, 7)]);
    const book = items.map(ticket => {
      const rows = reviewsOf(ticket);
      months.add(dateKey(ticket).slice(0, 7));
      rows.forEach(r => { if (!names.has(r.characterId)) names.set(r.characterId, r.characterName); });
      return { ticket, rows };
    });
    return { book, names, months: Array.from(months).sort().reverse() };
  }, [items, today]);
  const filterRole = names.has(role) ? role : '';
  const filterMonth = archive && months.includes(month) ? month : '';
  const rowsByTicket = book
    .filter(({ticket}) => !filterMonth || dateKey(ticket).startsWith(filterMonth))
    .map(({ticket, rows}) => ({ ticket, rows: rows.filter(r =>
      (!filterRole || r.characterId === filterRole) && (!archive || !favorites || r.favorite)) }))
    .filter(({rows}) => rows.length);
  const totals = tallyReviews(rowsByTicket.flatMap(t => t.rows));
  const list = decision ? rowsByTicket.map(({ ticket, rows }) => ({
    ticket, rows: rows.filter(r => r.result?.decision === decision),
  })).filter(({rows}) => rows.length) : rowsByTicket;
  const current = filterMonth || today.slice(0, 7);
  const summary = archive && monthSummary(items, current, filterRole);
  return <>
    {!archive && <section className="hero">
      <BunnyClerk/>
      <b>兔兔盖章所</b><h2>又心动了呀？</h2>
      <button className="primary" onClick={() => running ? open(running) : start()}>
        <Plus size={18}/>{running ? '查看审批' : '发起审批'}</button>
    </section>}
    <div className="row filters">
      <label className="who"><span>{names.get(filterRole) || '全部审批人'}</span><CaretDown/>
        <select aria-label="按审批人筛选" value={filterRole} onChange={e => setRole(e.target.value)}>
          <option value="">全部审批人</option>
          {Array.from(names).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {archive ? <>
        <label className="who"><span>{filterMonth || '全部月份'}</span><CaretDown/>
          <select aria-label="按月份筛选" value={filterMonth} onChange={e => setMonth(e.target.value)}>
            <option value="">全部月份</option>
            {months.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
        <button aria-pressed={favorites} onClick={() => setFavorites(!favorites)}><Heart size={16} weight={favorites ? 'fill' : 'regular'}/>收藏</button>
      </> : <small>共 {rowsByTicket.length} 张小票</small>}
    </div>
    {summary && <section className="block summary">
      <div className="row"><h2>{Number(current.slice(-2))} 月心动账单</h2><small>{current.slice(0,4)} 年 · {summary.count} 笔申请</small></div>
      <div className="row">
        <span>申请金额<b>{money(summary.requested)}</b></span>
        <span>买了 {summary.bought} 笔<b>{money(summary.spent)}</b></span>
        <span>成功劝退<b>{summary.dissuaded} 笔</b></span>
      </div>
      <details><summary>月报怎么算？</summary>按申请月份和审批人统计，每张小票只算一笔。买了按实付计算，有人不建议且你标记没买才算劝退。筛选批注不影响月报。</details>
    </section>}
    <section className="tally" aria-label="按批注筛选">
      <button aria-pressed={!decision} onClick={() => setDecision('')}><span>全部小票</span><b>{rowsByTicket.length}</b></button>
      {(Object.keys(decisions) as PurchaseApprovalDecision[]).map(key =>
        <button key={key} className={key} aria-pressed={decision === key} onClick={() => setDecision(decision === key ? '' : key)}>
          <span>{key === 'conditional' ? '有条件' : decisions[key]}</span><b>{totals[key]}<small> 票</small></b></button>)}
    </section>
    <div className="row title">
      <h2><Receipt size={18}/>{archive ? favorites ? '收藏的批注' : '我的小票' : '最近的小票'}</h2>
      {archive ? <small>{list.length} 张</small> : <button onClick={history}>翻翻记录 <CaretRight/></button>}
    </div>
    {list.slice(0, archive ? limit : 5).map(({ticket, rows}) =>
      <ReceiptRow key={ticket.id} ticket={ticket} rows={rows} today={today} open={() => open(ticket.id)}/>)}
    {!list.length && <div className="empty"><Receipt size={28}/><p>{items.length ? '还没有符合条件的小票' : '第一张小票，留给哪件心头好？'}</p></div>}
    {archive && list.length > limit && <button className="soft full" onClick={() => setLimit(limit+20)}>再翻一页</button>}
  </>;
}
