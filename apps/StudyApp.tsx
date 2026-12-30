import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {BookOpen,CaretDown,CaretLeft,GearSix,Notebook,NotePencil,Timer,Users,X} from '@phosphor-icons/react';
import {AppID,type CharacterProfile,type StudyCourse} from '../types';
import {useOS} from '../context/OSContext';
import {useAppShortcut} from '../utils/appShortcutLaunch';
import {useLocalBackHandler} from '../hooks/useLocalBackHandler';
import {handleLocalBack} from '../utils/localBackHandlers';
import {useLocalDateKey} from '../hooks/useLocalDateKey';
import {fitEditorViewport} from '../utils/fitEditorViewport';
import {DB} from '../utils/db';
import {focusHistory,loadFocus,type FocusRecord,type FocusSession} from '../utils/studyFocus';
import {legacyStudyLine,SAVED_LINE,SHARED_LINE,storeStudyOptions,studyLine,studyOptions} from '../utils/studyApi';
import {filterCharactersByGroup,GROUP_FILTER_UNGROUPED,sortCharacterGroups} from '../components/character/CharacterGroupFilter';
import TokenImg from '../components/os/TokenImg';
import {Cover,Prepare,Session} from '../components/study/FocusDesk';
import StudyClass from '../components/study/StudyClass';
import StudyPractice from '../components/study/StudyPractice';
import StudyGrowth from '../components/study/StudyGrowth';
import '../components/study/otter.css';

const tabs=[['陪伴自习',Timer],['私人课堂',BookOpen],['练习册',NotePencil],['成长手帐',Notebook]] as const;
function Settings({close}:{close:()=>void}){
    const {apiPresets}=useOS();
    const [opts,set]=useState(studyOptions);
    const [error,setError]=useState('');
    const dialog=useRef<HTMLDialogElement>(null),body=useRef<HTMLDivElement>(null);
    useLayoutEffect(()=>{
        const sheet=dialog.current!;
        sheet.showModal();
        const cleanup=fitEditorViewport(sheet,body.current!,'ot');
        return ()=>{cleanup();sheet.close();};
    },[]);
    useLocalBackHandler(()=>{close();return true;},90);
    const save=()=>{
        try{
            if(opts.tutor)studyLine('tutor',opts,apiPresets);
            if(opts.focus)studyLine('focus',opts,apiPresets);
            storeStudyOptions(opts);
            close();
        }catch(e){setError(e instanceof Error?e.message:'没有保存成功');}
    };
    return <dialog ref={dialog} className="ot-sheet" aria-label="自习室设置" onCancel={e=>{e.preventDefault();close();}}>
        <div className="ot-stack">
            <div className="ot-row"><h2 className="ot-heading ot-grow">自习室设置</h2>
                <button aria-label="关闭设置" onClick={close}><X size={22}/></button>
            </div>
            <div className="ot-stack ot-options" ref={body}>
                <p>使用系统设置里保存的 API 方案。自己计时、回看课程和复习都可以离线使用。</p>
                {(['focus','tutor'] as const).map(kind=>{
                    const name=kind==='focus'?'陪伴':'教学';
                    const prompt=kind==='focus'?'focusPrompt':'tutorPrompt';
                    return <section className="ot-card ot-stack" key={kind}>
                        <label>{name} API
                            <select className="ot-field" value={opts[kind]} onChange={e=>set({...opts,[kind]:e.target.value})}>
                                <option value="">暂不使用</option>
                                {kind==='focus'&&<option value={SHARED_LINE}>和教学相同</option>}
                                {legacyStudyLine()&&<option value={SAVED_LINE}>原自习室专用方案</option>}
                                {apiPresets.map(p=><option key={p.id} value={p.id}>{p.name} · {p.config.model}</option>)}
                                {opts[kind]&&![SHARED_LINE,SAVED_LINE].includes(opts[kind])&&!apiPresets.some(p=>p.id===opts[kind])&&
                                    <option value={opts[kind]} disabled>原方案已删除，请重新选择</option>}
                            </select>
                        </label>
                        <label>{name}偏好 · 选填
                            <textarea className="ot-field" rows={3} maxLength={1400} placeholder={kind==='focus'?'比如，偶尔说句话就好':'比如，日语例句请附上假名读音'} value={opts[prompt]} onChange={e=>set({...opts,[prompt]:e.target.value})}/>
                        </label>
                    </section>;
                })}
                <p>邀请和计时中的悄悄话各用一次陪伴方案。计时中不会自动再次请求。课堂、出题和点评使用教学方案。</p>
            </div>
            {error&&<p className="ot-error" role="alert">{error}</p>}
            <button className="ot-action" onClick={save}>保存设置</button>
        </div>
    </dialog>;
}

function Partner({char,select}:{char:CharacterProfile;select:(id:string)=>void}){
    const {characters,characterGroups=[]}=useOS();
    const options=(list:CharacterProfile[])=>list.map(c=><option key={c.id} value={c.id}>{c.name}</option>);
    return <label className="ot-partner ot-row">
        <span className="ot-avatar">{char.name.slice(0,1)}{char.avatar&&<TokenImg key={char.id} alt="" value={char.avatar} onError={e=>{e.currentTarget.hidden=true;}}/>}</span>
        <strong className="ot-grow">{char.name}</strong><small>切换同桌</small><CaretDown size={14}/>
        <select aria-label="选择同桌" value={char.id} onChange={e=>select(e.target.value)}>
            {characterGroups.length?[...sortCharacterGroups(characterGroups),{id:GROUP_FILTER_UNGROUPED,name:'未分组'}].map(g=>{
                const list=filterCharactersByGroup(characters,characterGroups,g.id);
                return list.length?<optgroup key={g.id} label={g.name}>{options(list)}</optgroup>:null;
            }):options(characters)}
        </select>
    </label>;
}

