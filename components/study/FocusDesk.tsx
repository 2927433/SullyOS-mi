import React,{useEffect,useRef,useState} from 'react';
import {ArrowRight,BookOpenText,CaretDown,Clock,Hourglass,Leaf,PaperPlaneTilt,Pause,Play,Plus,Users,Check,PencilSimple,Timer} from '@phosphor-icons/react';
import type {CharacterProfile,StudyCourse,Task} from '../../types';
import {useOS} from '../../context/OSContext';
import {useStudyRequest} from '../../utils/studyApi';
import {askFocus,finishFocus,focusPacts,focusView,getFocusMode,pauseFocus,resumeFocus,setFocusMode,startFocus,type FocusMode,type FocusSession} from '../../utils/studyFocus';
import {studyTime} from '../../utils/studyJournal';
import otter from './otter.svg';

const modes=[['quiet','安静陪伴'],['occasional','偶尔聊聊'],['supervise','轻轻督促']] as const;
const topics=['学习日语','阅读','工作','画画','写小说','整理'];
const problem=(e:unknown)=>e instanceof Error?e.message:'暂时没能打开自习室，请再试一次';

export function Cover({today,total,partner,shared}:{today:string;total:number;partner?:string;shared:number}){
    const parts=today.split('-');
    return <section className="ot-cover">
        <div className="ot-tape"/>
        <div className="ot-hero-copy">
            <div><Leaf size={16} weight="duotone"/>{+parts[1]} 月 {+parts[2]} 日 · 周{'日一二三四五六'[new Date(today+'T12:00:00').getDay()]}</div>
            <h2>今天专注了</h2>
            <p><b>{Math.floor(total/60000)}</b> 分钟</p>
            <small>{partner?'和 '+partner+' 累计 '+studyTime(shared):'慢慢来，坐一会儿吧'}</small>
        </div>
        <img src={otter} alt="趴在书上抱着铅笔的小水獭"/>
    </section>;
}

type Props={char?:CharacterProfile;settings:()=>void;last?:StudyCourse;learn:(id?:string)=>void;
    start:(v:FocusSession)=>void;locking:(v:boolean)=>void};
export function Prepare({char,settings,last,learn,start,locking}:Props){
    const {request,ready}=useStudyRequest();
    const [mode,choose]=useState<FocusMode>(()=>getFocusMode(char?.id||''));
    const [pacts,setPacts]=useState<Task[]>([]);
    const [topic,setTopic]=useState('');
    const [pact,setPact]=useState('');
    const [minutes,setMinutes]=useState(25);
    const [custom,setCustom]=useState('');
    const [waiting,busy]=useState(false);
    const [error,setError]=useState('');
    const current=useRef<AbortController|null>(null);
    useEffect(()=>{
        let alive=true;
        focusPacts(char?.id).then(v=>{if(alive)setPacts(v);}).catch(()=>{});
        return ()=>{alive=false;current.current?.abort();};
    },[char?.id]);
    const begin=async(invite:boolean)=>{
        if(current.current)return;
        if(invite&&!ready('focus'))return settings();
        const controller=new AbortController();
        current.current=controller;
        setError('');busy(true);locking(true);
        try{
            const length=minutes<0?Number(custom):minutes;
            if(minutes<0&&!length)throw new Error('请输入 1～1440 分钟');
            const session=await startFocus({char:invite?char:undefined,minutes:length,topic:topic.trim()||'自由自习',
                pactId:pact||undefined,mode,request,signal:controller.signal});
            if(!controller.signal.aborted)start(session);
        }catch(e){if(!controller.signal.aborted)setError(problem(e));}
        finally{current.current=null;busy(false);locking(false);}
    };
    return <>
        <fieldset className="ot-card ot-stack ot-form" disabled={waiting}>
            <div className="ot-row">
                <h2 className="ot-heading ot-grow"><PencilSimple weight="duotone"/>这次想做什么？</h2>
                {pacts.length>0&&<label className="ot-pick">时光契约<CaretDown size={12}/>
                    <select aria-label="从时光契约选择" value={pact} onChange={e=>{
                        setPact(e.target.value);setTopic(pacts.find(t=>t.id===e.target.value)?.title.trim()||'');
                    }}><option value="">自由填写</option>{pacts.map(t=><option value={t.id} key={t.id}>{t.title}</option>)}</select>
                </label>}
            </div>
            <input className="ot-field" aria-label="专注内容" value={topic} maxLength={500} placeholder="写下想做的事，或随心坐一会儿" onChange={e=>{setTopic(e.target.value);setPact('');}}/>
            <div className="ot-pills">{topics.map(t=><button key={t} aria-pressed={!pact&&topic===t} onClick={()=>{setTopic(t);setPact('');}}>{t}</button>)}</div>
            <div className="ot-rule"/>
            <div className="ot-row"><h2 className="ot-heading ot-grow"><Clock weight="duotone"/>专注时长</h2>
                <button className="ot-pick" aria-pressed={minutes===0} onClick={()=>setMinutes(minutes===0?25:0)}><Timer size={16}/>{minutes===0?'切回倒计时':'正计时'}</button>
            </div>
            {minutes===0?<div className="ot-watch">从 00:00 开始，想停就停</div>:<div className="ot-length">
                {[15,25,45,60,-1].map(n=><button key={n} aria-pressed={minutes===n} onClick={()=>setMinutes(n)}>
                    {n<0?<><Plus size={18}/><small>自定义</small></>:<><b>{n}</b><small>分钟</small></>}
                </button>)}
            </div>}
            {minutes===-1&&<input className="ot-field" aria-label="自定义分钟" type="number" inputMode="numeric" min="1" max="1440" value={custom} onChange={e=>setCustom(e.target.value)} placeholder="1 ～ 1440 分钟"/>}
            {char&&<div className="ot-modes" aria-label="陪伴方式">{modes.map(([key,name])=>
                <button aria-pressed={mode===key} key={key} onClick={()=>{choose(key);setFocusMode(char.id,key);}}>{name}</button>)}</div>}
            {error&&<p className="ot-error" role="alert">{error}</p>}
            <div className="ot-buttons">
                {char&&<button className="ot-action" onClick={()=>begin(true)}><Users size={19}/>{waiting?'正在等回复…':'邀请 TA 陪我'}</button>}
                <button className={char?'ot-soft':'ot-action'} onClick={()=>begin(false)}>{char?'自己计时':'开始自习'}</button>
            </div>
        </fieldset>
        {waiting&&<button className="ot-soft" onClick={()=>current.current?.abort()}>取消</button>}
        {char&&<button className="ot-shortcut ot-row" disabled={waiting} onClick={()=>learn(last?.id)}>
            <BookOpenText size={25} weight="duotone"/>
            <span className="ot-grow"><strong>{last?'继续上次的课':'一起学'}</strong>
                <small>{last?last.title+' · '+last.totalProgress+'%':'和 '+char.name+' 做同桌，试试日语点单'}</small></span>
            <ArrowRight size={17}/>
        </button>}
    </>;
}

