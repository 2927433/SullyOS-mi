import React,{useEffect,useRef,useState} from 'react';
import type {CharacterProfile,Message} from '../../types';
import {DB} from '../../utils/db';
import {chatSearchLabel,chatSearchText,matchesChatSearch,type ChatSearchCategory} from '../../utils/chatRecordSearch';
import {useLocalBackHandler} from '../../hooks/useLocalBackHandler';
import './chatRecordSearch.css';

type QuickDate = 'all'|'today'|'week';

export default function ChatRecordSearch({character,userName,onClose,onJump}:{character:Pick<CharacterProfile,'id'|'name'|'hideSystemLogs'>;userName:string;onClose:()=>void;onJump:(id:number)=>void}){
 const [query,setQuery]=useState(''),[category,setCategory]=useState<ChatSearchCategory>('all'),[from,setFrom]=useState(''),[until,setUntil]=useState('');
 const [rows,setRows]=useState<Message[]>([]),[more,setMore]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const controller=useRef<AbortController|null>(null),epoch=useRef(0);
 useLocalBackHandler(()=>{onClose();return true;},70);
 const load=async(append=false)=>{controller.current?.abort();const control=new AbortController();controller.current=control;const run=++epoch.current;setBusy(true);setError('');try{if(from&&until&&from>until)throw new Error('开始日期不能晚于结束日期');const result=await DB.searchPrivateMessagePage(character.id,m=>matchesChatSearch(m,character.id,{query,category,from,until,hideSystemLogs:character.hideSystemLogs}),append?rows.at(-1)?.id:undefined,40,control.signal);if(run===epoch.current&&!control.signal.aborted){setRows(append?[...rows,...result.messages]:result.messages);setMore(result.hasMore);}}catch(e){if(run===epoch.current&&!control.signal.aborted){setError(e instanceof Error?e.message:'查询失败');if(!append){setRows([]);setMore(false);}}}finally{if(run===epoch.current&&!control.signal.aborted)setBusy(false);}};
 useEffect(()=>{controller.current?.abort();setRows([]);setMore(false);const timer=window.setTimeout(()=>void load(),250);return()=>{window.clearTimeout(timer);controller.current?.abort();};},[character.id,character.hideSystemLogs,query,category,from,until]);
 const applyQuickDate=(value:QuickDate)=>{
  if(value==='all'){setFrom('');setUntil('');return;}
  const today=new Date();
  const end=new Date(today.getFullYear(),today.getMonth(),today.getDate());
  const start=value==='today'?end:new Date(end.getFullYear(),end.getMonth(),end.getDate()-6);
  const format=(date:Date)=>{const year=date.getFullYear();const month=String(date.getMonth()+1).padStart(2,'0');const day=String(date.getDate()).padStart(2,'0');return `${year}-${month}-${day}`;};
  setFrom(format(start));setUntil(format(end));
 };
 const clearFilters=()=>{setQuery('');setCategory('all');setFrom('');setUntil('');};
 return <section className="chat-record-search" role="dialog" aria-modal="true" aria-label="查找聊天记录">
  <header className="chat-search-header"><button aria-label="关闭聊天查询" onClick={onClose}>‹</button><div><h2>查找聊天记录</h2><p>只查找与 {character.name} 的私聊</p></div></header>
  <main>
   <div className="chat-search-field"><span aria-hidden>⌕</span><input className="chat-search-input" aria-label="聊天关键词" value={query} maxLength={200} onChange={e=>setQuery(e.target.value)} placeholder="搜索关键词、句子或内容"/><button type="button" aria-label="清空关键词" className="chat-search-clear" onClick={()=>setQuery('')} disabled={!query}>×</button></div>
   <nav aria-label="聊天记录分类" className="chat-search-tabs">{([['all','全部'],['date','日期'],['voice','语音'],['links','链接'],['cards','卡片'],['images','图片']] as [ChatSearchCategory,string][]).map(([key,label])=><button key={key} aria-pressed={category===key} onClick={()=>setCategory(key)}>{label}</button>)}</nav>
   <div className="chat-search-date-tools"><span>时间范围</span><div className="chat-search-quick"><button type="button" className={!from&&!until?'active':''} onClick={()=>applyQuickDate('all')}>全部</button><button type="button" className={from===until&&Boolean(from)?'active':''} onClick={()=>applyQuickDate('today')}>今天</button><button type="button" className={from&&until&&from!==until?'active':''} onClick={()=>applyQuickDate('week')}>近 7 天</button></div></div>
   <div className="chat-search-dates"><label>开始日期<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><span aria-hidden className="chat-search-date-separator">→</span><label>结束日期<input type="date" value={until} onChange={e=>setUntil(e.target.value)}/></label></div>
   <div className="chat-search-result-head"><strong>搜索结果</strong><span aria-live="polite">{busy?'正在查找…':`已显示 ${rows.length} 条${more?' · 还有更多':''}`}</span></div>
   {error&&<p role="alert" className="chat-search-error">{error}</p>}
   <div className="chat-search-results">{rows.map(message=><button key={message.id} className="chat-search-result" onClick={()=>onJump(message.id)}><span aria-hidden className="chat-search-type">{message.type==='voice'?'◖':message.type==='image'?'▧':message.type.endsWith('_card')||message.metadata?.shijiOrder?'▣':'◌'}</span><div><div className="chat-search-result-title"><strong>{message.role==='user'?userName:message.role==='system'?'系统':character.name}</strong><time>{new Date(message.timestamp).toLocaleDateString()}</time></div><small>{chatSearchLabel(message)}</small><p>{chatSearchText(message)||'点击查看原消息'}</p></div><span aria-hidden className="chat-search-result-arrow">›</span></button>)}</div>
   {!rows.length&&!busy&&!error&&<div className="chat-search-empty"><span aria-hidden>⌕</span><strong>没有找到聊天记录</strong><p>试试换个关键词，或调整时间范围</p><button type="button" onClick={clearFilters}>清除筛选</button></div>}
   {more&&<button className="chat-search-more" disabled={busy} onClick={()=>void load(true)}>{busy?'加载中…':'加载更多结果'}</button>}
   <p className="chat-search-footnote">只查询本机已有记录，不调用 API。点结果可回到原消息。</p>
  </main>
 </section>;
}