export default function StudyApp(){
    const {characters,activeCharacterId,closeApp,addToast}=useOS();
    const [tab,go]=useState(0);
    const [owner,select]=useState(activeCharacterId||'');
    const char=characters.find(c=>c.id===owner)||characters[0];
    const [settings,edit]=useState(false);
    const [nested,setNested]=useState(false);
    const [openId,open]=useState<string>();
    const [together,pair]=useState(false);
    const [quiz,practice]=useState<StudyCourse>();
    const [session,setSession]=useState<FocusSession|null>();
    const [locked,lock]=useState(false);
    const [rows,setRows]=useState<FocusRecord[]>([]);
    const [books,setBooks]=useState<StudyCourse[]>([]);
    const [revision,reload]=useState(0);
    const today=useLocalDateKey();
    const area=useRef<HTMLElement>(null);
    const changed=useCallback(()=>reload(n=>n+1),[]);
    const consumed=useCallback(()=>{open(undefined);pair(false);practice(undefined);},[]);
    const choose=useCallback((page:number)=>{
        consumed();setNested(false);go(page);
        if(area.current)area.current.scrollTop=0;
    },[consumed]);
    const learn=(id?:string)=>{choose(1);open(id);pair(!id);};
    useAppShortcut(AppID.Study,intent=>{
        if(intent.characterId)select(intent.characterId);
        choose(1);
    });
    useLocalBackHandler(()=>{choose(0);return true;},10,tab!==0&&!nested);
    useEffect(()=>{
        let active=true;
        loadFocus().then(value=>{if(active)setSession(value);}).catch(()=>{if(active){setSession(null);addToast('自习记录暂时无法读取','error');}});
        return ()=>{active=false;};
    },[]);
    useEffect(()=>{
        let active=true;
        Promise.all([DB.getAllCourses(),focusHistory()]).then(([courses,history])=>{
            if(active){setBooks(courses);setRows(history);}
        }).catch(()=>{if(active)addToast('暂时无法读取学习记录','error');});
        return ()=>{active=false;};
    },[revision,today]);
    useLayoutEffect(()=>{if(area.current)area.current.scrollTop=0;},[nested,owner,session?.id]);
    const change=(s:FocusSession|null)=>{setSession(s);if(!s)changed();};
    const show=()=>edit(true);
    const current=!!session&&tab===0;
    const total=rows.reduce((n,r)=>n+r.days.filter(d=>d.date===today).reduce((acc,d)=>acc+d.durationMs,0),0);
    const shared=char?rows.reduce((n,r)=>n+(r.charId===char.id?r.togetherMs:0),0):0;
    const last=char?books.filter(c=>c.charId===char.id&&c.totalProgress<100)
        .sort((a,b)=>(b.updatedAt||b.createdAt)-(a.updatedAt||a.createdAt))[0]:undefined;
    return <div className="ot-app">
        <header><div className="ot-row">
            <button aria-label="返回" onClick={()=>{if(!handleLocalBack())closeApp();}}><CaretLeft weight="bold" size={21}/></button>
            <h1 className="ot-grow">{tab===0?'自习室':tabs[tab][0]}</h1>
            <button aria-label="自习室设置" onClick={show}><GearSix size={23}/></button>
        </div></header>
        <main className="ot-main" ref={area}>
            <div className="ot-stack ot-wrap">
                {tab===0&&!session&&<Cover today={today} total={total} shared={shared} partner={char?.name}/>}
                {!nested&&!current&&char&&!locked&&<Partner char={char} select={select}/>}
                {session&&<Session session={session} char={characters.find(c=>c.id===session.charId)} change={change} settings={show} visible={current}/>}
                {tab===0&&session===null&&<Prepare key={char?.id} char={char} last={last} learn={learn} start={change} locking={lock} settings={show}/>}
                {tab===1&&char&&<>
                    {!nested&&<button className="ot-pair ot-row" onClick={()=>learn()}>
                        <Users weight="duotone" size={30}/><span className="ot-grow"><strong>一起学</strong>
                            <small>同一节课，两份进度，各自慢慢来。</small></span><span>出发 →</span>
                    </button>}
                    <StudyClass key={char.id} char={char} openId={openId} together={together} consumed={consumed}
                        practice={c=>{choose(2);practice(c);}} settings={show} changed={changed} nested={setNested}/>
                </>}
                {tab===2&&char&&<StudyPractice char={char} course={quiz} consumed={consumed} settings={show} changed={changed} nested={setNested}/>}
                {!char&&(tab===1||tab===2)&&<div className="ot-card">先去通讯录认识一位同桌吧。</div>}
                {tab===3&&<StudyGrowth char={char} today={today} courses={books} rows={rows}/>}
            </div>
        </main>
        {!nested&&<nav aria-label="自习室导航">{tabs.map(([label,Icon],i)=><button key={label} disabled={locked}
            aria-current={i===tab?'page':undefined} onClick={()=>choose(i)}>
            <span><Icon weight={tab===i?'duotone':'regular'} size={23}/></span>{label}
        </button>)}</nav>}
        {settings&&<Settings close={()=>edit(false)}/>}
    </div>;
}
