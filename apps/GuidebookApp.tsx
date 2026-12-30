import React, { useEffect, useRef, useState } from 'react';
import { CaretLeft, CaretRight, GearSix, Question, Star, EnvelopeSimple, FloppyDisk } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { useAppShortcut } from '../utils/appShortcutLaunch';
import { AppID, type CharacterProfile, type GuidebookSession as Game, type GuideStyle, type GuideTurn } from '../types';
import { DB } from '../utils/db';
import { trackEvent } from '../utils/analytics';
import { getGuideApiId, setGuideApiId, guideApiIssue, requestGuide, openGuidePresets } from '../utils/guideApi';
import { startPrompt, assistPrompt, roundPrompt, endPrompt, previousGames } from '../utils/guidebookPrompts';
import { getGuideInvite, dismissGuideInvite } from '../utils/guideInvite';
import { games, gameType, readableGame, guideId, priorFindings, studies, castIds, isSolo, newGame, openGame, parseTurn, resolveRound, rewind, closeGame, task } from '../utils/guideGame';
import { Arcade, Archive, Avatar, Collection, Saves, Sheet, tabs, cat, Blank } from '../components/guidebook/Arcade';
import { Prefs, Picker, Setup, type GameConfig } from '../components/guidebook/Setup';
import { ABC, Book, Challenge, Ending, Score } from '../components/guidebook/Play';
import './GuidebookApp.css';

type Modal = 'help' | 'settings' | 'edit' | 'erase' | 'rewind' | 'memory' | 'exit' | 'share';
const initialConfig=(id:string,style:GuideStyle='reverse'):GameConfig=>({
    style, ids:id?[id]:[], initial:style==='first'?0:50, count:5, scene:'',
});
const fail = (e:unknown) => e instanceof Error && e.message ? e.message : '操作没有完成，请重试。';
const fallback = (g:Game): GuideTurn => ({
    scene:'接下来，你们想做什么？',
    options:['聊聊刚才的事','一起出去散步','准备一个小惊喜'].map((text,i)=>({text,affinity:task(g)==='char'?[5,-5,15][i]:0})),
    favorite:task(g)==='user'?Math.floor(Math.random()*3):undefined,
});

