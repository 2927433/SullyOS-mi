import React, {useEffect, useState} from 'react';
import {ArrowRight, Books, BookmarkSimple, CalendarBlank, CaretLeft, SlidersHorizontal} from '@phosphor-icons/react';
import {useOS} from '../../context/OSContext';
import {useLocalBackHandler} from '../../hooks/useLocalBackHandler';
import type {CharacterProfile} from '../../types';
import {getScheduleDateKey} from '../../utils/scheduleTime';
import {
  readSoloDiarySettings, readSoloDiaries, generateSoloDiary, translateSoloDiary,
  updateDiaryPage, resolveDiaryApi, diaryDateAt, SOLO_DIARY_EVENT, type SoloDiaryEntry,
} from '../../utils/soloDiary';
import {diaryTranslationLanguage} from '../../utils/soloDiaryLanguage';
import SoloDiaryLibrary, {DiaryReader, DiaryRow, formattedDay, pageText, pageTitle} from './SoloDiaryLibrary';
import DiaryPreferences from './DiaryPreferences';
import JournalSquirrel from './JournalSquirrel';
import './soloDiary.css';
import './soloDiaryLibrary.css';

const languageKey = (id:string) => 'solo_diary_read_translation_' + id;

export function JournalShelfNote({id}:{id:string}) {
  const [count,setCount] = useState(0);
  useEffect(()=>{
    let alive = true;
    readSoloDiaries(id).then(entries=>{
      if(alive) setCount(Object.values(entries).filter(e=>e.status==='done'&&!e.readAt).length);
    }).catch(()=>{});
    return ()=>{alive=false;};
  },[id]);
  return <>{count ? count+' 页未读' : 'Journal'}</>;
}

interface Props {
  char:CharacterProfile;
  showShelf:()=>void;
  exchange:()=>void;
  appearance:string;
  appearanceButton:React.ReactNode;
}

