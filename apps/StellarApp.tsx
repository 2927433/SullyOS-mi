import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowClockwise, BookmarkSimple, BookOpen, CaretLeft, CaretRight, Check, Compass, EnvelopeSimple,
    GearSix, Heart, MoonStars, PencilSimple, PaperPlaneTilt, Sparkle, StarFour, Trash, X,
} from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import { AppID, type CharacterProfile } from '../types';
import { useLocalDateKey } from '../hooks/useLocalDateKey';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { fitEditorViewport } from '../utils/fitEditorViewport';
import { getLocalDateKey, parseLocalDateKey } from '../utils/localDate';
import { readBirth, writeBirth } from '../utils/stellarSigns';
import { aspects, type Birth, type Placement } from '../utils/stellarChart';
import { placements, describeSky, formatSpot, topics, questions, pairAspects } from '../utils/stellarReading';
import { readStellar, stellarApiIssue, openStellarPresets } from '../utils/stellarAi';
import { getStellarEnabled, setStellarEnabled, getStellarSecrets, deleteStellarSecret, shareStellar } from '../utils/stellarChat';
import { dailyFor, loadBook, bookEvent, stellarKey, writeReading, editEntry, UnsavedReading, type Entry } from '../utils/stellarBook';
import SkyWheel from '../components/stellar/SkyWheel';
import { CatSky, Orbits, Constellation, Portrait } from '../components/stellar/Observatory';
import BirthEditor from '../components/stellar/BirthEditor';
import ReadingText from '../components/stellar/ReadingText';
import './StellarApp.css';

const pages={home:'星测',chart:'星盘档案',pair:'双人合盘',book:'星光收藏册',quiz:'星座小测试',secret:'TA 的观星记录'};
const nav=[['home','今日',MoonStars],['chart','星盘',Compass],['pair','合盘',Heart],['book','收藏册',BookOpen]] as const;
const kinds={daily:'今日星笺',synastry:'双人合盘',quiz:'星座小测试'};
const modals={settings:'星测设置',birth:'出生资料',reader:'阅读星笺',share:'分享到聊天',remove:'删除记录',removeSecret:'删除观星记录'};
const topicLabels=['互相吸引','谁更爱吃醋','冷战与和好','没说出口的需求','同居日常','彼此的默契'];
const bodies=[['太阳','自我与表达'],['月亮','情绪与需要'],['上升','第一印象'],['金星','爱与审美'],['火星','行动方式']];
type Page=keyof typeof pages;
type Sheet=keyof typeof modals;
const sun=(points:Placement[])=>points.find(p=>p.body==='太阳')?.sign;
function localSetting(key:string) {
    try {return localStorage.getItem(key) || ''}catch{return ''}
}
function ProfileSelect({label,members,id,change,placeholder='选择角色'}:{
    label:string;members:CharacterProfile[];id:string;change:(id:string)=>void;placeholder?:string;
}){
    const member=members.find(c=>c.id===id);
    return <label className="st-select">
        <Portrait owner={member}/><span>{member?.name||placeholder}</span><CaretRight/>
        <select value={id} aria-label={label} onChange={e=>change(e.target.value)}>
            <option value="">{placeholder}</option>
            {members.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
    </label>
}

function Panel({title,exit,busy,children}:{title:string;exit:()=>void;busy:boolean;children:React.ReactNode}){
    const ref=useRef<HTMLDialogElement>(null), body=useRef<HTMLDivElement>(null);
    useEffect(()=>{
        const dialog=ref.current!;
        dialog.showModal();
        const clean=fitEditorViewport(dialog,body.current!,'st');
        return ()=>{clean();dialog.close()};
    },[]);
    return <dialog className="st-sheet" ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();exit()}}>
        <div className="st-bar"><h2>{title}</h2><button className="st-icon" disabled={busy} aria-label="关闭" onClick={exit}><X/></button></div>
        <div ref={body} className="st-panel">{children}</div>
    </dialog>
}

