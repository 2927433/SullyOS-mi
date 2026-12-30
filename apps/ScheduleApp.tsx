import React,{useCallback,useEffect,useRef,useState} from 'react';
import {CalendarBlank,CaretLeft,CaretRight,Check,GearSix,Heart,NotePencil,Plus,Sparkle} from '@phosphor-icons/react';
import {useOS} from '../context/OSContext';
import {AppID,type Anniversary,type Task} from '../types';
import {DB} from '../utils/db';
import {useLocalDateKey} from '../hooks/useLocalDateKey';
import {useAppShortcut} from '../utils/appShortcutLaunch';
import {addLocalDays,parseLocalDateKey} from '../utils/localDate';
import {ANNIVERSARY_CHANGED,notifyAnniversaryChanged} from '../utils/sharedAnniversaries';
import {taskVisibleTo} from '../utils/sharedTasks';
import {markAmsgStateDirty} from '../utils/amsgStateSync';
import {audienceLabel,blankTask,BOOK_CHANGED,eventsOn,onDay,writePact} from '../utils/pactBook';
import {pactApi,writePactLetter} from '../utils/pactLetters';
import {PACT_CHANGED} from '../utils/timePact';
import PactEditor,{type PactDraft,PactSheet,usePactSync} from '../components/schedule/PactEditor';
import PactSettings,{currentTheme} from '../components/schedule/PactSettings';
import PactCalendar,{shortDate} from '../components/schedule/PactCalendar';
import PactNotes from '../components/schedule/PactNotes';
import AnniversarySpace from '../components/schedule/AnniversarySpace';
import TimeLeopard,{PictureChoice,useLocalPicture} from '../components/schedule/TimeLeopard';
import '../components/schedule/timePact.css';

const pages=[['today','今天'],['tomorrow','明天'],['month','日历'],['wish','心愿单'],['album','纪念日']] as const;
type Page=typeof pages[number][0];
const errorText=(err:unknown)=>err instanceof Error?err.message:'没有保存，请再试一次';

