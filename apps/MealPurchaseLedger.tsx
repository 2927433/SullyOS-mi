import React, { useEffect, useState } from 'react';
import { LockKey, Cat } from '@phosphor-icons/react';
import type { BankTransaction } from '../types';
import { useOS } from '../context/OSContext';
import { DB } from '../utils/db';
import { findLinked, ledgerKey, sameDayExpenses, type LinkChoice } from '../utils/bankLinks';
import './MealPurchaseLedger.css';

type Target = { source: 'meal' | 'purchase'; id?: string; date: string; paid?: number };

/** Price, privacy and match selection live outside shareable meal/receipt forms. */
export function useSourceLedger({ source, id, date, paid }: Target) {
  const { characters } = useOS();
  const [rows, setRows] = useState<BankTransaction[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [enabled, setEnabled] = useState(false);
  const [price, setPrice] = useState('');
  const [secret, setSecret] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [duplicate, setDuplicate] = useState('');
  const requested = !!id || enabled;
  useEffect(() => {
    if (!requested) return;
    let live = true;
    (async () => {
      const entries = await DB.getAllTransactions();
      if (!live) return;
      setRows(entries);
      const linked = id && findLinked(entries, source, id);
      if (linked) {
        setEnabled(true);
        setPrice(String(linked.amount));
        setHidden(linked.hiddenFrom || []);
        setSecret(!!linked.hiddenFrom?.length);
      }
    })().catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [id, source, attempt, requested]);

  const current = id && rows ? findLinked(rows, source, id) : undefined;
  const amount = paid ?? (/^\d{1,9}(\.\d{1,2})?$/.test(price.trim()) ? Number(price.trim()) : 0);
  const matches = !current && enabled && amount > 0 ? sameDayExpenses(rows || [], date, amount) : [];
  const selected = matches.find(row => row.id === duplicate);
  const reuse = selected && (selected.source || selected.id.startsWith('tx-life-'));
  function choice(): LinkChoice | undefined {
    if (!enabled && !current) return;
    if (!rows) throw new Error('请先读取存钱罐的记录。');
    if (enabled) {
      if (!(amount > 0)) throw new Error('请填写大于零的金额，最多两位小数。');
      if (secret && !hidden.length) throw new Error('选一下想瞒着谁。');
      if (matches.length && !selected && duplicate !== 'new') throw new Error('有同金额的记录，选一下是否另记一笔。');
    }
    return {
      amount, hiddenFrom: secret ? hidden : [], expected: ledgerKey(current),
      ...(!enabled ? { cancel: true as const } : {}), duplicate: matches.length ? duplicate : undefined,
    };
  }
  useEffect(() => { setDuplicate(''); }, [date, amount]);
  const pending = !rows && !failed && requested;
  const fields = <div className="source-ledger">
    <label>
      <Cat size={20} weight="duotone"/>
      {current ? '已同步到存钱罐' : '顺手记到存钱罐'}
      <input type="checkbox" checked={enabled} disabled={pending || (!!id && failed)}
        onChange={e => setEnabled(e.target.checked)}/>
    </label>
    {requested && failed && <button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>账本暂时打不开，点此重试</button>}
    {!enabled && current && <small>{current.linkedExisting ? '保存后解除关联，原账保留。' : '保存后会一并撤销这笔账。'}</small>}
    {enabled && <>
      {source === 'meal' && <label>花了多少钱
        <input aria-label="花了多少钱" inputMode="decimal" value={price} placeholder="¥ 0.00"
          maxLength={12} onChange={e => setPrice(e.target.value)}/>
      </label>}
      {!!matches.length && <>
        <small>这天有同金额的支出，是同一笔吗？</small>
        <select aria-label="核对已有账目" value={duplicate} onChange={e => setDuplicate(e.target.value)}>
          <option value="">请选择</option>
          {matches.map(m => <option key={m.id} value={m.id}>
            {m.source || m.id.startsWith('tx-life-') ? '沿用' : '关联'} · {m.note || m.category} ¥{m.amount}
          </option>)}
          <option value="new">这是另外一笔</option>
        </select>
        {selected && <small>{reuse ? '沿用已有账目，金额仍随原入口修改。' : '保留原备注，之后同步实付。'}已有隐藏设置保留。</small>}
      </>}
      {!!(characters.length || secret) && <label>
        <LockKey size={16}/>偷偷花钱
        <input type="checkbox" checked={secret} onChange={e => setSecret(e.target.checked)}/>
      </label>}
      {secret && <>
        <small>向勾选的 TA 隐藏这笔账。{source === 'meal' ? '餐点分享仍按吃咩设置。' : '已经参与的审批会保留。'}</small>
        <div>{characters.map(c => <label key={c.id}>
          <input type="checkbox" checked={hidden.includes(c.id)}
            onChange={e => setHidden(e.target.checked ? [...hidden, c.id] : hidden.filter(k => k !== c.id))}/>{c.name}
        </label>)}</div>
      </>}
    </>}
  </div>;
  return { fields, choice, pending, current, enabled, reuse };
}
