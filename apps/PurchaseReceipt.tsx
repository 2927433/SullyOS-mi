import React, { useState } from 'react';
import { Check, Heart, PaperPlaneTilt, PencilSimple, Trash, X } from '@phosphor-icons/react';
import type { CharacterProfile } from '../types';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import TokenImg from '../components/os/TokenImg';
import { getLocalDateKey } from '../utils/localDate';
import type { PurchaseApproval, PurchaseApprovalDecision, PurchaseReview } from '../utils/purchaseApproval';
import { reviewsOf, tallyReviews } from '../utils/purchaseTicket';
import { ProductArt } from './PurchaseArt';
import { useSourceLedger } from './MealPurchaseLedger';
import type { LinkChoice } from '../utils/bankLinks';

export const decisions = { approve: '同意', conditional: '有条件同意', reject: '不建议' };
const outcomes = { bought: '买了', thinking: '再想想', skipped: '没买' };
export const money = (n: number) => '¥' + n.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
export const dateKey = (ticket: PurchaseApproval) => getLocalDateKey(new Date(ticket.createdAt));

export function ReviewerAvatar({ character, name }: { character?: CharacterProfile; name: string }) {
  return <span className="avatar" aria-hidden="true">{character?.avatar
    ? <TokenImg value={character.avatar} alt=""/> : Array.from(name)[0]}</span>;
}

function Seal({ decision }: { decision: PurchaseApprovalDecision }) {
  return <span className={'seal ' + decision}>{decisions[decision]}</span>;
}

function Product({ ticket }: { ticket: PurchaseApproval }) {
  return <span className="pic">{ticket.images?.[0]
    ? <img src={ticket.images[0]} alt={ticket.item}/> : <ProductArt name={ticket.item}/>}</span>;
}

export function ReceiptRow({ ticket, rows, today, open }: {
  ticket: PurchaseApproval; rows: PurchaseReview[]; today: string; open: () => void;
}) {
  const first = rows.find(r => r.result) || rows[0];
  const count = rows.filter(r => r.result).length;
  const day = dateKey(ticket);
  return <button className="entry" onClick={open}>
    <Product ticket={ticket}/>
    <span className="info">
      <b>{ticket.item}</b>
      <span><strong>{money(ticket.price)}</strong>　{day === today ? '今天' : day.slice(5).replace('-', '/')}
        {ticket.outcome && ' · ' + outcomes[ticket.outcome]}</span>
      {first && <em>{first.favorite && '♥ '}{first.characterName} · {first.result?.comment || '等批注'}</em>}
    </span>
    {rows.length === 1 && first?.result ? <Seal decision={first.result.decision}/> :
      <span className="number">{count} / {rows.length}<small>{count < rows.length ? '待签' : '已签'}</small></span>}
  </button>;
}

type ReceiptProps = {
  ticket: PurchaseApproval; characters: CharacterProfile[]; busy: boolean; running: boolean;
  edit: (patch: Pick<PurchaseApproval, 'paidPrice' | 'outcome'>, link?: LinkChoice) => void; remove: () => void;
  favorite: (id: string) => void;
  retry: (id: string) => void; share: (id: string) => void; preview: (src: string) => void;
  apiLabel: string;
};

function ReceiptLedger({ ticket, busy, edit }: Pick<ReceiptProps, 'ticket' | 'busy' | 'edit'>) {
  const paid = ticket.paidPrice ?? ticket.price;
  const ledger = useSourceLedger({ source: 'purchase', id: ticket.id, paid,
    date: getLocalDateKey(new Date(ticket.boughtAt ?? ticket.updatedAt ?? ticket.createdAt)) });
  const [error, setError] = useState('');
  const save = () => {
    try {
      setError('');
      const link = ledger.choice();
      if (link) edit({}, link);
    } catch (e) { setError(e instanceof Error ? e.message : '请检查账目。'); }
  };
  return <>
    <div onChange={() => setError('')}>{ledger.fields}</div>
    {error && <p className="note" role="alert">{error}</p>}
    {(ledger.enabled || ledger.current) && <div className="decide">
      <button className="soft" disabled={busy || ledger.pending} onClick={save}>
        {!ledger.enabled ? '确认取消同步' : ledger.current ? '保存账目设置' :
          ledger.reuse ? '沿用已有账目' : '按实付记账 · ' + money(paid)}
      </button>
    </div>}
    {ledger.current && <small>改实付会同步更新。取消购买时，新账会撤销，关联的旧账保留。</small>}
  </>;
}

