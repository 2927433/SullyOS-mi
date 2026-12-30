import React, { useRef, useState } from 'react';
import { ArrowUp, Basket, BowlFood, Car, Coffee, Coins, HeartStraight, House, LockKey, MusicNote, Plus, Receipt, Trash, ChatCircleDots, CaretRight } from '@phosphor-icons/react';
import type { BankConfig, BankTransaction, CharacterProfile } from '../../types';
import { BANK_MODES, looksLikeSameEntry, spentOn } from '../../utils/bankLedger';
import { addLocalDays, getLocalDateKey, parseLocalDateKey } from '../../utils/localDate';
import { formatMoney, roundMoney } from '../../utils/format';
import TokenImg from '../os/TokenImg';
import { BuddyPicker, PigSheet } from './PigKit';
import { SavingsKitten } from './SavingsKitten';

const icons = { 餐饮:BowlFood, 饮品:Coffee, 购物:Basket, 交通:Car, 娱乐:MusicNote, 居家:House, 健康:HeartStraight, 其他:Receipt };
const categories = Object.keys(icons);
const guess = (s:string) => {
  if (/奶茶|咖啡|饮料|可乐|果汁|拿铁|饮品|甘露|酸奶/.test(s)) return '饮品';
  if (/水果|捞|面|饭|餐|烧烤|西瓜|零食|奶油|蛋糕|火锅|外卖|菜|粥|汉堡|包子|鸡|小吃/.test(s)) return '餐饮';
  if (/公交|打车|地铁|机票|车费|加油/.test(s)) return '交通';
  if (/衣|包|鞋|谷子|耳机|手办|裙子|周边/.test(s)) return '购物';
  if (/电影|游戏|音乐|演唱会/.test(s)) return '娱乐';
  if (/房租|电费|水费/.test(s)) return '居家';
  if (/药|挂号|健身|医院/.test(s)) return '健康';
  return '其他';
};

