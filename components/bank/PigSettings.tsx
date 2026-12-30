import React, { useRef, useState } from 'react';
import { BookOpen, CaretRight, Coffee, GearSix, Sparkle, Trash } from '@phosphor-icons/react';
import { useOS } from '../../context/OSContext';
import type { BankConfig, BankGuestbookItem, BankMode } from '../../types';
import { BANK_MODES } from '../../utils/bankLedger';
import { BuddyPicker, PigSheet } from './PigKit';
import { SavingsKitten } from './SavingsKitten';

const descriptions = {
  quiet:'只记账，TA 不会自动评价。',
  sometimes:'当天重复消费、大笔开销或特别的东西，TA 偶尔会说一句。每天至多一次。',
  always:'在存钱罐新记一笔，TA 就回应一次。',
};
export function PigSettings({config,close,save,presets}:{
  config:BankConfig;close:()=>void;save:(value:BankConfig)=>Promise<void>;presets:(id:string)=>void;
}) {
  const {characters,apiPresets} = useOS();
  const [prefs,update] = useState(config);
  const [budget,setBudget] = useState(String(config.dailyBudget));
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const buddy=characters.find(c=>c.id===prefs.buddyId);
  const mode=buddy && prefs.modes?.[buddy.id] || 'quiet';
  const ready=apiPresets.some(p=>p.id===prefs.apiPresetId);
  const commit=async (jump:boolean)=>{
    if (busy) return;
    if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(budget)) return setError('请填写有效的每日预算。');
    setBusy(true);
    try {
      await save({...prefs,dailyBudget:Number(budget)});
      close();
      if(jump) presets(buddy?.id || '');
    } catch { setBusy(false); setError('设置没有保存好，请重试。'); }
  };
  return <PigSheet title="存钱罐设置" onClose={close} footer={<>
    {error && <p role="alert" className="pig-error">{error}</p>}
    <button className="pig-primary" disabled={busy} onClick={()=>commit(false)}>保存设置</button></>}>
    <div className="pig-fields">
      <label className="pig-flex">每日预算（元）<input aria-label="每日预算" inputMode="decimal" value={budget} onChange={e=>setBudget(e.target.value)}/></label>
      {characters.length>0 && <div className="pig-flex">记账搭子<BuddyPicker buddy={buddy} characters={characters} select={buddyId=>update({...prefs,buddyId})}/></div>}
      {buddy && <>
        <div className="pig-options">{(Object.keys(BANK_MODES) as BankMode[]).map(m=>
          <button key={m} aria-pressed={m===mode} onClick={()=>update({...prefs,modes:{...prefs.modes,[buddy.id]:m}})}>{BANK_MODES[m]}</button>)}</div>
        <p className="pig-hint">{descriptions[mode]} 每位搭子的模式单独保存。同步和改账不自动点评。</p>
      </>}
      <label>存钱罐独立 API
        <select aria-label="存钱罐独立 API" value={ready?prefs.apiPresetId:''} onChange={e=>update({...prefs,apiPresetId:e.target.value})}>
          <option value="">不启用 · 只在本机记账</option>
          {apiPresets.map(p=><option key={p.id} value={p.id}>{p.group ? p.group+' · ':''}{p.name} · {p.config.model}</option>)}
        </select>
      </label>
      {!ready && <p className="pig-hint">{prefs.apiPresetId?'原方案已失效。':''}想听 TA 的点评、读留言或分析账单，请从系统已保存的方案里选一个。</p>}
      <button className="pig-flex" disabled={busy} onClick={()=>commit(true)}><span><Sparkle size={18} weight="duotone"/>写作预设</span>保存并前往<CaretRight size={14}/></button>
      <details className="pig-help"><summary>记账和小店怎么玩？</summary>
        <p>直接写「奶茶 18」再确认，也可以点加号。点小票能改账、删除，或用「偷偷花钱」对选中的角色隐藏这笔收支。已聊过的内容会保留。</p>
        <p>在吃咩和买吗里选「顺手记账」，金额跟着原记录走。想听点评就点「听听 TA 说」。</p>
        <p>昨天记过支出，今天打开时，剩余预算的整数部分会变成行动点，另加 10 AP。点小店的「来访簿」邀请客人，成功后用掉 40 AP。存入心愿的金额单独记录。</p>
      </details>
    </div>
  </PigSheet>;
}

export function GuestSheet({entries, busy, points, invite, erase, close, setup}:{
  entries:BankGuestbookItem[];busy:boolean;points:number;invite:(id:string,share:boolean)=>Promise<void>;
  erase:(id:string)=>Promise<void>;close:()=>void;setup:()=>void
}) {
  const {characters}=useOS();
  const [visitor,pick]=useState('');
  const [share,toggle]=useState(false);
  const [error,report]=useState('');
  const [deleting,confirm]=useState('');
  const lock=useRef(false);
  const run=async (action:()=>Promise<void>)=>{
    if (lock.current) return;
    lock.current=true;
    report('');
    try { await action(); confirm(''); } catch(e){report(e instanceof Error?e.message:'再试一次吧。');}
    finally {lock.current=false;}
  };
  return <PigSheet onClose={close} title="小店来访簿">
    <div className="pig-fields">
      <label className="pig-flex">今日来客<select aria-label="邀请来客" value={visitor} onChange={e=>pick(e.target.value)}>
        <option value="">随缘遇见</option>
        {characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <label className="pig-flex">在 TA 的私聊里记下来访<input type="checkbox" checked={share} onChange={e=>toggle(e.target.checked)}/></label>
      <div className="pig-flex">
        <button className="pig-primary" disabled={busy || points<40 || !characters.length} onClick={()=>run(()=>invite(visitor,share))}><Coffee size={19}/>{busy?'稍等一下…':!characters.length?'先添加一位角色':points<40?'还差 '+(40-points)+' AP':'请 TA 来坐坐 · 40 AP'}</button>
        <button className="pig-round" aria-label="设置 API" onClick={setup}><GearSix size={18}/></button>
      </div>
      {error && <p role="alert" className="pig-error">{error}</p>}
      {!entries.length && <div className="pig-intro"><SavingsKitten pose="cafe"/><b>第一位客人会是谁呢？</b><p>来过的客人会在这里留下一张便签。</p></div>}
      {entries.map(g=><div key={g.id} className="pig-note">
        <div className="pig-flex"><span><BookOpen size={17} weight="duotone"/>{g.authorName}</span>
          <small>{new Date(g.timestamp).toLocaleDateString('zh-CN')}</small>
          {deleting===g.id ? <><button onClick={()=>confirm('')}>取消</button><button onClick={()=>run(()=>erase(g.id))}>确定删除</button></>
            : <button aria-label="删除留言" onClick={()=>confirm(g.id)}><Trash size={17}/></button>}
        </div>
        <p>{g.content}</p>{g.translation && <p>{g.translation}</p>}
      </div>)}
    </div>
  </PigSheet>;
}