export default function GuidebookApp() {
    const { openApp,closeApp,characters:people,userProfile,apiPresets,addToast }=useOS();
    const [apiId,setApi]=useState(getGuideApiId);
    const issue=guideApiIssue(apiId,apiPresets);
    const [active,setActive]=useState(people[0]?.id || '');
    const person=people.find(p=>p.id===active) || people[0];
    const [list,setList]=useState<Game[]>([]);
    const [loadError,setLoadError]=useState(false);
    const [tab,setTab]=useState(0);
    const [setup,setSetup]=useState<GameConfig|null>(null);
    const [game,setGame]=useState<Game|null>(null);
    const [modal,setModal]=useState<Modal|null>(null);
    const [selected,setSelected]=useState<number>();
    const [direction,setDirection]=useState('');
    const [draft,setDraft]=useState('');
    const [value,setValue]=useState('');
    const [index,setIndex]=useState(-1);
    const [target,setTarget]=useState<Game>();
    const [busy,setBusy]=useState('');
    const [retry,setRetry]=useState<Game|null>(null);
    const [error,setError]=useState('');
    const [extra,setExtra]=useState(false);
    const [,refresh]=React.useReducer(n=>n+1,0);
    const inFlight=useRef<AbortController|null>(null);
    const content=useRef<HTMLDivElement>(null);
    const generation=useRef(0);
    const jump=useRef<HTMLDivElement>(null);
    const load=async()=>{
        const rev=++generation.current;
        try {
            const records=await DB.getAllGuidebookSessions();
            if(rev!==generation.current)return;
            const valid=records.filter(readableGame);
            setList(valid.sort((a,b)=>b.lastPlayedAt-a.lastPlayedAt));
            setLoadError(records.length!==valid.length);
        } catch { if(rev===generation.current)setLoadError(true); }
    };
    useEffect(()=>{
        void load();
        window.addEventListener('guide-invites-changed',refresh);
        return ()=>{generation.current++;inFlight.current?.abort();window.removeEventListener('guide-invites-changed',refresh);};
    },[]);
    const ended=game?.status==='ended';
    const logId=game?.rounds.at(-1)?.id;
    useEffect(()=>{
        const main=content.current;
        if (!main) return;
        main.scrollTop=0;
        if (game && (ended||game.rounds.length)) {
            const last=ended?jump.current:main.querySelectorAll<HTMLElement>('.gb-round')[game.rounds.length-1];
            if(last)main.scrollTop=last.getBoundingClientRect().top-main.getBoundingClientRect().top-8;
        }
    },[tab,game?.id,logId,ended,!!setup]);
    const clear=()=>{
        setSelected(undefined);setDirection('');setModal(null);setTarget(undefined);setError('');setExtra(false);
    };
    function prepare(style:GuideStyle,id=person?.id) {
        clear(); setGame(null); setSetup(initialConfig(id||'',style));
        if(id)setActive(id);
        trackEvent('选择攻略角色进入配置页');
    }
    useAppShortcut(AppID.Guidebook,intent=>{
        if(inFlight.current||retry)return;
        if(intent.characterId&&people.some(p=>p.id===intent.characterId))prepare('reverse',intent.characterId);
        else {clear();setTab(0);setGame(null);setSetup(null);}
    });
    const closeSheet=()=>{setModal(null);setError('');};
    const back=()=>{
        if (busy||retry)return true;
        if (modal){closeSheet();return true;}
        if (game){
            if(!ended)setModal('exit');
            else {clear();setGame(null);}
            return true;
        }
        if(setup){setSetup(null);clear();return true;}
        if(tab){setTab(0);return true;}
        return false;
    };
    useLocalBackHandler(back,30);
    const configError=()=>addToast('本机设置保存失败，请检查空间后重试。','error');
    const dismiss=(id:string)=>{try{dismissGuideInvite(id)}catch{configError()}};
    const openSave=(s:Game)=>{
        clear();setSetup(null);
        if(tab!==3 || !person || !castIds(s).includes(person.id))setActive(s.charId);
        setGame(!s.turn&&s.status!=='ended'?{...s,turn:fallback(s)}:s);
        trackEvent('回放历史攻略存档');
    };
    const save=async(s:Game)=>{
        try { await DB.saveGuidebookSession(s); }
        catch { setRetry(s);setModal(null);throw Error('本机存档失败。已暂存结果，请重试保存，无需重新生成。'); }
        generation.current++;
        setList(prev=>[s,...prev.filter(old=>old.id!==s.id)]);
        clear();setSetup(null);setGame(s);setActive(s.charId);setRetry(null);
    };
    const guard=async(text:string,fn:(signal:AbortSignal)=>Promise<void>)=>{
        if(inFlight.current)return;
        const control=new AbortController();
        inFlight.current=control;setBusy(text);setError('');
        try { await fn(control.signal); }
        catch(e){if(!control.signal.aborted)setError(fail(e));}
        finally {inFlight.current=null;setBusy('');}
    };
    function players(g:Game):CharacterProfile[] {
        const ids=castIds(g);
        if(!isSolo(g) && (g.playStyle!=='rivals'||ids.length<2||ids.length>3||ids[0]!==g.charId||new Set(ids).size!==ids.length))
            throw Error('参演名单不完整，保留存档供回看。');
        return ids.map(id=>{
            const p=people.find(row=>row.id===id);
            if(!p) throw Error('找不到原来的角色，保留存档供回看。');
            return p;
        });
    }
    const ask=async(g:Game,signal:AbortSignal,prompt:(names:string[])=>string)=>{
        if(issue)throw Error(issue);
        const cast=players(g);
        return requestGuide({apiId,apiPresets,user:userProfile,players:cast,signal,prompt:prompt(cast.map(p=>p.name)),
            freshStart:g.playStyle==='first',topic:g.turn?.scene||g.scenarioHint});
    };
    const recall=(g:Game)=>previousGames(g,list,studies(g.charId),people.find(p=>p.id===g.charId)?.guidebookInsights);
    const start=()=>guard('小暹罗正在插入卡带…',async signal=>{
        if(!setup)return;
        trackEvent('开始一局攻略');
        const g=newGame(setup.ids,setup.style,setup.initial,setup.count,setup.scene);
        const {insights,reminder}=recall(g);
        const result=await ask(g,signal,n=>startPrompt(g,n,insights,reminder));
        const opened=openGame(g,result);
        if(!opened.turn) {
            opened.turn=fallback(opened);
            addToast('开场已保留，缺少有效首题，已放入本地备选题。','info');
        }
        await save(opened);
        if(getGuideInvite(g.charId))dismiss(g.charId);
    });
    const replaceTurn=async(turn:GuideTurn)=>{
        if(!game)return;
        const s={...game,turn,lastPlayedAt:Date.now()};
        await save(s);setDirection(direction);setExtra(true);
    };
    const assist=()=>guard('正在准备新题目…',async signal=>{
        if(!game)return;
        trackEvent('让 AI 帮写本回合选项');
        const data=await ask(game,signal,n=>assistPrompt(game,n,direction));
        await replaceTurn(parseTurn(data,game));
    });
    const submit=()=>guard('正在等 TA 交卷…',async signal=>{
        if(!game?.turn)return;
        const turn=game.turn;
        const data=await ask(game,signal,n=>roundPrompt(game,n,turn,selected,direction,recall(game).clue));
        const s=resolveRound(game,turn,selected,data,direction);
        if(!s.turn){s.turn=fallback(s);addToast('没有收到下道题，已换成本地备选题。','info');}
        await save(s);
    });
    const end=()=>guard('正在装订结算卡…',async signal=>{
        if(!game)return;
        const study=isSolo(game)&&studies(game.charId);
        trackEvent('结束本局出结算卡');
        const result=await ask(game,signal,n=>endPrompt(game,n,study,list));
        await save(closeGame(game,result,study&&studies(game.charId),list));
    });
    const edit=(i:number)=>{
        if(!game?.turn)return;
        setIndex(i); setValue(i>=0?String(game.turn.options[i].affinity):'');
        setDraft(i>=0?game.turn.options[i].text:i===-1?game.turn.scene:direction);
        setModal('edit');
    };
    const confirmEdit=()=>guard('正在保存…',async()=>{
        if(!game?.turn)return;
        if(index===-2) {setDirection(draft.trim());closeSheet();return;}
        if(!draft.trim())throw Error('请先填写内容。');
        const turn=game.turn;
        if(index===-1){trackEvent('手动编辑本回合场景');await replaceTurn({...turn,scene:draft.trim()});return;}
        if(!/^-?\d{1,4}$/.test(value.trim()))throw Error('请填写整数分值。');
        if(turn.options.some((o,i)=>i!==index&&o.text===draft.trim()))throw Error('三个行动需要各不相同。');
        trackEvent('手动编辑一个选项');
        await replaceTurn({...turn,options:turn.options.map((o,i)=>i===index?{text:draft.trim(),affinity:Number(value),rated:true}:o)});
    });
    const memory=(s:Game)=>guard('正在核对存档…',async()=>{
        const {hasGuideMemory}=await import('../utils/guideMemory');
        if(await hasGuideMemory(s.charId,s.id)){addToast('已经写入记忆宫殿，可在宫殿中修改。','info');return;}
        setTarget(s);setDraft(s.endCard?.charNewInsight||'');setModal('memory');
    });
    const confirmMemory=()=>guard('正在保存发现…',async()=>{
        if(!target)return;
        const {saveGuideMemory}=await import('../utils/guideMemory');
        await saveGuideMemory(target.charId,target.id,draft);
        closeSheet();addToast('偏好已记入对应角色的记忆宫殿。','success');
    });
    const share=()=>guard('正在发送…',async()=>{
        if(!game?.endCard||!isSolo(game))return;
        const who=players(game)[0];
        const c=game.endCard;
        const card={type:'guidebook_card',title:c.title,charName:who.name,charAvatar:who.avatar||'',
            initialAffinity:game.initialAffinity,finalAffinity:c.finalAffinity,charVerdict:c.charVerdict,
            charNewInsight:c.charNewInsight||'',rounds:game.rounds.length};
        await DB.saveMessage({charId:game.charId,role:'system',type:'score_card',content:JSON.stringify(card),metadata:{scoreCard:card}});
        trackEvent('把结算卡发到聊天');addToast('已发送到聊天','success');closeSheet();
    });
    const erase=()=>guard('正在删除…',async()=>{
        if(!target)return;
        await DB.deleteGuidebookSession(target.id);
        trackEvent('删除一份攻略存档');
        setList(old=>old.filter(s=>s.id!==target.id));closeSheet();
    });
    const rewindTo=(copy:boolean)=>guard('正在读档…',async()=>{
        if(!game)return;
        const s=rewind(game,index);
        if(copy){s.id=guideId();s.createdAt=Date.now();trackEvent('从某回合重新生成');}
        else trackEvent('删掉某回合之后的内容');
        await save(s);setDirection(game.rounds[index].direction||'');
    });
    const done=game && game.currentRound>=game.maxRounds&&!extra;
    const items=person?list.filter(g=>castIds(g).includes(person.id)):[];
    const findings=person?priorFindings(items,person.id,person.guidebookInsights):[];
    const latest=list.find(g=>g.status!=='ended'&&castIds(g).every(id=>people.some(c=>c.id===id)));
    const header=game ? gameType(game.playStyle).name : setup?'新游戏':tab?tabs[tab].title:'攻略本';
    const invitation=game||setup||tab!==0?[]:people.flatMap(p=>{const invite=getGuideInvite(p.id);return invite?[{p,invite}]:[];});
    const settings=()=>{setError('');setModal('settings');};
    const title={settings:'游戏设置', help:'玩法说明', edit:index===-2?'下一幕方向':index===-1?'编辑场景':'行动 '+ABC[index],
        erase:'删除存档？',rewind:'回到第 '+(index+1)+' 回合', memory:'写入记忆宫殿',exit:'回到游戏厅？',share:'发送结算卡？'};
    const problem=(retry || error)&&<div role="alert" className="gb-error">{error||"存档未完成，请先重试保存。"}</div>;
    return <div className="gb-app" data-locked={!!retry||!!busy}>
        <header className="gb-head">
            <button aria-label="返回" className="gb-ico" onClick={()=>{if(!back())closeApp()}}><CaretLeft weight="bold"/></button>
            <b>{header}</b>
            <button aria-label="玩法说明" className="gb-ico" onClick={()=>{trackEvent('打开玩法说明');setModal('help')}}><Question/></button>
            <button aria-label="游戏设置" className="gb-ico" onClick={settings}><GearSix/></button>
        </header>
        <main ref={content}><div className="gb-page gb-stack">
            {loadError&&<button className="gb-box" onClick={load}>部分存档未能读取，原内容已保留。点此重试</button>}
            {game?<><Score game={game} people={people}/><Book game={game} people={people} edit={i=>{setIndex(i);setModal('rewind')}}/>
                {!ended&&issue&&<button className="gb-box gb-row" onClick={settings}>{issue}<CaretRight/></button>}
                {ended?<div ref={jump}><Ending g={game} people={people} share={()=>setModal('share')} memory={()=>memory(game)}/>
                    <button className="gb-link gb-wide" onClick={()=>{setGame(null);setTab(2)}}>翻翻攻略档案 <CaretRight/></button></div>
                :done?<div className="gb-box gb-stack"><h2>已完成 {game.currentRound} 回合</h2>
                    <button className="gb-primary" onClick={end}>揭晓结局</button>
                    <button className="gb-link gb-wide" onClick={()=>setExtra(true)}>继续玩一回合</button></div>
                :game.turn&&<Challenge g={game} turn={game.turn} selected={selected} select={setSelected} edit={edit}
                    direction={direction} submit={submit} assist={assist} end={end}/>}
            </>:setup?<Setup people={people} config={setup} update={c=>{setSetup(c);if(c.ids[0])setActive(c.ids[0]);}}
                start={start} issue={issue} preferences={settings}/>
            :tab===0?<><Arcade choose={id=>prepare(id)} resume={openSave} latest={latest} person={people.find(p=>p.id===latest?.charId)}/>
                {invitation.map(({p,invite})=><div key={p.id} className="gb-box gb-stack gb-invite">
                    <h3><EnvelopeSimple weight="duotone"/> {p.name} {invite.text}</h3>
                    <div className="gb-row"><button className="gb-link" onClick={()=>dismiss(p.id)}>下次吧</button>
                    <button className="gb-pill" onClick={()=>{prepare('reverse',p.id);dismiss(p.id)}}>一起玩 <CaretRight/></button></div>
                </div>)}
                {!person?<p>先到神经链接创建一个角色，就可以一起玩啦。</p>:
                    <button className="gb-row gb-note" onClick={()=>setTab(2)}>
                        <span><Star weight="fill"/></span><div><b>TA 的秘密笔记</b><small>翻翻 TA 偷偷研究了什么</small></div><CaretRight/>
                    </button>}
            </>:tab===1?<Saves items={list} people={people} select={openSave} remove={s=>{setTarget(s);setModal('erase')}}/>
            :!person?<Blank text="还没有可以一起玩的角色。"/>:<>
                <Picker people={people} id={person.id} choose={setActive}/>
                {tab===2?<Archive person={person} notes={findings} items={items} settings={settings} memory={memory}/>
                    :<Collection items={items} charId={person.id} select={openSave}/>}
            </>}
        </div></main>
        {!modal&&(error||retry)&&<div className={retry?"gb-notice gb-save-error":"gb-notice"}>{problem}
            {retry?<><button className="gb-primary" onClick={()=>guard('正在保存…',()=>save(retry))}>重试保存</button>
                <button className="gb-link" onClick={()=>{if(window.confirm('放弃尚未存好的修改？上次存档会保留。')){setRetry(null);setError('');}}}>放弃本次修改</button></>
            :<button className="gb-link" onClick={()=>setError('')}>知道了</button>}</div>}
        {!game&&!setup&&<nav>{tabs.map(({title,icon:Icon},i)=><button key={i} aria-current={i===tab?'page':undefined}
            onClick={()=>{setTab(i);setError('')}}><span><Icon weight={i===tab?'fill':'regular'}/></span>{title}</button>)}</nav>}
        {busy&&!modal&&<div className="gb-wait" role="status"><div><img src={cat} alt=""/><b>{busy}</b></div></div>}
        {modal&&<Sheet key={modal} title={title[modal]} close={()=>{if(!busy)closeSheet()}}>
            {modal==='settings'&&<Prefs people={people} person={person} choose={setActive} issue={issue} apiId={apiId} presets={apiPresets}
                changeApi={id=>{try{setGuideApiId(id);setApi(id)}catch{configError()}}}
                preset={id=>{openGuidePresets(id);closeSheet();openApp(AppID.Preset)}} refresh={refresh} error={configError}/>}
            {modal==='help'&&<>
                <p>第一次玩？先到右上角齿轮选独立 API，再从反向攻略开始。开场会附上第一题，之后每轮也会带出下一题。</p>
                {games.map(k=><div key={k.id}><b>{k.name}</b><p>{k.intro}</p></div>)}
                <p>TA 知道初始好感和已揭晓的结果。选项先在手机上随机排分，点选项改成你心里的分数，交卷前不会发给 TA。只有亲手确认过的打分才会作为偏好参考。</p>
                <p>游戏好感独立计算。结算满 80 为 True End，低于 30 为 Bad End，其余为 Normal End。多人按最高分判定。</p>
                <p>固定成就按图鉴里的条件解锁。只有遇到值得纪念的小插曲，结算时才可能多出一枚专属奖章。点图鉴里的奖章就能重温当时的获奖感言，不会重新生成。</p>
                <p>单人局可参考当前角色近期私聊、设定和本地记忆。在设置里可以指定 TA 对你的称呼。平行初遇和修罗场不带入专属称呼和往局心得。</p>
            </>}
            {modal==='edit'&&<>
                <textarea className="gb-field" aria-label="编辑内容" maxLength={index<0?450:180} rows={4} value={draft} onChange={e=>setDraft(e.target.value)}/>
                {index>=0&&<><b>好感变化 · 交卷前保密</b><div className="gb-row gb-points">
                    <button className="gb-pill" onClick={()=>setValue(String((Number(value)||0)-5))}>−5</button>
                    <input type="text" aria-label="好感变化" className="gb-field" value={value} onChange={e=>setValue(e.target.value)}/>
                    <button className="gb-pill" onClick={()=>setValue(String((Number(value)||0)+5))}>＋5</button></div></>}
                {index===-2&&<p>会交给模型引导下一幕，也可以留空。</p>}
                <button className="gb-primary" onClick={confirmEdit}>确认</button>
            </>}
            {modal==='rewind'&&<>
                <p>可以另存一份从这里重玩，保留原来路线。也可以从当前存档移除本回合和后面的内容。</p>
                <button className="gb-primary" onClick={()=>rewindTo(true)}>另存并重玩</button>
                <button className="gb-link gb-wide" onClick={()=>rewindTo(false)}>删除本回合及之后的内容</button>
            </>}
            {modal==='memory'&&target&&<>
                <b>仅写入 {people.find(p=>p.id===target.charId)?.name||'该角色'} 的记忆宫殿</b>
                <textarea className="gb-field" aria-label="准备记住的偏好" rows={5} value={draft} maxLength={600} onChange={e=>setDraft(e.target.value)}/>
                <p>确认后保存为《攻略本》中的偏好观察，注明剧情虚构。之后可在记忆宫殿管理。</p>
                <button className="gb-primary" disabled={!draft.trim()} onClick={confirmMemory}>确认写入</button>
            </>}
            {modal==='share'&&game&&<>
                <p>把结局、分数、评语和本局发现发送到与 {people.find(p=>p.id===game.charId)?.name} 的聊天。秘密笔记仍留在档案。</p>
                <button className="gb-primary" onClick={share}>确认发送</button></>}
            {modal==='erase'&&<>
                <p>这份游戏进度、对应的攻略笔记和图鉴记录会移除，已分享的聊天和确认过的记忆会保留。</p>
                <button className="gb-primary" onClick={erase}>确认删除</button></>}
            {modal==='exit'&&<><p>进度和已确认的题目都已存好。下次可以接着玩。</p>
                <button className="gb-primary" onClick={()=>{clear();setGame(null);setTab(0)}}><FloppyDisk/>保存并返回</button></>}
            {problem}
            {busy&&<div role="status">{busy}</div>}
        </Sheet>}
    </div>;
}
