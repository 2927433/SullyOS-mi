import React from 'react';
import { ArrowClockwise, CaretRight, Heart, NotePencil, PencilSimple, MagicWand, PaperPlaneTilt, Trophy } from '@phosphor-icons/react';
import type { CharacterProfile as Person, GuidebookSession as Game, GuidebookRound, GuidePick, GuideTurn } from '../../types';
import { gameAwards, isSolo, label, opening, scoreFor, standings, task } from '../../utils/guideGame';
import { Avatar, AwardBody, endingName, PixelHeart } from './Arcade';

export const ABC = ['A','B','C'];
const findName = (profiles:Person[],id:string) => profiles.find(c=>c.id===id)?.name || '已离开的角色';

export function Score({game:g,people}:{game:Game;people:Person[]}) {
    const solo=isSolo(g);
    return <div className="gb-box gb-score">
        <div className="gb-row"><h3>{solo?'好感度':'心动排名'}</h3><small>{g.currentRound} / {g.maxRounds} 回合</small></div>
        {standings(g).map(x=><div key={x.id} className="gb-row">
            <b>{findName(people,x.id)}</b><div><i style={{width:Math.min(100,Math.max(0,(x.points+100)/2))+'%'}}/></div>
            <strong><PixelHeart/> {x.points}</strong></div>)}
    </div>;
}
function revealLabel(g:Game,r:GuidebookRound,p:GuidePick) {
    if (g.playStyle==='story') return '随后';
    if (g.playStyle==='sync') return r.playerChoice===p.index ? '心有灵犀' : '答案不同';
    if (r.favorite!==undefined) return r.playerChoice===p.index ? '你猜中了' : '你猜错了';
    const points=r.options.map(o=>o.affinity);
    if (new Set(points).size===1) return '三项同分';
    return points[p.index]===Math.max(...points) ? '选中最高分' : '错过最高分';
}

function Answer({game:g,round:r,pick:p,people}:{game:Game;round:GuidebookRound;pick:GuidePick;people:Person[]}) {
    const solo=isSolo(g);
    const option=r.options[p.index];
    // Earlier saves only have reaction. Keep their original line breaks intact.
    const feedback=p.feedback && p.reaction?.endsWith('\n'+p.feedback) ? p.feedback : '';
    const line=feedback ? p.reaction.slice(0,-feedback.length-1) : p.reaction;
    return <div className="gb-answer">
        <div className="gb-row"><Avatar person={people.find(c=>c.id===p.charId)}/>
            <b>{findName(people,p.charId)}{g.playStyle==='story'?' 的回应':r.favorite!==undefined?' 心仪 '+ABC[p.index]:' 选了 '+ABC[p.index]}</b>
            {!solo&&<strong>{label(scoreFor(r,p.charId))}</strong>}</div>
        {g.playStyle!=='story'&&<small>{option?.text}</small>}
        {p.thought&&<p className="gb-thought"><b>内心 OS</b>{p.thought}</p>}
        {line&&line!==feedback&&<p>{line}</p>}
        {(feedback||g.playStyle!=='story')&&<div className="gb-reveal">
            <b>{revealLabel(g,r,p)}</b>{option?.rated===true&&<span>你打的分 · {label(option.affinity)}</span>}
            {feedback&&<p>{feedback}</p>}
        </div>}
    </div>;
}

export function Book({game:g,people,edit}:{game:Game;people:Person[];edit:(i:number)=>void}) {
    const solo=isSolo(g);
    return <>
        <details className="gb-box gb-intro" open={g.rounds.length===0}>
            <summary>故事开场</summary>
            {opening(g).map((s,i)=>s.speaker==='char'
                ? <p key={i} className="gb-quote"><b>{findName(people,g.charId)}</b>{s.text}</p>
                : <p key={i}>{s.text}</p>)}
        </details>
        {g.rounds.map((r,i)=>{
            const picks = r.picks || [{charId:g.charId, index:r.charChoice, thought:r.charInnerThought, reaction:r.charReaction}];
            return <article key={r.id} className="gb-box gb-round">
                <div className="gb-row"><small>ROUND {String(i+1).padStart(2,'0')}</small>
                    {solo&&<strong><Heart weight="fill"/> {label(r.affinityAfter-r.affinityBefore)}</strong>}</div>
                {r.gmNarration&&<p>{r.gmNarration}</p>}
                {r.playerChoice!==undefined&&<p>你选了 {ABC[r.playerChoice]} · {r.options[r.playerChoice]?.text}</p>}
                {picks.map(p=><Answer key={p.charId} game={g} round={r} pick={p} people={people}/>)}
                {solo&&r.charInsight&&<p><b>关于你的发现 · </b>{r.charInsight}</p>}
                {solo&&r.charExploration&&<p className="gb-quote">{r.charExploration}</p>}
                <details><summary>回看题目与选项</summary>
                    <p>{r.scenario}</p>
                    {r.options.map((o,j)=><div key={j} className="gb-row"><span>{ABC[j]} · {o.text}</span>
                        {r.playerChoice===undefined&&<b>{label(o.affinity)}{o.rated===true&&<small>你打的分</small>}</b>}</div>)}
                    {g.status!=='ended'&&<button className="gb-link" onClick={()=>edit(i)}><ArrowClockwise/>从这里重玩或删除</button>}
                </details>
            </article>;
        })}
    </>;
}