export default function ScheduleApp(){
    const {closeApp,characters,activeCharacterId,userProfile,groups,realtimeConfig,apiPresets,addToast}=useOS();
    const today=useLocalDateKey();
    const tomorrow=addLocalDays(today,1);
    const [page,setPage]=useState<Page>('today');
    const [theme,setTheme]=useState(currentTheme);
    const art=useLocalPicture();
    const [artOpen,setArtOpen]=useState(false);
    const [chosen,setChosen]=useState(today);
    const [owner,setOwner]=useState(activeCharacterId||characters[0]?.id||'');
    const [tasks,setTasks]=useState<Task[]>([]);
    const [events,setEvents]=useState<Anniversary[]>([]);
    const [draft,setDraft]=useState<PactDraft|null>(null);
    const [adding,setAdding]=useState(false);
    const [settings,setSettings]=useState<string|null>(null);
    const [jump,setJump]=useState<string>();
    const [letterId,setLetterId]=useState('');
    const [pending,setPending]=useState('');
    const [letterError,setLetterError]=useState<{id:string;message:string}>();
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');
    const [history,setHistory]=useState(false);
    const [limit,setLimit]=useState(15);
    const [ready,setReady]=useState(false);
    const readId=useRef(0);
    const main=useRef<HTMLElement>(null);
    const running=useRef<AbortController>();
    const sync=usePactSync();
    const day=page==='tomorrow'?tomorrow:page==='month'?chosen:today;
    const date=parseLocalDateKey(day)!;
    const selected=characters.some(c=>c.id===owner)||events.some(a=>(a.charId||'')===owner)?owner:characters[0]?.id||'';
    const showError=useCallback((text:string)=>addToast(text,'error'),[addToast]);
    const reload=useCallback(async()=>{
        const id=++readId.current;
        try{
            const [list,album]=await Promise.all([DB.getAllTasks(),DB.getAllAnniversaries()]);
            if(id===readId.current){setTasks(list);setEvents(album);setReady(true);setError('');}
        }catch{if(id===readId.current)setError('暂时没有读到台历，请重试。');}
    },[]);
    useEffect(()=>{
        void reload();
        const names=[ANNIVERSARY_CHANGED,PACT_CHANGED,BOOK_CHANGED,'focus'];
        for(const name of names)window.addEventListener(name,reload);
        return ()=>{
            readId.current++; running.current?.abort();
            for(const name of names)window.removeEventListener(name,reload);
        };
    },[reload]);

    function switchPage(next:Page, target?:string){
        if(target)setChosen(target);
        setPage(next);setHistory(false);setLimit(15);setDraft(null);setAdding(false);setJump(undefined);setLetterId('');
        if(main.current)main.current.scrollTop=0;
    }
    useAppShortcut(AppID.Schedule,intent=>{
        if(intent.characterId)setOwner(intent.characterId);
        switchPage(intent.entryId==='server_events'?'album':intent.entryId==='quest'?'wish':intent.entryId==='personal'?'month':'today',today);
    });

    function openAlbum(entry:Anniversary){
        switchPage('album');setOwner(entry.charId);setJump(entry.id);
    }
    function newEntry(){
        if(page==='album')setAdding(true);
        else setDraft({task:blankTask(day,page==='wish')});
    }
    const afterSave=(t:Task|null)=>{
        setDraft(null);
        if(!t)return;
        if(t.kind!=='personal'){switchPage('wish');return;}
        if(t.deadline)switchPage(t.deadline===today?'today':t.deadline===tomorrow?'tomorrow':'month',t.deadline);
    };
    const toggle=async(t:Task)=>{
        if(busy)return;
        setBusy(true);
        const now=Date.now();
        const updated={...t,isCompleted:!t.isCompleted,completedAt:t.isCompleted?undefined:now,updatedAt:now};
        try{
            await writePact(t,updated);
            sync(t,updated);
            if(page==='wish'&&updated.isCompleted)setHistory(true);
        }catch(e){showError(errorText(e));void reload();}
        finally{setBusy(false);}
    };
    function syncAlbum(before:Anniversary|null,after:Anniversary|null){
        for(const char of characters){
            if(char.activeMsg2Config?.enabled&&(char.id===before?.charId||char.id===after?.charId))
                markAmsgStateDirty({char,userProfile,groups,realtimeConfig},before?.charId===char.id?'invalidate':'refresh');
        }
    }
    async function requestLetter(entry:Task|Anniversary,charId:string){
        if(running.current)return;
        setLetterError(undefined);
        const char=characters.find(c=>c.id===charId);
        if(!char){showError('请选择已有角色');return;}
        try{pactApi(apiPresets);}catch(e){setSettings(errorText(e));return;}
        const controller=new AbortController();
        running.current=controller;
        setPending('charId' in entry?entry.id:charId);
        try{
            const text=await writePactLetter(apiPresets,char,userProfile,entry,controller.signal);
            if(controller.signal.aborted)return;
            if('charId' in entry){
                if(!await DB.saveAnniversaryThought(entry,text))throw new Error('纪念日已变动，请重新打开');
                notifyAnniversaryChanged();
            }else{
                await writePact(entry,{...entry, feedback:{...entry.feedback,[char.id]:text}});
            }
        }catch(e){
            if(!controller.signal.aborted)setLetterError({id:entry.id,message:errorText(e)});
        }
        finally{running.current=undefined;if(!controller.signal.aborted)setPending('');}
    }

    const recipients=(t:Task)=>characters.filter(c=>taskVisibleTo(t,c.id));
    const wish=tasks.find(t=>t.id===letterId);
    function taskRow(t:Task,showDate=false){
        const isWish=t.kind!=='personal';
        const time=[showDate?t.deadline:'',t.plannedTime].filter(Boolean).join(' ');
        return <div key={t.id} className="tp-task">
            <div className="tp-row">
                <button className="tp-check" disabled={busy} aria-pressed={t.isCompleted} aria-label={(t.isCompleted?'撤销完成 ':'完成 ')+t.title}
                    onClick={()=>toggle(t)}><i>{t.isCompleted&&<Check size={14} weight="bold"/>}</i></button>
                <button className="tp-open tp-grow" aria-label={'编辑 '+t.title} onClick={()=>setDraft({task:t,original:t})}>
                    <span className="tp-grow">
                        <strong className={t.isCompleted?'tp-done':''}>{t.title}</strong>
                        <small>{isWish?'心愿 · ':''}{audienceLabel(t,characters)}</small>
                    </span>
                    {time&&<span className="tp-time">{time}</span>}<CaretRight size={14}/>
                </button>
            </div>
            {isWish&&t.isCompleted&&recipients(t).length>0&&<button className="tp-link tp-stamp" onClick={()=>setLetterId(t.id)}>
                <NotePencil size={16}/>{Object.keys(t.feedback||{}).length?'翻看回笺':'请 TA 写一封回笺'}
            </button>}
        </div>;
    }
    function albumRow(a:Anniversary){
        const person=characters.find(c=>c.id===a.charId);
        return <button className="tp-open tp-event" key={a.id} onClick={()=>openAlbum(a)}>
            <Heart weight="fill" size={20}/><span className="tp-grow"><strong>{a.title}</strong><small>{person?.name||'原角色'} · 纪念日</small></span><CaretRight size={14}/>
        </button>;
    }

    const daily=onDay(tasks,day);
    const anniversaries=eventsOn(day,events);
    const future=[1,2,3].map(offset=>addLocalDays(today,offset)).filter(d=>d>day)
        .map(d=>({date:d,items:onDay(tasks,d).filter(t=>!t.isCompleted),special:eventsOn(d,events)}))
        .filter(g=>g.items.length+g.special.length>0);
    const wishes=tasks.filter(t=>t.kind!=='personal').sort((a,b)=>(b.completedAt||b.createdAt)-(a.completedAt||a.createdAt));
    const archive=page==='wish'?wishes.filter(t=>t.isCompleted):tasks.filter(t=>t.kind==='personal'&&t.deadline&&t.deadline<today)
        .sort((a,b)=>b.deadline!.localeCompare(a.deadline!)||b.createdAt-a.createdAt);
    const still=wishes.filter(t=>!t.isCompleted);
    const albumHistory=wishes.filter(t=>t.isCompleted&&taskVisibleTo(t,selected));
    const captions={today:'给自己留点时间。',tomorrow:'明天，慢慢来。',wish:'想做的事，慢慢攒。',month:'翻到想念的那一天。',album:'这些日子，值得记住。'};

    return <div className="tp-app tp-palette" data-tone={theme}>
        <header className="tp-top">
            <div className="tp-row">
                <button className="tp-icon" aria-label="返回桌面" onClick={closeApp}><CaretLeft size={21} weight="bold"/></button>
                <h1 className="tp-grow">时光契约</h1>
                <button className="tp-pill" aria-label={page==='album'?'添加纪念日':page==='wish'?'新建心愿':'新建个人日程'} onClick={newEntry}>
                    <Plus size={15} weight="bold"/>{page==='album'?'纪念日':page==='wish'?'许个愿':'记一笔'}
                </button>
                <button aria-label="时光契约设置" className="tp-icon" onClick={()=>setSettings('')}><GearSix size={23}/></button>
            </div>
        </header>
        <main className="tp-main" ref={main}>
            {page!=='month'&&<div className="tp-cover">
                <div className="tp-rings" aria-hidden="true"/>
                <div className="tp-covertext">
                    <span>{date.getFullYear()} · {date.toLocaleDateString('zh-CN',{month:'long'})}</span>
                    <div className="tp-day"><strong>{date.getDate()}</strong>星期{'日一二三四五六'[date.getDay()]}</div>
                    <p>{captions[page]}</p>
                </div>
                <TimeLeopard picture={art.picture} change={()=>setArtOpen(true)}/>
            </div>}
            <nav className="tp-nav">{pages.map(([id,label])=><button key={id} aria-pressed={page===id}
                onClick={()=>switchPage(id,id==='month'?day:undefined)}>{label}</button>)}</nav>
            <div className="tp-stack">
                {error&&<button className="tp-error" onClick={reload}>{error} 重试</button>}
                {page==='today'&&<PactNotes/>}
                {page==='month'&&<PactCalendar today={today} day={day} select={setChosen} tasks={tasks} entries={events}/>}
                {ready&&page!=='album'&&page!=='wish'&&<>
                    {page==='month'&&<h3>{shortDate(day)}</h3>}
                    <section className="tp-list">
                        {daily.map(t=>taskRow(t))}
                        {anniversaries.map(albumRow)}
                        {!daily.length&&!anniversaries.length&&<button className="tp-empty" onClick={newEntry}>
                            <CalendarBlank size={25}/>{day===today?'今天还没有安排，记一件小事吧。':'这一天还空着，记一件小事吧。'}
                        </button>}
                    </section>
                    {page!=='month'&&!!future.length&&<section className="tp-soon">
                        <h3><Sparkle weight="fill"/>接下来几天</h3>
                        {future.map(group=><div key={group.date}>
                            <button className="tp-link" onClick={()=>switchPage('month',group.date)}>{shortDate(group.date)} ›</button>
                            {group.items.map(t=>taskRow(t))}{group.special.map(albumRow)}
                        </div>)}
                    </section>}
                    {page==='today'&&!!still.length&&<button className="tp-open tp-soon" onClick={()=>switchPage('wish')}>
                        <Heart size={19}/><span className="tp-grow"><small>心愿单 · {still.length}</small><strong>{still[0].title}</strong></span><CaretRight/>
                    </button>}
                </>}
                {ready&&page==='wish'&&<section className="tp-list">
                    {still.map(t=>taskRow(t,true))}
                    {!still.length&&<button className="tp-empty" onClick={newEntry}><Heart size={25}/>不设期限，也可以许愿。</button>}
                </section>}
                {ready&&(page==='month'||page==='wish')&&!!archive.length&&<section className="tp-list">
                    <button className="tp-open tp-section" aria-expanded={history} onClick={()=>setHistory(!history)}>
                        {page==='wish'?'已实现的心愿':'往日安排'} · {archive.length}<span>{history?'收起':'展开'}</span>
                    </button>
                    {history&&archive.slice(0,limit).map(t=>taskRow(t,true))}
                    {history&&limit<archive.length&&<button className="tp-link" onClick={()=>setLimit(limit+15)}>再翻 15 条</button>}
                </section>}
                {page==='album'&&<>
                    <AnniversarySpace characters={characters} entries={events} selectedId={selected} onSelect={setOwner} today={today}
                        adding={adding} onCloseAdd={()=>setAdding(false)} onChanged={reload} onMutated={syncAlbum} onError={showError}
                        jumpId={jump} onJumped={()=>setJump(undefined)} onThought={a=>requestLetter(a,a.charId)} pendingId={pending} letterError={letterError}/>
                    {!!albumHistory.length&&<details className="tp-list"><summary>TA 陪我实现的心愿 · {albumHistory.length}</summary>
                        {albumHistory.map(t=>taskRow(t,true))}</details>}
                </>}
            </div>
        </main>
        {draft&&<PactEditor draft={draft} close={()=>setDraft(null)} saved={afterSave}/>}
        {wish&&<PactSheet title="心愿回笺" close={()=>setLetterId('')}>
            <div className="tp-stack">
                <h3>{wish.title}</h3><small>点选一位角色，请 TA 写一封回笺。只收在这本手帐里。</small>
                {letterError?.id===wish.id&&<p role="alert" className="tp-error">{letterError.message}</p>}
                {recipients(wish).map(c=><section className="tp-soon" key={c.id}>
                    <div className="tp-row"><strong>{c.name}</strong><button className="tp-link" disabled={!!pending}
                        onClick={()=>requestLetter(wish,c.id)}>{pending===c.id?'落笔中…':wish.feedback?.[c.id]?'再写一封':'请 TA 写一句'}</button></div>
                    {wish.feedback?.[c.id]&&<p>{wish.feedback[c.id]}</p>}
                </section>)}
            </div>
        </PactSheet>}
        {artOpen&&<PactSheet title="换张插画" close={()=>setArtOpen(false)}><PictureChoice {...art}/></PactSheet>}
        {settings!==null&&<PactSettings theme={theme} hint={settings} close={()=>setSettings(null)} changeTheme={setTheme} art={art}/>}
    </div>;
}
