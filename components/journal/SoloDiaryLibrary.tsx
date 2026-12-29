import React, {useState} from 'react';
import {BookmarkSimple, CaretLeft, CaretRight, MagnifyingGlass} from '@phosphor-icons/react';
import {useOS} from '../../context/OSContext';
import type {CharacterProfile} from '../../types';
import {type SoloDiaryEntry, updateDiaryPage} from '../../utils/soloDiary';
import {DIARY_LANGUAGES} from '../../utils/soloDiaryLanguage';
import {diaryMonthGrid, moveDiaryMonth, filterSoloDiaries} from '../../utils/soloDiaryCalendar';

const weekdays='日一二三四五六';
export function formattedDay(date:string) {
  return Number(date.slice(5,7))+' 月 '+Number(date.slice(8))+' 日　周'+weekdays[new Date(date+'T12:00:00Z').getUTCDay()];
}
export const pageText=(e:SoloDiaryEntry,translated:boolean)=> (translated&&e.translation)||e.text||'';
export const pageTitle=(e:SoloDiaryEntry,translated:boolean)=>
  (translated&&e.translation&&e.translationTitle)||e.title||formattedDay(e.date)+'的随笔';

export function DiaryRow({entry,translated,open}:{entry:SoloDiaryEntry;translated:boolean;open:(date:string)=>void}){
  const date=entry.date;
  const done=entry.status==='done';
  return <button className="nj-row" onClick={()=>open(date)}>
    <span className="nj-tile">{date.slice(8)}<small>{Number(date.slice(5,7))} 月</small></span>
    <span className="nj-topic">
      <b>{done?pageTitle(entry,translated):entry.status==='writing'?'正在落笔…':'这一页还没写完'}</b>
      <small>{date.slice(0,4)} · {done?pageText(entry,translated):entry.error||'查看写作进度'}</small>
    </span>
    {done&&!entry.readAt&&<span className="nj-unread" aria-label="未读"/>}
    {entry.favorite?<BookmarkSimple weight="fill" aria-label="已夹书签"/>:<CaretRight/>}
  </button>;
}

interface LibraryProps {
  entries:Record<string,SoloDiaryEntry>; today:string; closing:string;
  open:(date:string)=>void; translated:boolean; favorite:boolean; hidden:boolean;
}

export default function SoloDiaryLibrary({entries,today,closing,open,translated,favorite,hidden}:LibraryProps) {
  const [month,setMonth]=useState(today.slice(0,7));
  const [query,setQuery]=useState('');
  const [bookmarks,setBookmarks]=useState(favorite);
  const [all,setAll]=useState(true);
  const [limit,setLimit]=useState(30);
  const rows=filterSoloDiaries(Object.values(entries).filter(e=>e.status!=='deleted'&&(!bookmarks||e.favorite)),query,
    all||query.trim()?undefined:month);
  const move=(delta:number)=>{setMonth(moveDiaryMonth(month,delta));setAll(false);setQuery('');};
  return <main className="nj-scroll no-scrollbar" hidden={hidden}>
    <label className="nj-find"><MagnifyingGlass/><input type="search" placeholder="找日期、标题或日记里的话" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    {!query.trim()&&<>
      <div className="nj-page nj-month">
        <div className="nj-section">
          <button aria-label="上个月" onClick={()=>move(-1)}><CaretLeft/></button>
          <b>{month.slice(0,4)} 年 {Number(month.slice(5))} 月</b>
          <button aria-label="下个月" disabled={month>=today.slice(0,7)} onClick={()=>move(1)}><CaretRight/></button>
        </div>
        <div className="nj-days">
          {[...weekdays].map(w=><span key={w}>{w}</span>)}
          {diaryMonthGrid(month).map((date,i)=>date?
            <button key={date} disabled={date>today} data-status={entries[date]?.status}
              aria-label={date} aria-current={date===today?'date':undefined} onClick={()=>open(date)}>
              {Number(date.slice(8))}{entries[date]?.favorite&&<BookmarkSimple weight="fill"/>}
            </button>:<span key={i}/>)}
        </div>
      </div>
      <p className="nj-hint">有圆点的日子已经写过。点一个空白日期，就能补写当天的手记。</p>
      <label className="nj-pick">跳到某天<input aria-label="跳到某天" type="date" max={today} defaultValue={closing}
        onChange={e=>{const d=e.target.value;if(d&&d<=today){setMonth(d.slice(0,7));setAll(false);open(d);}}}/>
        <button onClick={()=>open(closing)}>最近收尾日</button></label>
    </>}
    <div className="nj-section">
      {query.trim()?<h2>找到 {rows.length} 页</h2>:<div className="nj-actions">
        <button aria-pressed={all} onClick={()=>setAll(true)}>全部</button>
        <button aria-pressed={!all} onClick={()=>setAll(false)}>当月</button>
      </div>}
      <button aria-pressed={bookmarks} onClick={()=>setBookmarks(!bookmarks)}><BookmarkSimple weight={bookmarks?'fill':'regular'}/>书签</button>
    </div>
    {rows.slice(0,limit).map(entry=><DiaryRow key={entry.date} {...{entry,translated,open}}/>)}
    {rows.length>limit&&<button className="nj-all" onClick={()=>setLimit(limit+30)}>再翻几页</button>}
    {!rows.length&&<p className="nj-hint">这里还没有找到手记。</p>}
  </main>;
}

