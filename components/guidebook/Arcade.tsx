import React, { useLayoutEffect, useRef } from 'react';
import { CaretRight, X, Play, Heart, Trophy, Medal, LockKey, GameController, BookmarkSimple, NotePencil, FolderOpen, FloppyDisk, Star, Sparkle, CalendarBlank } from '@phosphor-icons/react';
import { fitEditorViewport } from '../../utils/fitEditorViewport';
import type { CharacterProfile as Person, GuidebookSession as Game, GuideStyle, GuideAward } from '../../types';
import { awardAlbum, badges, gameType, games, isSolo, label, standings, trophies } from '../../utils/guideGame';
import TokenImg from '../os/TokenImg';

export const cat = import.meta.env.BASE_URL + 'assets/guidebook/siam.webp';
export const dateLabel = (ts:number) => new Date(ts).toLocaleDateString('zh-CN',{month:'long',day:'numeric'});
export const tabs = [
    {title:'游戏厅', icon: GameController}, {title:'存档',icon:FloppyDisk},
    {title:'攻略档案', icon:BookmarkSimple}, {title:'图鉴',icon:Trophy},
];

export function Avatar({person}:{person?:Person}) {
    return <span className="gb-avatar">{person?.avatar ? <TokenImg value={person.avatar} alt=""/> : person?.name.slice(0,1) || '？'}</span>;
}

export function Sheet({title,close,children}:{title:string; close:()=>void; children:React.ReactNode}) {
    const dialog=useRef<HTMLDialogElement>(null);
    const body=useRef<HTMLDivElement>(null);
    useLayoutEffect(()=>{
        const el=dialog.current!;
        el.showModal();
        const release=fitEditorViewport(el,body.current!,'gb');
        return ()=>{release();el.close();};
    },[]);
    return <dialog className="gb-sheet" ref={dialog} aria-label={title} onCancel={e=>{e.preventDefault();close()}}
        onClick={e=>{if(e.target===e.currentTarget&&e.clientY<e.currentTarget.getBoundingClientRect().top)close()}}>
        <div className="gb-row gb-sheethead"><h2>{title}</h2><button className="gb-ico" aria-label="关闭" onClick={close}><X/></button></div>
        <div className="gb-sheetbody gb-stack" ref={body}>{children}</div>
    </dialog>;
}

export function PixelHeart({className}:{className?:string}) {
    return <svg aria-hidden="true" className={className} viewBox="0 0 13 11" fill="currentColor" shapeRendering="crispEdges">
        <path d="M2 0h3v1h1v1h1V1h1V0h3v1h1v1h1v4h-1v1h-1v1h-1v1H9v1H8v1H5v-1H4V9H3V8H2V7H1V6H0V2h1V1h1Z"/>
        <path fill="#fff" opacity=".8" d="M2 2h2v1H3v1H2Z"/></svg>;
}