export function PurchaseReceipt({ ticket, busy, running, edit, remove, characters, share, retry, favorite, preview, apiLabel }: ReceiptProps) {
  const [confirm, setConfirm] = useState(false);
  const [paid, setPaid] = useState<string | null>(null);
  useLocalBackHandler(() => { setPaid(null); setConfirm(false); return true; }, 32, confirm || paid !== null);
  const rows = reviewsOf(ticket);
  const votes = tallyReviews(rows);
  const complete = rows.filter(r => r.result).length;
  const serial = ticket.createdAt.toString(36).slice(-6).toUpperCase();
  return <>
    <article className="receipt">
      <span className="ribbon"/>
      <div className="row"><span className="eyebrow">NO. {serial}</span><small>{dateKey(ticket).replaceAll('-', '.')} · 购物申请</small></div>
      <div className="heading">
        {ticket.images?.length ? <button aria-label="查看商品图" onClick={() => preview(ticket.images![0])}><Product ticket={ticket}/></button> : <Product ticket={ticket}/>}
        <div><h2>{ticket.item}</h2><strong>¥{ticket.price.toFixed(2)}</strong></div>
      </div>
      {ticket.images && ticket.images.length > 1 && <div className="photos">{ticket.images.slice(1).map((src, i) =>
        <button key={i} onClick={() => preview(src)}><img src={src} alt={'商品图 ' + (i+2)}/></button>)}</div>}
      <div className="dash"/>
      <small>我的心动理由</small><p className="motive">{ticket.reason}</p>
      {ticket.alternative && <p className="note">备选　{ticket.alternative}</p>}
      {rows.length > 1 && <div className="votes">
        <b>已签 {complete} / {rows.length}</b>
        <span>同意 {votes.approve}　有条件 {votes.conditional}　不建议 {votes.reject}</span>
      </div>}
      {rows.map(r => {
        const char = characters.find(c => c.id === r.characterId);
        const result = r.result;
        const name = r.characterName;
        return <section key={r.characterId}>
          <div className="dash"/>
          <div className="judge">
            <ReviewerAvatar character={char} name={name}/>
            <div><strong>{name} 的批注</strong><small>{result ? '推荐分　' + result.score + ' / 100' : running && r.status === 'pending' ? '等 TA 盖章…' : r.error || '尚未收到批注'}</small></div>
            {result && <Seal decision={result.decision}/>}
          </div>
          {result ? <>
            <div className="words">{result.comment}</div>
            {(result.reason || result.alternative) && <details>
              <summary>看看 TA 的理由和建议</summary>
              {result.reason && <p>{result.reason}</p>}
              {result.alternative && <p>备选　{result.alternative}</p>}
            </details>}
            <div className="row actions">
              <button aria-label={r.favorite ? '取消收藏批注' : '收藏批注'} aria-pressed={!!r.favorite} disabled={busy} onClick={() => favorite(r.characterId)}>
                <Heart size={18} weight={r.favorite ? 'fill' : 'regular'}/>{r.favorite ? '已收藏' : '收藏'}</button>
              <button className="primary" disabled={busy || !char} onClick={() => share(r.characterId)}>
                <PaperPlaneTilt size={16}/>{!char ? '角色已移除' : r.sharedMessageId ? '打开私聊' : '发送到私聊'}</button>
            </div>
          </> : !running && <div className="row retry">
            <small>{char ? apiLabel : '角色已移除'}</small>
            {char && <button className="soft" disabled={busy} onClick={() => retry(r.characterId)}>只重试 TA · 1 次</button>}
          </div>}
        </section>;
      })}
      <div className="closing">后来呢？</div>
      <div className="decide">{(Object.keys(outcomes) as (keyof typeof outcomes)[]).map(key =>
        <button key={key} disabled={busy} aria-pressed={ticket.outcome === key}
          onClick={() => { setPaid(null); edit({ outcome: ticket.outcome === key ? undefined : key }); }}>{outcomes[key]}</button>)}</div>
      {ticket.outcome === 'bought' && (paid === null
        ? <button className="note" disabled={busy} onClick={() => setPaid(String(ticket.paidPrice ?? ticket.price))}>
          实付 {money(ticket.paidPrice ?? ticket.price)} <PencilSimple/></button>
        : <div className="row paid">
          <input aria-label="实际支付金额" inputMode="decimal" maxLength={12} value={paid} onChange={e => setPaid(e.target.value)}/>
          <button aria-label="保存实付" disabled={busy || !/^\d+(\.\d{1,2})?$/.test(paid)}
            onClick={() => { edit({ paidPrice: Number(paid) }); setPaid(null); }}><Check size={20}/></button>
          <button aria-label="取消" onClick={() => setPaid(null)}><X size={20}/></button>
        </div>)}
      {ticket.outcome === 'bought' && paid === null && (ticket.paidPrice ?? ticket.price) > 0 &&
        <ReceiptLedger key={ticket.updatedAt} ticket={ticket} busy={busy} edit={edit}/>}
    </article>
    {confirm ? <div className="block">
      <b>删除这张小票和上面的所有批注？</b>
      <p className="note">已发送的私聊卡片会保留。{ticket.outcome === 'bought' && '由这张小票新记的账会撤销，关联的旧账保留。'}</p>
      <div className="decide"><button onClick={() => setConfirm(false)}>取消</button><button disabled={busy} className="danger" onClick={remove}>确认删除</button></div>
    </div> : <button className="erase" disabled={busy} onClick={() => setConfirm(true)}><Trash size={15}/>删除小票</button>}
  </>;
}