export default function SoloDiaryPanel({char,showShelf,exchange,appearance,appearanceButton}:Props) {
  const {apiPresets,userProfile,addToast,closeApp} = useOS();
  const [entries,setEntries] = useState<Record<string,SoloDiaryEntry>>();
  const [failed,setFailed] = useState(false);
  const [settings,setSettings] = useState(readSoloDiarySettings);
  const [preferences,setPreferences] = useState(false);
  const [reading,setReading] = useState('');
  const [library,setLibrary] = useState(false);
  const [favorite,setFavorite] = useState(false);
  const [font,setFont]=useState(()=>Number(localStorage.getItem('solo_diary_reader_size'))||16);
  const [busy,setBusy] = useState(false);
  const [now,setNow] = useState(()=>new Date());
  const [translated,setTranslated] = useState(()=>localStorage.getItem(languageKey(char.id))!=='0');
  const chooseLanguage = (value:boolean)=>{
    setTranslated(value);
    localStorage.setItem(languageKey(char.id),value?'1':'0');
  };
  const today = getScheduleDateKey(char,now);
  const closing = diaryDateAt(char,settings.rules[char.id]?.endTime||'23:00',now);
  const api = resolveDiaryApi(settings,apiPresets);

  useEffect(()=>{
    let seq=0;
    const refresh=()=>{
      const current=++seq;
      setSettings(readSoloDiarySettings());
      setNow(new Date());
      readSoloDiaries(char.id).then(data=>{
        if(current===seq){setEntries(data);setFailed(false);}
      }).catch(()=>{if(current===seq)setFailed(true);});
    };
    refresh();
    const timer=window.setInterval(()=>setNow(new Date()),30000);
    window.addEventListener(SOLO_DIARY_EVENT,refresh);
    window.addEventListener('focus',refresh);
    return ()=>{
      seq++;
      clearInterval(timer);
      window.removeEventListener(SOLO_DIARY_EVENT,refresh);
      window.removeEventListener('focus',refresh);
    };
  },[char.id]);

  const current=entries?.[reading];
  useEffect(()=>{
    if (!preferences&&current?.status==='done'&&!current.readAt) {
      void updateDiaryPage(char.id,current.date,'read').catch(()=>addToast('未能记录阅读位置','error'));
    }
  },[char.id,current?.date,current?.status,current?.readAt,preferences]);

  const back=()=>{
    if(preferences)setPreferences(false);
    else if(reading)setReading('');
    else if(library)setLibrary(false);
    else closeApp();
    return true;
  };
  const nested=preferences||!!reading||library;
  useLocalBackHandler(back,22,nested);

  const write=async(date:string,retry=false,translate=false)=>{
    if(busy||!entries||failed)return;
    const chosen=resolveDiaryApi(readSoloDiarySettings(),apiPresets);
    if(!chosen){setPreferences(true);return;}
    if(retry&&!window.confirm('再写一次会重新调用日记 API。继续吗？'))return;
    setBusy(true);
    setReading(date);
    try{
      if(translate){
        await translateSoloDiary(char.id,date,chosen);
        chooseLanguage(true);
      }else await generateSoloDiary(char,userProfile,chosen,date,retry);
    }catch{
      addToast(translate?'补译未完成，原文仍在':'这一页没能写完，请查看日记设置或接口日志','error');
    }finally{setBusy(false);}
  };

  const pages=Object.values(entries||{}).filter(e=>e.status!=='deleted').sort((a,b)=>b.date.localeCompare(a.date));
  const latest=pages.find(e=>e.status==='done');
  const anniversaries=pages.filter(e=>e.status==='done' && e.date<today && e.date.slice(4)===today.slice(4));
  const rows=favorite?pages.filter(e=>e.favorite):pages.filter(e=>e!==latest&&!anniversaries.includes(e));
  const date=latest?.date||today;
  const coverAction=latest?()=>setReading(date):!api?()=>setPreferences(true):()=>setLibrary(true);
  const row=(entry:SoloDiaryEntry)=><DiaryRow key={entry.date} {...{entry,translated}} open={setReading}/>;
  const title=preferences?'日记设置':reading?'TA 的手记':library?'手记日历':'交换日记';
  return <section className="nj" data-appearance={appearance}>
    <header>
      <button aria-label={nested?'返回':'返回桌面'} onClick={back}><CaretLeft size={22}/></button>
      <h1>{title}</h1>
      {preferences?<span className="nj-style">{appearanceButton}</span>:<button aria-label="日记设置" onClick={()=>setPreferences(true)}><SlidersHorizontal/></button>}
    </header>
    {!nested&&<nav aria-label="日记类型">
      <button aria-pressed="true">TA 的手记</button>
      <button aria-pressed="false" onClick={exchange}>交换日记</button>
      <button className="nj-shelf" aria-label="切换日记本" onClick={showShelf}><Books/></button>
    </nav>}
    <main className="nj-scroll no-scrollbar" key={preferences?'prefs':reading||'home'} hidden={library&&!reading&&!preferences}>
      {preferences?<DiaryPreferences char={char} close={back} font={font} setFont={n=>{setFont(n);localStorage.setItem('solo_diary_reader_size',String(n));}}/>:
       failed?<p role="alert">暂时读不到日记。请重新打开试试。</p>:
       !entries?<p className="nj-hint">正在翻开手记…</p>:
       reading?<DiaryReader font={font} key={reading} {...{char,entries,translated,chooseLanguage,reading,busy,now,back,write}}
         open={setReading} target={diaryTranslationLanguage(settings.translationLanguage)} hasApi={!!api}/>:
       !library&&<>
        <button className="nj-cover" onClick={coverAction}>
          <span className="nj-weave"/><span className="nj-ribbon"/>
          <span className="nj-author">{char.name}的手记</span>
          <span className="nj-date">{formattedDay(date)}</span>
          <JournalSquirrel/>
          <span className="nj-paper">
            <span className="nj-pin">{!latest?'扉页':!latest.readAt?'新的一页':'最近一页'}</span>
            <strong>{latest?pageTitle(latest,translated):'留一页给今天'}</strong>
            <span className="nj-lead">{latest?pageText(latest,translated):'不必先写一封回信。挑一天翻翻，或让 TA 在有感触时留下一页。'}</span>
            <span className="nj-open">{latest?'翻开这页':!api?'选好日记方案':'选一天写手记'} <ArrowRight/></span>
          </span>
        </button>
        <div className="nj-section">
          <h2>{favorite?'夹过书签的页':'往前翻翻'}</h2>
          <div className="nj-actions">
            <button aria-pressed={favorite} onClick={()=>setFavorite(!favorite)}><BookmarkSimple weight={favorite?'fill':'regular'}/>书签</button>
            <button onClick={()=>setLibrary(true)}><CalendarBlank/>日历</button>
          </div>
        </div>
        {!favorite&&!!anniversaries.length&&<div className="nj-then"><span className="nj-pin">往年的今天</span>{anniversaries.map(row)}</div>}
        {rows.slice(0,8).map(row)}
        {!rows.length&&<p className="nj-hint">{favorite?'读到喜欢的句子，点一下页角的书签吧。':!latest?'想翻过去的日子，可以从日历里挑一天。':'以前的手记会收在这里。'}</p>}
        {rows.length>8&&<button className="nj-all" onClick={()=>setLibrary(true)}>查看全部{favorite?'书签':'手记'} <ArrowRight/></button>}
       </>}
    </main>
    {library&&entries&&<SoloDiaryLibrary hidden={preferences||!!reading} open={setReading} {...{entries,today,closing,translated,favorite}}/>}
  </section>;
}