export default function StellarApp(){
    const {isDataLoaded,characters,userProfile,apiPresets,closeApp,openApp,setActiveCharacterId}=useOS();
    const today=useLocalDateKey();
    const stamp=parseLocalDateKey(today)!;
    const [page,setPage]=useState<Page>('home');
    const [sheet,setSheet]=useState<Sheet>();
    const [api,setApi]=useState(()=>localSetting(stellarKey));
    const [presetFor,setPresetFor]=useState('');
    const [charId,setCharId]=useState('');
    const [chartFor,setChartFor]=useState('');
    const [editFor,setEditFor]=useState('');
    const [revision,refresh]=useState(0);
    const [topic,setTopic]=useState(0);
    const [quiz,setQuiz]=useState(questions[0]);
    const [list,setList]=useState<Entry[]>();
    const [bookError,setBookError]=useState('');
    const [reload,retry]=useState(0);
    const [view,setView]=useState<Entry>();
    const [recipient,setRecipient]=useState('');
    const [reveal,setReveal]=useState('');
    const [toRemove,setToRemove]=useState('');
    const [filterId,setFilterId]=useState('');
    const [byKind,setByKind]=useState('');
    const [byDate,setByDate]=useState('');
    const [kept,setKept]=useState(false);
    const [limit,setLimit]=useState(15);
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');
    const lock=useRef(false);
    const member=characters.find(c=>c.id===charId);
    const editing=characters.find(c=>c.id===editFor);
    const selected=characters.find(c=>c.id===chartFor);
    const profile=useMemo(()=>readBirth(),[revision]);
    const myStars=useMemo(()=>placements(profile),[profile]);
    const theirs=useMemo(()=>member ? readBirth(member.id):{date:''},[member?.id,revision]);
    const otherStars=useMemo(()=>placements(theirs),[theirs]);
    const activeBirth=useMemo(()=>selected?readBirth(selected.id):profile,[profile,selected?.id]);
    const points=useMemo(()=>selected?placements(activeBirth):myStars,[selected?.id,activeBirth,myStars]);
    const current=list && dailyFor(list,today);
    const entry=view && (list?.find(e=>e.id===view.id)||view);
    const apiIssue=stellarApiIssue(api,apiPresets);
    const [secretVersion,redraw]=useState(0);
    const secrets=useMemo(()=>member ? getStellarSecrets(member.id):[],[member?.id,secretVersion]);
    const tried=member && getStellarEnabled(member.id);
    const owners=useMemo(()=>characters.map(({id,name})=>({id,name})),[characters]);
    useEffect(()=>{
        if (!isDataLoaded) return;
        let live=true;
        let pending=0;
        const sync=()=>{
            const n=++pending;
            loadBook(owners).then(entries=>{
                if (live && n===pending){setList(entries);setBookError('')}
            }).catch(()=>{if (live && n===pending)setBookError('星笺读取失败，原记录已保留')});
        };
        sync();
        window.addEventListener(bookEvent,sync);
        return ()=>{live=false;window.removeEventListener(bookEvent,sync)};
    },[isDataLoaded,owners,reload]);
    useEffect(()=>{
        const changed=()=>redraw(n=>n+1);
        const update=(event:StorageEvent)=>{
            if (event.key && !event.key.startsWith('stellar:') && !event.key.startsWith('sully:stellar:')) return;
            refresh(n=>n+1);changed();setApi(localSetting(stellarKey));
        };
        window.addEventListener('stellar-secret-change',changed);
        window.addEventListener('storage',update);
        return ()=>{window.removeEventListener('stellar-secret-change',changed);window.removeEventListener('storage',update)};
    },[]);

    useEffect(()=>{
        if(error) document.querySelector('.st-app [role=alert]')?.scrollIntoView({block:'nearest'});
    },[error]);

    function go(next:Page) {
        setPage(next);setSheet(undefined);setError('');setLimit(15);
    }
    function show(next?:Sheet){setError('');setSheet(next)}
    function back(){
        if(lock.current)return true;
        if(sheet){show(sheet==='remove'||sheet==='share'?'reader':undefined);return true}
        if(page!=='home'){go('home');return true}
        return false;
    }
    useLocalBackHandler(back,30);
    function changeChar(id:string){setCharId(id);setReveal('');setError('')}
    function edit(id=''){setEditFor(id);show('birth')}
    function storeProfile(b:Birth){
        if(editFor && !editing){setError('角色已不在通讯录中');return}
        try {
            writeBirth(editFor,b,sun(placements(b)));
            refresh(n=>n+1);show();
        }catch{setError('出生资料未能保存，请检查本机存储空间')}
    }
    function open(entry:Entry){
        setView(entry);setRecipient(entry.charId||'');show('reader');
    }
    async function run(job:()=>Promise<void>){
        if(lock.current)return;
        lock.current=true;setBusy(true);setError('');
        try{await job()}
        catch(e){
            if(e instanceof UnsavedReading)open(e.entry);
            setError(e instanceof Error ? e.message : '操作失败，请稍后再试');
        }finally{lock.current=false;setBusy(false)}
    }
    function generate(kind:Entry['kind']){
        const daily=kind==='daily';
        const partner=daily ? undefined : member;
        if(daily&&current)return open(current);
        if(daily&&!profile.date)return edit();
        if((kind==='synastry'||(!daily&&charId))&&!partner)return setError('请先选择角色');
        if(kind==='quiz'&&!quiz.trim())return setError('先写一句你想问的吧');
        if(apiIssue)return show('settings');
        const question=daily?'':kind==='quiz'?quiz.trim():topics[topic];
        const title=kind==='daily'?[sun(myStars),'今日星笺'].filter(Boolean).join(' · '):question;
        const date=getLocalDateKey();
        void run(async()=>{
            const sky=describeSky(myStars,partner?otherStars:undefined);
            const record=await writeReading({kind,title,date,charId:partner?.id,charName:partner?.name},
                ()=>readStellar({kind,date,question,sky,member:partner,user:userProfile,apiPresetId:api,apiPresets}));
            open(record);
        });
    }
    const allowRead=!!list && !bookError && !busy;
    const pair=pairAspects(myStars,otherStars);
    const personal=aspects(points,points);
    const canSend=!!entry && (entry.charId ? characters.some(c=>c.id===entry.charId) : entry.kind!=='synastry');
    const filtered=(list||[]).filter(e=>(!byDate||e.date===byDate)&&(!byKind||e.kind===byKind)&&(!kept||e.kept)&&(!filterId||e.charId===filterId));
    const changePartner=<ProfileSelect label="选择观星搭档" id={member?.id||''} change={changeChar} members={characters}/>;
    const summary=(e:Entry)=><button key={e.id} className="st-row" onClick={()=>open(e)}>
        <span className="st-mark">{e.kept?<BookmarkSimple weight="fill"/>:e.kind==='synastry'?<Heart/>:e.kind==='quiz'?<Sparkle/>:<MoonStars/>}</span>
        <span><b>{e.title}</b><small>{[e.date||'旧记录',kinds[e.kind],e.charName].filter(Boolean).join(' · ')}</small></span><CaretRight/>
    </button>;
    const invitation=<button className="st-row" onClick={()=>go('secret')}>
        <span className="st-mark"><EnvelopeSimple/></span>
        <span><b>TA 的观星记录</b><small>谁悄悄来问过星星？</small></span><CaretRight/>
    </button>;
    const dayButton=current?'重读星笺':!profile.date?'点亮我的星盘':apiIssue?'设置独立 API':'拆开今日星笺';
    const home=<>
        <section className="st-hero">
            <CatSky/>
            <div className="st-date">{stamp.getMonth()+1} 月 {stamp.getDate()} 日　·　周{'日一二三四五六'[stamp.getDay()]}</div>
            <h1>今日星笺</h1>
            <button className="st-zodiac" onClick={()=>{setChartFor('');go('chart')}}>
                <StarFour weight="fill"/>{sun(myStars)|| (profile.date?'我的星盘':'等待一颗星')}<CaretRight/>
            </button>
            <button className="st-primary" disabled={!allowRead} onClick={()=>generate('daily')}>{dayButton}</button>
        </section>
        <div className="st-heading"><span/>星空来信<span/></div>
        <button className="st-pair-card" onClick={()=>go('pair')}>
            <div><small>星轨交汇</small><h2>双人合盘</h2><p>看看彼此的默契</p></div>
            <Orbits me={userProfile} them={member}/><CaretRight/>
        </button>
        <div className="st-grid">
            <button onClick={()=>go('quiz')}><Constellation/><h3>星座小测试</h3><p>问点好玩的</p></button>
            <button onClick={()=>go('secret')}><Constellation envelope/><h3>TA 的观星记录</h3><p>翻一翻秘密手记</p></button>
        </div>
        {!!list?.length&&<><div className="st-bar"><h3>最近的星笺</h3><button className="st-link" onClick={()=>go('book')}>查看全部 <CaretRight/></button></div>
            {list.slice(0,2).map(summary)}</>}
    </>;
    const map=<>
        <ProfileSelect label="查看谁的星盘" members={characters} id={selected?.id||''} change={setChartFor} placeholder="我的星盘"/>
        <section className="st-paper st-map">
            <h2>{selected?.name||'我'}的星盘</h2>
            <button className="st-link" onClick={()=>edit(selected?.id)}><PencilSimple/>
                {activeBirth.date?[activeBirth.date,activeBirth.time,activeBirth.place].filter(Boolean).join(' · '):'添加出生资料'}</button>
            <SkyWheel points={points}/>
            {!activeBirth.date?<button className="st-primary" onClick={()=>edit(selected?.id)}>记录生日</button>:<>
                {bodies.map(([body,meaning])=>{
                    const p=points.find(r=>r.body===body);
                    return <div className="st-line" key={body}><b>{body}</b><small>{meaning}</small><strong>{p?formatSpot(p):'待补充'}</strong></div>
                })}
                {points.some(p=>p.degree===undefined)||points.length<5?<p>只标出资料足够的星位。补全出生时间和地点后，可查看上升和相位。</p>:null}
                {activeBirth.date.length===5&&<p>仅按月日估算太阳星座。</p>}
                {!!personal.length&&<div className="st-aspects"><h3>主要相位</h3>{personal.map(p=><p key={p}>{p}</p>)}</div>}
            </>}
        </section>
    </>;
    const withPartner=<>
        {changePartner}
        <section className="st-paper st-together">
            <Orbits key={charId} me={{...userProfile,avatar:userProfile.perCharAvatars?.[charId]||userProfile.avatar}} them={member}/>
            <div className="st-cols">
                <button onClick={()=>edit()}><b>{userProfile.name||'我'}</b><span>{sun(myStars)||'补充生日'} <PencilSimple/></span></button>
                <button disabled={!member} onClick={()=>edit(charId)}><b>{member?.name||'待选择'}</b><span>{sun(otherStars)||(member?'补充生日':'选择角色后点亮')} {member&&<PencilSimple/>}</span></button>
            </div>
            {member&&(pair.length?<div className="st-aspects">{pair.map(p=><p key={p}>{p}</p>)}</div>:
                <p>{myStars.some(p=>p.degree!=null)&&otherStars.some(p=>p.degree!=null)?'两张星盘间暂无紧密的主要相位。':'资料不全时只参考已有星位和相处片段。'}</p>)}
        </section>
        <h3>这次，想了解什么？</h3>
        <div className="st-topics">{topics.map((q,i)=><button key={q} aria-pressed={i===topic} aria-label={q} onClick={()=>setTopic(i)}>{topicLabels[i]}</button>)}</div>
        <p className="st-question">{topics[topic]}</p>
        <button className="st-primary" disabled={!allowRead||!member} onClick={()=>generate('synastry')}>{apiIssue?'设置独立 API':'翻开我们的合盘'}</button>
        <p>只参考所选角色的档案、相关回忆和近期私聊。星象供娱乐，解读不写入记忆。</p>
        {invitation}
    </>;
    const quizPage=<>
        <section className="st-paper st-quiz">
            <Constellation/>
            <h2>向星星提个问题</h2>
            <ProfileSelect label="选一位角色一起测" members={characters} id={member?.id||''} change={changeChar} placeholder="自己测一测"/>
            <textarea className="st-input" rows={3} maxLength={300} aria-label="自定义题目" value={quiz} placeholder="也可以写下自己的题目" onChange={e=>setQuiz(e.target.value)}/>
            <button className="st-primary" disabled={!allowRead||!quiz.trim()} onClick={()=>generate('quiz')}>{apiIssue?'设置独立 API':'看看答案'}</button>
            <p>{member?'只参考 TA 的档案、回忆和近期私聊。':'想问两个人的事，可以先选一位角色。'}</p>
        </section>
        <div className="st-bar"><h3>灵感题库</h3><button className="st-link" onClick={()=>setQuiz(questions[(questions.indexOf(quiz)+1)%questions.length])}><ArrowClockwise/>换个问题</button></div>
        <div className="st-ideas">{questions.map(q=><button key={q} aria-pressed={quiz===q} onClick={()=>{
            setQuiz(q);document.querySelector('.st-scroll')?.scrollTo({top:0});
        }}>{q}{quiz===q?<Check/>:<CaretRight/>}</button>)}</div>
    </>;

    const secret=<>
        {changePartner}
        <section className="st-paper st-secrets">
            <Constellation envelope/>
            <div className="st-bar"><h3>允许 TA 偷偷测合盘</h3>
                <button role="switch" className="st-switch" aria-checked={!!tried} aria-label="允许 TA 偷偷测合盘" disabled={!member}
                    onClick={()=>void run(async()=>setStellarEnabled(charId,!tried))}><span/></button></div>
            <p>{member?'由 TA 自己决定要不要测，最短间隔三天。关闭后仍能读旧手记。':'先选一位角色，每个人的开关和手记都独立。'}</p>
            <p>只在已有私聊回复中顺手写下，不另发请求，不自动写进记忆。</p>
        </section>
        {member&&<><h3>TA 留下的手记 · {secrets.length}</h3>
            {!secrets.length&&<p className="st-empty">信封里还是空的。</p>}
            {secrets.map(note=><article className="st-paper" key={note.id}>
                <button className="st-link" aria-expanded={note.id===reveal} onClick={()=>setReveal(note.id===reveal?'':note.id)}>
                    <EnvelopeSimple/>{new Date(note.at).toLocaleString('zh-CN')} · {note.id===reveal?'收好':'拆开'}
                </button>
                {note.id===reveal&&<><h3>{note.question}</h3><ReadingText text={note.answer}/>
                    <button className="st-link st-danger" onClick={()=>{setToRemove(note.id);show('removeSecret')}}><Trash/>删除这封</button></>}
            </article>)}
        </>}
    </>;
    const book=<>
        <section className="st-paper st-form">
            <div className="st-cols">
                <select aria-label="按类型筛选" value={byKind} onChange={e=>setByKind(e.target.value)}>
                    <option value="">全部类型</option>
                    {Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}
                </select>
                <select aria-label="按角色筛选" value={filterId} onChange={e=>setFilterId(e.target.value)}>
                    <option value="">全部角色</option>
                    {characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
            </div>
            <label>按日期查找<input type="date" value={byDate} onChange={e=>setByDate(e.target.value)}/></label>
            <div className="st-bar"><button className="st-link" aria-pressed={kept} onClick={()=>setKept(!kept)}>
                <BookmarkSimple weight={kept?'fill':'regular'}/>只看收藏</button>
                <button className="st-link" onClick={()=>{setByDate('');setFilterId('');setByKind('');setKept(false);setLimit(15)}}>清空筛选</button></div>
        </section>
        <h3>我的星笺 · {filtered.length}</h3>
        {filtered.slice(0,limit).map(summary)}
        {filtered.length>limit&&<button className="st-link" onClick={()=>setLimit(limit+15)}>再看一些</button>}
        {list&&!filtered.length&&<p className="st-empty">{list.length?'没有符合条件的星笺':'读过的星笺会收在这里。'}</p>}
    </>;
    const settings=<div className="st-form">
        <label>星测独立 API
            <select value={api} onChange={e=>{
                try{localStorage.setItem(stellarKey,e.target.value);setApi(e.target.value);setError('')}
                catch{setError('未能保存 API 选择')}
            }}>
                <option value="">选择一个已保存的方案</option>
                {apiPresets.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
        </label>
        {apiIssue&&<p>{apiIssue}</p>}
        <button className="st-link" onClick={()=>{show();openApp(AppID.Settings)}}>管理 API 方案 <CaretRight/></button>
        <p>今日星笺、合盘和小测试只使用这个方案。重读星笺、排盘和分享都不请求解读。</p>
        <h3>提示词预设</h3>
        <ProfileSelect label="选择预设范围" members={characters} id={presetFor} change={setPresetFor} placeholder="星测通用预设"/>
        <button className="st-link" onClick={()=>{openStellarPresets(presetFor);show();openApp(AppID.Preset)}}>编辑星测预设 <CaretRight/></button>
        <button className="st-row" onClick={()=>go('secret')}><span className="st-mark"><EnvelopeSimple/></span>
            <span><b>TA 偷偷测合盘</b><small>逐个角色开启，默认关闭</small></span><CaretRight/></button>
    </div>;
    const saved=!!list?.some(e=>e.id===entry?.id);
    const reader=entry&&<>
        <small>{[entry.date,kinds[entry.kind],entry.charName].filter(Boolean).join(' · ')}</small>
        <h2>{entry.title}</h2><ReadingText text={entry.text}/>
        {saved&&<div className="st-bar">
            <button className="st-link" aria-pressed={!!entry.kept} onClick={()=>void run(async()=>setList(await editEntry(entry.id,'keep')))}>
                <BookmarkSimple weight={entry.kept?'fill':'regular'}/>{entry.kept?'已收藏':'收藏'}</button>
            <button className="st-link st-danger" onClick={()=>show('remove')}><Trash/>删除</button>
        </div>}
        {canSend?<button className="st-primary" onClick={()=>show('share')}><PaperPlaneTilt/>分享到聊天</button>:<p>没有唯一对应的角色，仅供自己回看。</p>}
    </>;
    const to=characters.find(c=>c.id===recipient);
    const share=entry&&canSend&&<>
        <h3>{entry.title}</h3>
        {entry.charId?<p>发给 {to?.name}</p>:<ProfileSelect label="分享给谁" members={characters} id={recipient} change={setRecipient}/>}
        <p>将以你的名义发送这张星笺，包含完整解读。</p>
        <button className="st-primary" disabled={!to} onClick={()=>void run(async()=>{
            await shareStellar(recipient,entry);
            show();setActiveCharacterId(recipient);openApp(AppID.Chat);
        })}>确认发送</button>
    </>;
    const warning=error&&<p role="alert">{error}</p>;
    const removingSecret=sheet==='removeSecret';
    return <div className="st-app">
        <header className="st-bar">
            <button className="st-icon" aria-label="返回" disabled={busy} onClick={()=>{if(!back())closeApp()}}><CaretLeft/></button>
            <h2>{pages[page]}</h2>
            <button className="st-icon" aria-label="星测设置" disabled={busy} onClick={()=>show('settings')}><GearSix/></button>
        </header>
        <main className="st-scroll" key={page}>
            <fieldset disabled={busy}>
                {bookError&&<button className="st-notice" onClick={()=>retry(n=>n+1)}>{bookError} · 重试</button>}
                {!sheet&&warning}
                {{home,chart:map,pair:withPartner,book,quiz:quizPage,secret}[page]}
            </fieldset>
        </main>
        <nav className="st-nav">
            {nav.map(([key,label,Icon])=><button key={key} disabled={busy} aria-current={page===key?'page':undefined} onClick={()=>go(key)}>
                <Icon weight={page===key?'fill':'regular'}/>{label}</button>)}
        </nav>
        {busy&&!sheet&&<div className="st-writing" role="status"><span><StarFour weight="fill"/>星笺书写中…</span></div>}
        {sheet&&<Panel key={sheet} title={modals[sheet]} busy={busy} exit={back}>
            <fieldset disabled={busy}>
                {warning}
                {sheet==='settings'?settings:sheet==='birth'?<BirthEditor initial={readBirth(editFor)} character={editing} save={storeProfile}/>:
                    sheet==='reader'?reader:sheet==='share'?share:<>
                        <p>确定删除这{removingSecret?'封手记':'张星笺'}吗？删除后无法恢复。</p>
                        <button className="st-primary" onClick={()=>void run(async()=>{
                            if(removingSecret){deleteStellarSecret(charId,toRemove);setReveal('')}
                            else if(entry){setList(await editEntry(entry.id,'remove'));setView(undefined)}
                            show();
                        })}>确认删除</button>
                        <button className="st-link" onClick={back}>再想想</button>
                    </>}
            </fieldset>
        </Panel>}
    </div>
}