function clock(value:number){
    const seconds=Math.max(0,Math.ceil(value/1000)),h=Math.floor(seconds/3600);
    return [...(h?[h]:[]),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}

export function Session({session:s,char,change,settings,visible}:{session:FocusSession;char?:CharacterProfile;
    change:(next:FocusSession|null)=>void;settings:()=>void;visible:boolean}){
    const {addToast}=useOS();
    const {request,ready}=useStudyRequest();
    const [,setNow]=useState(0);
    const [question,type]=useState('');
    const [error,setError]=useState('');
    const [pending,setPending]=useState('');
    const guard=useRef<AbortController|null>(null);
    const view=focusView(s);
    useEffect(()=>{
        const refresh=()=>setNow(Date.now());
        const tick=window.setInterval(refresh,1000);
        document.addEventListener('visibilitychange',refresh);
        return ()=>{window.clearInterval(tick);document.removeEventListener('visibilitychange',refresh);guard.current?.abort();};
    },[]);
    async function act(action:'ask'|'end'|'toggle'){
        if(guard.current)return;
        const controller=new AbortController();
        guard.current=controller;setPending(action);setError('');
        try{
            if(action==='end'){
                const r=await finishFocus(s);
                change(null);addToast('这次专注了 '+studyTime(r.durationMs),'success');
            }else if(action==='toggle')change(await (s.paused?resumeFocus(s):pauseFocus(s)));
            else if(char&&question.trim()){
                if(!ready('focus'))return settings();
                change(await askFocus(s,char,request,question,controller.signal));type('');
            }
        }catch(e){if(!controller.signal.aborted)setError(problem(e));}
        finally{guard.current=null;setPending('');}
    }
    useEffect(()=>{
        if(!view.done)return;
        if(pending==='ask')guard.current?.abort();
        if(!pending&&!error)void act('end');
    },[view.done,pending,error]);
    if(!visible)return null;
    return <section className="ot-card ot-stack ot-live">
        <img alt="" src={otter}/>
        <h2>{s.topic}</h2>
        <p>{s.charId&&char?char.name+' · ':''}{view.status}</p>
        <strong role="timer">{clock(s.minutes?view.remainingMs:Math.floor(view.elapsedMs/1000)*1000)}</strong>
        {s.minutes>0&&<progress max={s.minutes*60000} value={view.elapsedMs}/>}
        <div className="ot-buttons">
            {!view.done&&<button className="ot-action" disabled={!!pending} onClick={()=>act('toggle')}>{s.paused?<Play/>:<Pause/>}{s.paused?'继续':'暂停'}</button>}
            <button className="ot-soft" disabled={!!pending} onClick={()=>act('end')}><Check/>结束自习</button>
        </div>
        {view.present&&s.activity&&<div className="ot-row"><Hourglass size={18}/>{char?.name} · {s.activity}</div>}
        {view.lines.map((line,i)=><p className={'ot-line '+line.role} key={i}>{line.text}</p>)}
        {char&&view.present&&!s.paused&&<form className="ot-row" onSubmit={e=>{e.preventDefault();void act('ask');}}>
            <input className="ot-field ot-grow" aria-label="悄悄话" value={question} disabled={!!pending} onChange={e=>type(e.target.value)} placeholder="和 TA 说句话…" maxLength={1000}/>
            <button className="ot-soft" aria-label="发送" disabled={!!pending||!question.trim()}><PaperPlaneTilt size={19}/></button>
        </form>}
        {pending==='ask'&&<button className="ot-soft" onClick={()=>guard.current?.abort()}>取消等待</button>}
        {error&&<p className="ot-error" role="alert">{error}</p>}
    </section>;
}
