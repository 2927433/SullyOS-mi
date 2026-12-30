import React, { useState } from 'react';
import { GlobeHemisphereWest, Plus } from '@phosphor-icons/react';
import type { SparkLoreDraft, SparkSearchForm } from '../../utils/sparkTypes';
import { sparkSearchQuery } from '../../utils/sparkSearch';
import { Sources } from './SparkCircleEditor';

export type LoreRow = SparkLoreDraft & { selected:boolean };

const presets = ['家人','朋友','同事','队友','组织','城市','敌对人物'];

export function SearchFields({form,change,hasKey,token,setToken}:{
  form:SparkSearchForm; change:(v:SparkSearchForm)=>void; hasKey:boolean;
  token:string; setToken:(v:string)=>void;
}) {
  const [tag,setTag]=useState('');
  const {scopes}=form;
  const query=sparkSearchQuery(form);
  const toggle=(item:string)=>{
    change({...form,scopes:scopes.includes(item) ? scopes.filter(s=>s!==item) : [...scopes,item]});
  };
  const add=()=>{
    const value=tag.trim();
    if(value && !scopes.includes(value) && scopes.length<6){toggle(value);setTag('');}
  };
  return <>
    {([['work','所属作品','作品或系列名称'],['name','角色原名','公开使用的原名'],['version','原作版本','选填，如漫画主线、动画第一季']] as const).map(([id,label,hint])=>
      <label className="spset-field" key={id}>{label}
        <input aria-label={label} type="text" value={form[id]} maxLength={80} placeholder={hint}
          onChange={e=>change({...form,[id]:e.target.value})}/>
      </label>)}
    <h3>检索范围 · {scopes.length}/6</h3>
    <div className="spset-tags">
      {[...new Set([...presets,...scopes])].map(s=>
        <button key={s} className="spset-pill" aria-pressed={scopes.includes(s)}
          disabled={!scopes.includes(s)&&scopes.length>=6} onClick={()=>toggle(s)}>{s}</button>)}
    </div>
    <div className="spset-add">
      <input aria-label="自定义检索范围" type="text" value={tag} maxLength={24} placeholder="自定义组织、地区或人物"
        onChange={e=>setTag(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter' && !e.nativeEvent.isComposing){e.preventDefault();add();}}}/>
      <button className="spset-mini" aria-label="添加范围" disabled={!tag.trim()||scopes.includes(tag.trim())||scopes.length>=6} onClick={add}><Plus size={17}/></button>
    </div>
    <label className="spset-field">Brave Search Key
      <input type="password" aria-label="本次检索 Key" autoComplete="off" value={token}
        placeholder={hasKey?'已配置，留空沿用已有 Key':'粘贴本次使用的 Key'} onChange={e=>setToken(e.target.value)}/>
    </label>
    <small>本次填写的 Key 不保存。也可以在「设置 → 实时感知 → 新闻热点」配置 Brave。</small>
    <div className="spset-query">
      <h3><GlobeHemisphereWest size={16}/> 发给 Brave 的检索词</h3>
      {query || '请填写作品、角色原名，并选择公开的检索范围。'}
    </div>
    <p>只搜索上方这行文字。检索条件留在当前角色设置中。搜索一次，再由 ins 独立模型一次整理两份草稿。</p>
  </>;
}

export function LoreReview({rows,change}:{rows:LoreRow[];change:(v:LoreRow[])=>void}){
  const update=(index:number,patch:Partial<LoreRow>)=>change(rows.map((r,i)=>i===index?{...r,...patch}:r));
  return <>
    <div className="spset-review-head"><b>已选 {rows.filter(r=>r.selected).length} / {rows.length}</b></div>
    <p>核对来源，修改后勾选。新资料单独保存在 ins，原有设定保持原样。</p>
    {rows.map((row,i)=><div key={i} className="spset-lore">
      <label className="spset-friend-line">
        <input type="checkbox" aria-label={'采纳 '+row.category+' '+(i+1)} checked={row.selected}
          onChange={e=>update(i,{selected:e.target.checked})}/><b>{row.category}</b>
      </label>
      <textarea aria-label={'修改资料 '+(i+1)} rows={3} maxLength={180} value={row.content}
        onChange={e=>update(i,{content:e.target.value})}/>
      <Sources pages={row.citations}/>
    </div>)}
  </>;
}

export function SavedLore({items,remove,copy}:{
  items:SparkLoreDraft[];remove:(n:number)=>void;copy:(n:number)=>void;
}){
  return <section>
    <h3>采纳的资料 · {items.length}</h3>
    <p>仅作本角色的 ins 背景。可以单独导入世界书，或从 ins 移除。</p>
    {items.map((r,i)=><div key={i} className="spset-lore">
      <b>{r.category}</b>
      <p>{r.content}</p>
      <Sources pages={r.citations}/>
      <div className="spset-friend-actions">
        <button className="spset-danger" onClick={()=>remove(i)}>移除</button>
        <button className="spset-mini" onClick={()=>copy(i)}>导入世界书</button>
      </div>
    </div>)}
  </section>;
}