interface ChallengeProps {
    g:Game;
    turn:GuideTurn;
    selected?:number;
    select:(index:number)=>void;
    edit:(index:number)=>void;
    direction:string;
    submit:()=>void;
    assist:()=>void;
    end:()=>void;
}
export function Challenge({g,turn,selected,select,edit,direction,submit,assist,end}:ChallengeProps) {
    const type=task(g);
    const blind=type==='char';
    return <article className="gb-box gb-challenge">
        <div className="gb-row"><small>ROUND {String(g.currentRound+1).padStart(2,'0')}</small>
            <b>{{user:'换你攻略 TA',story:'轮到你选择了',both:'同时作答',char:'本轮选项分值保密'}[type]}</b></div>
        {blind?<button className="gb-row gb-scene" onClick={()=>edit(-1)}>
            <span>{turn.scene || '点这里写下场景'}</span><PencilSimple/></button>:<h3>{turn.scene}</h3>}
        <p>{blind?'TA 知道当前好感度，看不到本轮各选项的分值。点选项给分，随机预填的分数不代表你的喜好。':
            type==='user'?'TA 已经藏好答案了，猜猜哪一项最让 TA 心动？':
            type==='both'?'先选出你的答案，TA 交卷前不会知道。':'选一个你想做的行动，看看故事会走向哪里。'}</p>
        {turn.options.map((o,i)=><button key={i} className="gb-option" aria-pressed={!blind&&selected===i}
            onClick={()=>blind?edit(i):select(i)}>
            <b>{ABC[i]}</b><span>{o.text || '填写行动'}</span>{blind&&<strong>{label(o.affinity)} <PencilSimple/>
                <small>{o.rated===true?'你打的分':'预填'}</small></strong>}</button>)}
        <div className="gb-row"><button className="gb-link" onClick={()=>edit(-2)}><NotePencil/>{direction?'已指定方向':'下一幕方向'}</button>
            <button className="gb-link" onClick={assist}><MagicWand/>AI 换题</button></div>
        <button className="gb-primary" onClick={submit} disabled={blind?turn.options.some(o=>!o.text.trim()):selected===undefined}>
            {blind?g.playStyle==='rivals'?'让大家分别选择':'交给 TA 选择':type==='both'?'一起揭晓':'确定行动'}</button>
        {!!g.currentRound&&<button className="gb-link gb-wide" onClick={end}>就到这里 · 生成结算卡</button>}
    </article>;
}
export function Ending({g,people,share,memory}:{g:Game;people:Person[];share:()=>void;memory:()=>void}) {
    const card=g.endCard;
    if(!card)return null;
    return <article className="gb-box gb-ending">
        <Trophy weight="duotone"/><div className="gb-mini">★ {endingName(g)} ★</div>
        <h2>{card.title}</h2>
        <p>{card.charVerdict}</p>
        {card.highlights?.length>0&&<><h3>本局名场面</h3>{card.highlights.map((v,i)=><p key={i}>✦ {v}</p>)}</>}
        {card.charSummary&&<p className="gb-quote">{card.charSummary}</p>}
        {gameAwards(g).map(award=><div className="gb-award" key={award.charId+'-'+(award.fixedIndex??award.title)}>
            <AwardBody award={award} owner={findName(people,award.charId)}/>
        </div>)}
        {isSolo(g)&&<>{card.charNewInsight&&<><h3>这局游戏让我发现的你</h3>
            <p>{card.charNewInsight}</p>
            <button className="gb-link" onClick={memory}>选入记忆宫殿 <CaretRight/></button></>}
            {g.research&&<p className="gb-quote">♡ TA 在攻略档案里偷偷写了一页笔记</p>}
            <button className="gb-primary" onClick={share}><PaperPlaneTilt/>发送到聊天</button></>}
    </article>;
}
