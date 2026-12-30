import React, {useEffect, useMemo, useState} from 'react';
import {BookOpen, CaretLeft, CaretRight, Clock, FlowerTulip, Notebook, Users} from '@phosphor-icons/react';
import type {CharacterProfile, StudyCourse} from '../../types';
import {useOS} from '../../context/OSContext';
import {getLocalDateKey} from '../../utils/localDate';
import {shiftMealMonth} from '../../utils/mealMonthly';
import type {FocusRecord} from '../../utils/studyFocus';
import {studyMonth, studyStamps, studyTime, type StudyStamp} from '../../utils/studyJournal';
import {listStudyNotes} from '../../utils/studyPractice';
import './studyGrowth.css';

type Props={
    char?:CharacterProfile; today:string; rows:FocusRecord[]; courses:StudyCourse[];
};
type Lesson=StudyStamp & {charId:string};
type Shelf={ids:string; lessons:Lesson[]; words:Map<string,number>; incomplete:boolean};
type Event=
    | {key:string; at:number; lesson:Lesson}
    | {key:string; at:number; focus:FocusRecord; duration:number; together:number};

const day=(t:number)=>getLocalDateKey(new Date(t));
const clock=(t:number)=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
const pageSize=12;

// Split timers crossing a month boundary in the history just like the totals.
function timeline(rows:FocusRecord[],lessons:Lesson[],month:string){
    const events:Event[]=lessons.map(lesson=>({
        key:'lesson:'+lesson.courseId+':'+lesson.chapterId,at:lesson.at,lesson
    }));
    for(const focus of rows){
        let duration=0,together=0;
        for(const d of focus.days)if(d.date.startsWith(month+'-')){
            duration+=d.durationMs;
            together+=d.togetherMs;
        }
        if(duration>0)events.push({key:'focus:'+focus.id,at:focus.startedAt,focus,duration,together});
    }
    return events.sort((a,b)=>b.at-a.at);
}