type EditProps = {
  tx?: BankTransaction; draft?: string; characters:CharacterProfile[]; rows:BankTransaction[];
  onSave:(tx:BankTransaction)=>Promise<void>; onDelete:(tx:BankTransaction)=>Promise<void>; close:()=>void;
};
export function EntrySheet({tx, draft='', characters, rows, onSave, onDelete, close}:EditProps) {
  const pieces = draft.trim().match(/^(.*?)\s*[¥￥]?\s*(\d+(?:\.\d{1,2})?)\s*(?:元|块钱|块)?$/);
  const [amount,setAmount] = useState(tx ? String(tx.amount) : pieces?.[2] || '');
  const [note,setNote] = useState(tx?.note ?? pieces?.[1].trim() ?? draft);
  const [income,setIncome] = useState(tx?.kind==='income');
  const [category,setCategory] = useState(tx && categories.includes(tx.category) ? tx.category : '');
  const [day,setDay] = useState(tx?.dateStr || getLocalDateKey());
  const [hidden,setHidden] = useState(tx?.hiddenFrom || []);
  const [secret,setSecret] = useState(!!hidden.length);
  const [error,setError] = useState('');
  const [removing,setRemoving] = useState(false);
  const [repeat,setRepeat] = useState('');
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const source = tx?.source==='meal' ? '吃咩' : tx?.source==='purchase' ? '买吗' : '';
  const current = income ? '收入' : category || guess(note);
  const submit = async () => {
    if(lock.current) return;
    setError('');
    const work = async () => {
      if (tx && removing) return onDelete(tx);
      if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0) return setError('请填写大于零的金额，最多两位小数。');
      if (!note.trim()) return setError('给这笔钱写个名字吧。');
      const date = parseLocalDateKey(day);
      if (!date || day > getLocalDateKey()) return setError('请选择今天或之前的日期。');
      if (secret && !hidden.length) return setError('选一下要对谁保密。');
      const time = new Date(tx?.timestamp ?? Date.now());
      date.setHours(time.getHours(), time.getMinutes(), time.getSeconds(), time.getMilliseconds());
      const row:BankTransaction = {
        id:tx?.id || 'pig-'+crypto.randomUUID(), amount:Number(amount), note:note.trim(), category:current,
        dateStr:day, timestamp:date.getTime(), kind:income?'income':'expense', hiddenFrom:secret?hidden:[],
      };
      const key = JSON.stringify([day, amount, note, income]);
      if (!source && key !== repeat && (!tx || tx.dateStr!==day || tx.note!==row.note || tx.amount!==row.amount)
        && rows.some(t=>looksLikeSameEntry(t,row))) {
        setRepeat(key);
        return setError('这天已有相似的一笔。若是另一笔消费，请再点一次确认。');
      }
      return onSave(row);
    };
    lock.current = true; setBusy(true);
    try { await work(); } catch(e) { setError(e instanceof Error ? e.message : '这笔账没能保存，请重试。'); }
    finally { lock.current = false; setBusy(false); }
  };
  const footer = <>{error && <p role="alert" className="pig-error">{error}</p>}
    <div className="pig-flex">
      {tx && <button className="pig-round" disabled={busy} aria-label={removing?'取消删除':'删除流水'} onClick={()=>{setError('');setRemoving(!removing)}}>{removing?'取消':<Trash size={19}/>}</button>}
      <button disabled={busy} className="pig-primary" onClick={submit}>{removing?'确认删除':tx?'保存修改':'确认入账'}</button>
    </div></>;
  return <PigSheet title={removing?'删除这笔账？':tx?'这一笔':'记一笔'} onClose={()=>!busy && close()} footer={footer}>
    {removing ? <p className="pig-hint">{note} · ¥{amount} 将从账本删除。{source && source+'的原记录会保留。'}</p> :
    <div className="pig-fields">
      {!source && <div className="pig-options">{['支出','收入'].map((s,i)=><button key={s} aria-pressed={income===!!i} onClick={()=>setIncome(!!i)}>{s}</button>)}</div>}
      <label className="pig-amount">¥<input aria-label="金额" inputMode="decimal" maxLength={12} value={amount} placeholder="0.00" readOnly={!!source} onChange={e=>setAmount(e.target.value)}/></label>
      <input aria-label="用途" placeholder={income?'这笔钱从哪里来？':'买了什么？'} value={note} maxLength={100} readOnly={!!source} onChange={e=>setNote(e.target.value)}/>
      {!income && !source && <div className="pig-categories">{categories.map(k=>{
        const Icon=icons[k as keyof typeof icons];
        return <button key={k} aria-pressed={current===k} onClick={()=>setCategory(k)}><Icon size={19} weight="duotone"/>{k}</button>})}</div>}
      <label className="pig-flex">日期<input type="date" value={day} max={getLocalDateKey()} disabled={!!source} onChange={e=>setDay(e.target.value)}/></label>
      {source && <p className="pig-hint">这笔账来自「{source}」，金额和内容跟随原记录。</p>}
      {!!(characters.length || secret) && <label className="pig-flex"><span><LockKey size={17} weight="duotone"/> {income?'悄悄收下':'偷偷花钱'}</span>
        <input type="checkbox" checked={secret} onChange={e=>setSecret(e.target.checked)}/></label>}
      {secret && <><p className="pig-hint">勾选要瞒着的 TA。这笔钱仍算在你的账里，对 TA 隐藏金额和点评，随时能改回来。</p>
        <div className="pig-who">{characters.map(c=><label key={c.id}>
          <input type="checkbox" checked={hidden.includes(c.id)} onChange={e=>setHidden(e.target.checked?[...hidden,c.id]:hidden.filter(id=>id!==c.id))}/>{c.name}</label>)}</div></>}
    </div>}
  </PigSheet>;
}