interface ReaderProps extends Pick<LibraryProps,'open'|'entries'|'translated'> {
  char:CharacterProfile; reading:string; chooseLanguage:(value:boolean)=>void;
  write:(date:string,retry?:boolean,translate?:boolean)=>Promise<void>;
  font:number; busy:boolean; hasApi:boolean; target:string; now:Date; back:()=>void;
}

export function DiaryReader({char,entries,reading,translated,chooseLanguage,open,write,busy,hasApi,target,now,back,font}:ReaderProps) {
  const {addToast}=useOS();
  const entry=entries[reading];
  const days=Object.values(entries).filter(e=>e.status==='done').map(e=>e.date).sort();
  const previous=days.filter(d=>d<reading).pop(),next=days.find(d=>d>reading);
  const mutation=async(action:'bookmark'|'delete')=>{
    if(action==='delete'&&!window.confirm('删除这一页手记？删除后不会自动重写，交换日记会保留。'))return;
    try{await updateDiaryPage(char.id,reading,action);if(action==='delete')back();}
    catch{addToast('没有保存这次更改，请重试','error');}
  };
  const pending=entry?.status==='writing'&&now.getTime()-entry.startedAt<240000;
  const translating=entry?.translationStatus==='writing'&&now.getTime()-(entry.translationStartedAt||0)<240000;
  const text=entry?pageText(entry,translated):'';
  const download=()=>{
    const url=URL.createObjectURL(new Blob([char.name+' · '+reading+'\n\n'+text],{type:'text/plain;charset=utf-8'}));
    const a=document.createElement('a');
    a.href=url;a.download='手记-'+reading+'.txt';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const original=!translated||!entry?.translation;
  return <>
    <article className="nj-page">
      <div className="nj-section">
        <span>{reading.slice(0,4)} 年 {formattedDay(reading)}</span>
        {entry?.status==='done'&&<button aria-label="夹书签" aria-pressed={!!entry.favorite} onClick={()=>void mutation('bookmark')}>
          <BookmarkSimple weight={entry.favorite?'fill':'regular'}/>
        </button>}
      </div>
      {entry?.status==='done'?<>
        <h2>{pageTitle(entry,translated)}</h2>
        <div className="nj-prose" style={{fontSize:font}} lang={original?entry.language:entry.translationLanguage}>{text}</div>
        <p className="nj-sign">{char.name}</p>
      </>:<>
        <h2>{pending?'笔尖还在沙沙响…':entry?.status==='deleted'?'这页已经取下':entry?'这一页还没写完':'留给这一天'}</h2>
        <p className="nj-hint">{pending?'可以先翻翻别的页。':entry?.error||(entry?.status==='writing'?'之前的请求可能已计费，请先核对接口日志。':
          '只参考 '+char.name+' 截至这一天的生活。每次写作会调用一次独立日记 API，原文和译文一起写好。')}</p>
        {!pending&&<button className="nj-soft" disabled={busy} onClick={()=>void write(reading,!!entry)}>
          {!hasApi?'选择独立日记 API':entry?'重新写这一页':'写这一天'}</button>}
      </>}
    </article>
    {entry?.status==='done'&&<>
      <div className="nj-foot">
        <button disabled={!previous} onClick={()=>previous&&open(previous)}><CaretLeft/>前一篇</button>
        {entry.translation?<button className="nj-soft" onClick={()=>chooseLanguage(original)}>{original?'看译文':'看原文'}</button>:
          <button className="nj-soft" disabled={busy||translating} onClick={()=>void write(reading,false,true)}>{translating?'正在补译…':'补译 · '+DIARY_LANGUAGES[target]}</button>}
        <button disabled={!next} onClick={()=>next&&open(next)}>后一篇<CaretRight/></button>
      </div>
      {!entry.translation&&<p className="nj-hint">这页只有原文，补译会单独调用一次日记 API 并保存译文。</p>}
      <div className="nj-foot nj-tools">
        <button onClick={async()=>{try{await navigator.clipboard.writeText(text);addToast('已复制正文','success');}catch{addToast('请长按正文复制','info');}}}>复制正文</button>
        <button onClick={download}>导出 TXT</button>
        <button onClick={()=>void mutation('delete')}>删除本页</button>
      </div>
    </>}
  </>;
}