export default function StudyGrowth({char,today,rows,courses}:Props){
    const {characters}=useOS();
    const [selected,setSelected]=useState('');
    const [single,setSingle]=useState(false);
    const [shelf,setShelf]=useState<Shelf>();
    const [limit,setLimit]=useState(pageSize);
    const current=today.slice(0,7);
    const month=selected && selected<current ? selected : current;
    const scope=single?char?.id:undefined;
    const names=useMemo(()=>new Map(characters.map(c=>[c.id,c.name])),[characters]);
    const name=(id:string)=>names.get(id)||'昔日同桌';
    const ids=JSON.stringify(scope?[scope]:[...names.keys()]);
    const loaded=shelf?.ids===ids?shelf:undefined;
    useEffect(()=>{
        let active=true;
        const owners:string[]=JSON.parse(ids);
        const result:Shelf={ids,lessons:[],words:new Map(),incomplete:false};
        // Retain only monthly counts, never a second copy of every note.
        void Promise.all(owners.map(async id=>{
            const [notes,stamps]=await Promise.allSettled([listStudyNotes(id),studyStamps(id,courses)]);
            if(notes.status==='fulfilled'){
                for(const n of notes.value)if(n.kind==='word'){
                    const key=day(n.createdAt).slice(0,7);
                    result.words.set(key,(result.words.get(key)||0)+1);
                }
            }else result.incomplete=true;
            if(stamps.status==='fulfilled'){
                for(const s of stamps.value)result.lessons.push({...s,charId:id});
            }else result.incomplete=true;
        })).then(()=>{if(active)setShelf(result);});
        return ()=>{active=false;};
    },[courses,ids]);
    useEffect(()=>setLimit(pageSize),[month,scope]);
    const {summary,lessons,words,events}=useMemo(()=>{
        const visible=scope?rows.filter(r=>r.charId===scope):rows;
        const lessons=loaded?.lessons.filter(s=>day(s.at).startsWith(month+'-'))||[];
        return {summary:studyMonth(visible,month),lessons,words:loaded?(loaded.words.get(month)||0):undefined,
            events:timeline(visible,lessons,month)};
    },[rows,loaded,month,scope]);

    function entry(event:Event){
        const when=day(event.at);
        const label=Number(when.slice(5,7))+' 月 '+Number(when.slice(8))+' 日　'+clock(event.at);
        if('lesson' in event){
            const s=event.lesson;
            return <article key={event.key} className="sg-entry sg-lesson">
                <span><BookOpen size={18} weight="duotone"/></span>
                <div>
                    <small>{label} · {s.together?'一起学':'小课堂'}</small>
                    <b>{s.chapter}</b>
                    <p>《{s.course}》 · 和{name(s.charId)}学完了这一课</p>
                    {s.note&&<blockquote><small>{name(s.charId)} 的随记</small>{s.note}</blockquote>}
                </div>
            </article>;
        }
        const {focus,duration,together}=event;
        const partner=focus.charId&&together>0?name(focus.charId):'';
        return <article key={event.key} className="sg-entry">
            <span><Clock size={18} weight="duotone"/></span>
            <div>
                <small>{label} · {duration<focus.durationMs?'本月专注':'专注'} {studyTime(duration)}</small>
                <b>{focus.topic}</b>
                <p>{partner?partner+' 陪了 '+studyTime(together):'独自自习'}</p>
                {partner&&!!focus.lines.length&&<details>
                    <summary>自习时的悄悄话</summary>
                    {focus.lines.map((line,i)=><p key={i}><strong>{line.role==='user'?'我':partner}</strong>　{line.text}</p>)}
                </details>}
            </div>
        </article>;
    }
    return <div className="ot-stack sg-journal">
        <div className="ot-row sg-month">
            <button type="button" aria-label="上个月" onClick={()=>setSelected(shiftMealMonth(month,-1))}><CaretLeft size={18}/></button>
            <strong>{month.slice(0,4)} 年 {Number(month.slice(5))} 月</strong>
            <button type="button" aria-label="下个月" disabled={month===current} onClick={()=>setSelected(shiftMealMonth(month,1))}><CaretRight size={18}/></button>
            {month!==current&&<button className="sg-reset" type="button" onClick={()=>setSelected('')}>本月</button>}
        </div>
        {char&&<div className="sg-filter">
            <button type="button" aria-pressed={!scope} onClick={()=>setSingle(false)}>全部记录</button>
            <button type="button" aria-pressed={!!scope} onClick={()=>setSingle(true)}>和{char.name}</button>
        </div>}
        <section className="ot-card sg-page">
            <FlowerTulip className="sg-flower" size={46} weight="duotone"/>
            <small>专注时光</small>
            <strong>{studyTime(summary.total)}</strong>
            <div className="sg-numbers">
                <div><small>专注天数</small><b>{summary.days} 天</b></div>
                <div><small>学完课节</small><b>{loaded?lessons.length+' 节':'…'}</b></div>
                <div><small>新增生词</small><b>{words===undefined?'…':words+' 个'}</b></div>
            </div>
            {!scope&&summary.buddy&&<p><Users size={17}/>陪我最久的同桌 <b>{name(summary.buddy)}</b></p>}
            {summary.hour!==undefined&&<p><Clock size={17}/>最常在 <b>{summary.hour} 点</b> 开始专注</p>}
        </section>
        {loaded?.incomplete&&<small role="status">有些课程或生词暂时没读到，本月统计可能不完整。</small>}
        <h3 className="ot-heading">自习足迹</h3>
        {events.length?<section className="ot-card sg-log">
            {events.slice(0,limit).map(entry)}
            {limit<events.length&&<button type="button" className="ot-soft" onClick={()=>setLimit(limit+pageSize)}>再往前翻</button>}
        </section>:<section className="sg-empty ot-card">
            <Notebook weight="duotone" size={32}/>
            <p>{!loaded?'翻开手帐…':month===current?'一次专注，一堂小课，都可以是第一页。':'这页手帐还留着空白。'}</p>
        </section>}
    </div>;
}