type ChatProps = {
  characters: CharacterProfile[]; buddy?:CharacterProfile; config:BankConfig; rows: BankTransaction[];
  today:string; pending:string[]; setup:()=>void; pick:(id:string)=>void;
  edit:(tx?:BankTransaction,draft?:string)=>void; ask:(tx:BankTransaction)=>void;
};
export function PigChat({characters,buddy,config,rows,today,pending,setup,pick,edit,ask}:ChatProps) {
  const [draft,setDraft]=useState('');
  const [count,setCount]=useState(25);
  const mode = buddy && config.modes?.[buddy.id] || 'quiet';
  const month = today.slice(0,7);
  const spent = spentOn(rows,today);
  const remaining = roundMoney(config.dailyBudget-spent);
  const ratio = config.dailyBudget>0 ? Math.min(100, spent/config.dailyBudget*100) : spent ? 100 : 0;
  const [year,m,d]=today.split('-');
  return <>
    <div className="pig-scroll pig-talk"><div className="pig-inset">
      <section className="pig-hero">
        <SavingsKitten pose="coin" className="pig-mascot"/>
        <div className="pig-stats">
          <span>{Number(m)} 月 {Number(d)} 日 <i/> 今日支出</span>
          <strong className={spent>=10000?'small':''}><em>¥</em>{spent.toFixed(2)}</strong>
          <div className="pig-meter"><div style={{width:ratio+'%'}}/></div>
          <button onClick={setup}>{remaining < 0 ? '超过预算' : '预算还剩'} ¥{formatMoney(Math.abs(remaining))} <CaretRight size={12}/></button>
        </div>
      </section>
      <div className="pig-partner">
        {characters.length ? <BuddyPicker buddy={buddy} characters={characters} select={pick}/> : <strong>我的小账本</strong>}
        <button onClick={setup}>{BANK_MODES[mode]} <CaretRight size={13}/></button>
      </div>
      {!rows.length && <div className="pig-intro">
        <div><Receipt size={30} weight="duotone"/><span>♡</span></div>
        <b>今天的第一张小票</b>
        <p>在下面写下「水果捞 18」，<br/>或者点加号，记一笔收支。</p>
      </div>}
      {rows.slice(0,count).map((t,i)=>{
        const hidden=!!buddy && !!t.hiddenFrom?.includes(buddy.id);
        const label=t.dateStr===today?'今天':t.dateStr===addLocalDays(today,-1)?'昨天':t.dateStr.startsWith(month)?Number(t.dateStr.slice(8))+' 日':t.dateStr.startsWith(year)?t.dateStr.slice(5).replace('-',' / '):t.dateStr;
        const response=t.review;
        const income=t.kind==='income';
        const Icon=income ? Coins : icons[t.category as keyof typeof icons] || icons[guess(t.note) as keyof typeof icons];
        return <React.Fragment key={t.id}>
          {(i===0 || rows[i-1].dateStr!==t.dateStr) && <div className="pig-day">{label}</div>}
          <article className="pig-line">
            <div className="pig-mine">
              <span>{new Date(t.timestamp).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})}</span>
              <button className={'pig-ticket'+(income?' income':'')} onClick={()=>edit(t)}>
                <Icon weight="duotone" size={20}/><b>{t.note}</b><strong>{income?'+':''}¥{t.amount.toFixed(2)}</strong>
              </button>
            </div>
            {(t.source || !!t.hiddenFrom?.length) && <div className="pig-provenance">
              {t.source && <span>{t.source==='meal'?'吃咩':'买吗'}</span>}
              {!!t.hiddenFrom?.length && <span><LockKey size={12} weight="fill"/>{hidden?'这笔没告诉 TA':'偷偷记的'}</span>}
            </div>}
            {pending.includes(t.id) ? <small className="pig-writing">正在写回音…</small>
              : !hidden && buddy && response?.charId===buddy.id ? <div className="pig-theirs">
                {buddy.avatar?<TokenImg value={buddy.avatar} alt={buddy.name}/>:<i>{buddy.name.slice(0,1)}</i>}
                <div>{response.text}{response.translation && <p>{response.translation}</p>}</div>
              </div>
              : !hidden && buddy && !response && (mode!=='quiet'||t.source) && <button className="pig-ask" disabled={pending.length>0} onClick={()=>ask(t)}><ChatCircleDots size={15}/>听听 TA 说</button>}
          </article>
        </React.Fragment>;
      })}
      {rows.length>count && <button className="pig-more" onClick={()=>setCount(count+25)}>再翻一页</button>}
    </div></div>
    <form className="pig-entry" onSubmit={e=>{e.preventDefault();edit(undefined,draft);setDraft('')}}>
      <button type="button" aria-label="记一笔" onClick={()=>{edit(undefined,draft);setDraft('')}}><Plus size={22} weight="bold"/></button>
      <input value={draft} maxLength={105} aria-label="快速记账" placeholder="记一笔，比如水果捞 18" onChange={e=>setDraft(e.target.value)}/>
      <button type="submit" aria-label="填写小票"><ArrowUp size={21} weight="bold"/></button>
    </form>
  </>;
}