// Original tiny cartridge art in the same six inks as the game selector.
const motifs=[
    <g key="reverse"><path fill="#fff" d="M4 12h32v22H4z"/><path fill="#ffc0d2" d="M4 12l16 13 16-13v-2H4z"/><path d="M4 34l12-12m20 12L24 22" opacity=".6"/>
        <path fill="#ee5887" d="M14 20c-2-5 4-6 6-3 3-4 9-1 6 4l-6 5z"/></g>,
    <g key="duet"><path fill="#fdf5ff" d="M4 7h21v15H13l-5 5v-5H4z"/><path fill="#d3bfff" d="M16 17h20v15h-4v4l-5-4H16z"/>
        <path strokeWidth="3" d="M10 14h1m5 0h1m5 10h1m5 0h1"/></g>,
    <g key="sync"><path d="M8 15a12 12 0 0 1 23 0" fill="none" strokeWidth="4"/><rect x="4" y="14" width="9" height="16" rx="3" fill="#90dcd4"/>
        <rect x="27" y="14" width="9" height="16" rx="3" fill="#90dcd4"/><path d="M29 30v4h-9m-3-11v-4m4 7V15m4 8v-4" fill="none"/></g>,
    <g key="story"><path fill="#ffcf81" d="M6 16q2-5 9-3h10q8-2 9 3l4 14q-1 7-7 3l-6-6H15l-6 6q-6 4-7-3z"/>
        <path d="M9 20h8m-4-4v8m11-3h.5m4-3h.5" strokeWidth="3"/><path d="M19 13V9h6V5h5" fill="none"/></g>,
    <g key="first"><path fill="#ffdd90" d="M24 5C6 3 0 24 13 33c12 7 22-1 23-10C21 31 13 14 24 5Z"/>
        <path fill="#fff" d="M30 6l2 6 5 2-5 2-2 6-2-6-5-2 5-2Z"/></g>,
    <g key="rivals"><path fill="#ffad96" d="M4 12l9 7 7-12 7 12 9-7-4 20H8z"/><path d="M9 27h22"/><circle cx="20" cy="21" r="3" fill="#fff3b0"/>
        <path strokeWidth="4" d="M4 10h.2M36 10h.2M20 5h.2"/></g>,
];
export function Cartridge({i}:{i:number}) {
    return <span className={'gb-art ink'+i}><svg viewBox="0 0 40 40" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{motifs[i]}</svg></span>;
}
export function Arcade({choose,resume,latest,person}:{choose:(id:GuideStyle)=>void;resume:(s:Game)=>void;latest?:Game;person?:Person}) {
    return <>
        <div className="gb-machine">
            <div className="gb-screen">
                <div className="gb-mini"><PixelHeart/> LOVE QUEST</div>
                <h1>今天，换你<br/>来攻略我！</h1>
                <button className="gb-start" onClick={()=>latest?resume(latest):choose('reverse')}>
                    <Play weight="fill"/>{latest?'继续游戏':'开始游戏'}</button>
                <i className="gb-twinkle">✦</i><i className="gb-twinkle">✦</i>
                <PixelHeart className="gb-float"/>
                <img src={cat} alt="戴耳机抱着粉色手柄的小暹罗"/>
            </div>
            <div className="gb-console" aria-hidden="true"><i/><i/><i/><span>MEOW <Heart weight="fill"/> CLUB</span><b/></div>
        </div>
        {latest&&<button className="gb-row gb-continue" onClick={()=>resume(latest)}>
            <Avatar person={person}/><span><strong>{person?.name || '角色已离开'}</strong>
                <small>{gameType(latest.playStyle).name} · 第 {latest.currentRound} / {latest.maxRounds} 回合</small></span><CaretRight/></button>}
        <div className="gb-row gb-heading"><h2><GameController weight="duotone"/> 选择游戏卡带</h2><small>SELECT GAME</small></div>
        <div className="gb-grid">{games.map((game,i)=><button className={'gb-cartridge ink'+i} key={game.id} onClick={()=>choose(game.id)}>
            <Cartridge i={i}/><span><b>{game.name}</b><small>{game.sub}</small></span><i/></button>)}</div>
    </>;
}

export function Saves({items,people,select,remove}:{items:Game[];people:Person[];select:(s:Game)=>void;remove:(s:Game)=>void}) {
    return <>{items.length===0?<Blank text="玩过的卡带会自动保存在这里"/>:items.map(g=><div className="gb-box gb-save" key={g.id}>
        <button onClick={()=>select(g)}>
            <div className="gb-row"><b>{gameType(g.playStyle).name} · {people.find(p=>p.id===g.charId)?.name || '已离开的角色'}</b>
            <small>{dateLabel(g.lastPlayedAt)}</small></div>
            <h3>{g.endCard?.title||g.scenarioHint||g.turn?.scene||'自由想象'}</h3>
            <p>{g.currentRound} 回合 · {isSolo(g)?'好感 '+g.currentAffinity+'（'+label(g.currentAffinity-g.initialAffinity)+'）':'最高好感 '+standings(g)[0].points}</p>
        </button>
        <div className="gb-row"><button className="gb-link" onClick={()=>remove(g)}>删除存档</button>
            <button className="gb-pill" onClick={()=>select(g)}>{g.status==='ended'?'回放':'继续游戏'} <CaretRight/></button></div>
    </div>)}</>;
}
export function Blank({text}:{text:string}) {
    return <div className="gb-blank"><img src={cat} alt=""/><p>{text}</p></div>;
}

export function Archive({items,person,notes,settings,memory}:{items:Game[];person:Person;notes:string[];settings:()=>void;memory:(s:Game)=>void}) {
    const finished=items.filter(g=>g.status==='ended');
    const studies=finished.filter(s=>s.research && isSolo(s));
    const high=items.map(s=>standings(s).find(row=>row.id===person.id)?.points ?? s.currentAffinity);
    return <>
        <div className="gb-box gb-stat">
            <div className="gb-row"><Avatar person={person}/><h3>{person.name}</h3><button className="gb-link" onClick={settings}>管理开关</button></div>
            <div>{[items.length,high.length?Math.max(...high):'—',finished.filter(g=>g.ending==='true'&&isSolo(g)).length].map((n,i)=><span key={i}><b>{n}</b><small>{['攻略次数','最高好感','True End'][i]}</small></span>)}</div>
        </div>
        <div className="gb-heading gb-row"><h2><NotePencil weight="duotone"/>偷偷研究你</h2><small>PRIVATE NOTES</small></div>
        {studies.length===0 && <button className="gb-box gb-empty" onClick={settings}>单人结算时，开启研究的 TA 有了心得就会在这里留一页笔记。<CaretRight/></button>}
        {studies.map(s=><article key={s.id} className="gb-paper">
            <div className="gb-row"><strong>{person.name} 的复盘</strong><small><CalendarBlank/> {dateLabel(s.lastPlayedAt)}</small></div>
            <p>{s.research}</p><span>♡ {s.endCard?.title}</span>
        </article>)}
        <div className="gb-heading gb-row"><h2><Sparkle weight="duotone"/>关于你的发现</h2><small>最近 8 条</small></div>
        {notes.length===0&&<p>单人游戏结算后的发现会留在这里。</p>}
        {notes.slice().reverse().map((text,i)=>{
            const source=finished.find(s=>isSolo(s)&&s.endCard?.charNewInsight===text);
            return <div className="gb-box" key={i}><p>{text}</p>{source&&<button className="gb-link" onClick={()=>memory(source)}>记忆宫殿 <CaretRight/></button>}</div>;
        })}
    </>;
}
function Speech({text}:{text:string}) {
    return text ? <span className="gb-award-speech"><b>获奖感言</b>{text}</span> : null;
}

export function AwardBody({award,owner}:{award:GuideAward;owner?:string}) {
    return <>
        <span className="gb-award-head">
            <Medal weight="duotone" aria-hidden="true"/>
            <span><small>{owner && owner+' · '}{award.fixedIndex===undefined?'专属成就':'固定成就'}
                {award.round!==undefined && ' · 第 '+award.round+' 回合'}</small>
                <b>{award.title}</b>
            </span>
        </span>
        <span className="gb-award-reason">{award.reason}</span>
        <Speech text={award.speech}/>
    </>;
}

export function Collection({items,charId,select}:{items:Game[];charId:string;select:(s:Game)=>void}) {
    const won=trophies(items);
    const album=awardAlbum(items,charId);
    const special=album.filter(({award})=>award.fixedIndex===undefined);
    const cards=items.filter(g=>g.status==='ended'&&g.endCard);
    return <>
        <div className="gb-heading gb-row"><h2><Medal weight="duotone"/>专属隐藏成就</h2><small>{special.length} 枚</small></div>
        {special.length===0 && <p>偶尔，一局里的小插曲会变成你们专属的奖章。</p>}
        {special.map(({award,game})=><button key={game.id+'-'+award.title} className="gb-award" onClick={()=>select(game)}>
            <AwardBody award={award}/>
            <small className="gb-award-replay">{dateLabel(game.lastPlayedAt)} · 回放本局 <CaretRight/></small>
        </button>)}
        <div className="gb-heading gb-row"><h2><Trophy weight="duotone"/>固定成就</h2><small>{won.size} / {badges.length}</small></div>
        <div className="gb-box">{badges.map(([name,hint],i)=>{
            const earned=won.has(i);
            const entry=earned && album.find(({award})=>award.fixedIndex===i && award.speech);
            return <div key={name} className={'gb-prize '+(earned?'won':'')}>
                {earned?<Star weight="fill"/>:<LockKey weight="duotone"/>}
                <span><b>{earned?name:'未解锁'}</b><small>{hint}</small>
                    {entry&&<button className="gb-fixed-replay" onClick={()=>select(entry.game)}>
                        <Speech text={entry.award.speech}/><small className="gb-award-replay">回放本局 <CaretRight/></small>
                    </button>}
                </span>
            </div>;
        })}</div>
        <div className="gb-heading gb-row"><h2><FolderOpen weight="duotone"/>结局图鉴</h2><small>{cards.length} 份结局</small></div>
        {cards.length===0&&<p>第一张结算卡会放在这里。</p>}
        {cards.map(g=><button className="gb-box gb-row" key={g.id} onClick={()=>select(g)}><span className="gb-endtag">{endingName(g)}</span><b>{g.endCard?.title}</b><CaretRight/></button>)}
    </>;
}
export function endingName(g:Game) {
    return g.ending==='true'?'True End':g.ending==='normal'?'Normal End':g.ending==='bad'?'Bad End':'Ending';
}
