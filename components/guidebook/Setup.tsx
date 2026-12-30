import React from 'react';
import { CaretRight, Check, Heart, Plus, Sparkle, GameController } from '@phosphor-icons/react';
import type { ApiPreset, CharacterProfile as Person, GuideStyle } from '../../types';
import { studies, gameType, games, setStudies } from '../../utils/guideGame';
import { getGuideInviteEnabled,setGuideInviteEnabled } from '../../utils/guideInvite';
import { GUIDE_ADDRESS_LIMIT, readGuideAddress, setGuideAddress } from '../../utils/guideAddress';
import { trackEvent } from '../../utils/analytics';
import { Avatar, Cartridge } from './Arcade';

export function Picker({people,id,choose}:{people:Person[]; id:string;choose:(id:string)=>void}) {
    return <label className="gb-picker">
        <Avatar person={people.find(c=>c.id===id)}/>
        <select value={id} onChange={e=>choose(e.target.value)} aria-label="选择角色">
            {!id&&<option value="">请选择角色</option>}
            {people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select><CaretRight/>
    </label>;
}

function AddressField({id}:{id:string}) {
    const [original,setOriginal]=React.useState(()=>readGuideAddress(id));
    const [draft,setDraft]=React.useState(original.value);
    const [message,setMessage]=React.useState('');
    const field=React.useId();
    const save=(event:React.FormEvent<HTMLFormElement>)=>{
        event.preventDefault();
        const value=draft.trim();
        try {
            setGuideAddress(id,draft);
            setOriginal({value});
            setDraft(value);
            setMessage(value?'称呼已保存':'已恢复自然称呼');
        } catch {
            setMessage('称呼未保存，输入已保留。请检查本机存储后重试。');
        }
    };
    return <form className="gb-address" onSubmit={save}>
        <label htmlFor={field}><b>TA 怎么称呼你</b> · 选填</label>
        <div className="gb-row">
            <input id={field} className="gb-field" placeholder="留空时沿用平时的称呼" maxLength={GUIDE_ADDRESS_LIMIT}
                autoComplete="off" value={draft} onChange={e=>{setDraft(e.target.value);setMessage('')}}/>
            <button className="gb-pill" type="submit" disabled={draft.trim()===original.value}>保存</button>
        </div>
        <small role="status">{message || original.warning || '清空后保存即可恢复。平行初遇和恋爱修罗场不使用专属称呼。'}</small>
    </form>;
}

interface PrefsProps {
    people:Person[];
    person?:Person;
    choose:(id:string)=>void;
    apiId:string;
    presets:ApiPreset[];
    issue:string;
    changeApi:(id:string)=>void;
    preset:(id:string)=>void;
    refresh:()=>void;
    error:()=>void;
}
export function Prefs({people,person,choose,apiId,presets,issue,changeApi,preset,refresh,error}:PrefsProps) {
    const id=person?.id || '';
    const toggle=(study:boolean)=>{
        if(!id)return;
        try {
            if(study)setStudies(id,!studies(id));
            else setGuideInviteEnabled(id,!getGuideInviteEnabled(id));
            refresh();
        } catch { error(); }
    };
    return <>
        <h3>独立 API</h3>
        <select className="gb-field" aria-label="独立 API" value={apiId} onChange={e=>changeApi(e.target.value)}>
            <option value="">选择已保存的 API 方案</option>
            {presets.map(p=><option value={p.id} key={p.id}>{p.group?p.group+' / ':''}{p.name} · {p.config.model}</option>)}
        </select>
        <p>{!presets.length?'请先在系统设置中保存一套 API 方案。':issue||'仅使用所选方案。每次开场、提交、主动换题或结算各请求一次。'}</p>
        <button className="gb-row gb-action" onClick={()=>preset('')}>攻略本通用预设 <CaretRight/></button>
        <h3>角色专属设置</h3>
        <Picker people={people} id={id} choose={choose}/>
        {!!id&&<>
            <button className="gb-row gb-action" onClick={()=>preset(id)}>TA 的攻略本文风预设 <CaretRight/></button>
            <AddressField key={id} id={id}/>
            <button className="gb-row gb-switch" role="switch" aria-checked={getGuideInviteEnabled(id)} onClick={()=>toggle(false)}>
                <span><b>主动邀请我玩</b><small>私聊气氛合适时，TA 可以顺口邀你来一局。</small></span><i/></button>
            <button className="gb-row gb-switch" role="switch" aria-checked={studies(id)} onClick={()=>toggle(true)}>
                <span><b>偷偷研究怎么攻略我</b><small>单人结算时有感而写。下次单人开场可参考最近一页，关闭后保留旧笔记。</small></span><i/></button>
        </>}
        <p>两项默认关闭，按角色分别设置，不单独请求模型。游戏发现仅在你确认后写入记忆宫殿。</p>
    </>;
}

const scenes = ['校园日常','都市奇遇','游戏世界','小说剧情','异世界','自由想象'];
export interface GameConfig {
    style: GuideStyle;
    ids: string[];
    initial:number;
    count:number;
    scene:string;
}
export function Setup({people,config,update,start,issue,preferences}:{
    people:Person[];config:GameConfig;update:(c:GameConfig)=>void;start:()=>void;issue:string;preferences:()=>void;
}) {
    const {style,ids,initial,count,scene}=config;
    const kind=gameType(style);
    const party=style==='rivals';
    return <>
        <div className="gb-box gb-mode"><Cartridge i={games.indexOf(kind)}/><div><h2>{kind.name}</h2><p>{kind.intro}</p></div></div>
        <div className="gb-box gb-stack">
            <h3>{party?'选出同场角色 · '+ids.length+' / 3':'和谁一起玩？'}</h3>
            {party?<><div className="gb-cast">{people.map(p=><button key={p.id} aria-pressed={ids.includes(p.id)}
                    onClick={()=>update({...config,ids:ids.includes(p.id)?ids.filter(id=>id!==p.id):ids.concat(p.id)})}
                    disabled={ids.length>=3&&!ids.includes(p.id)}>
                    <Avatar person={p}/><span>{p.name}</span>{ids.includes(p.id)?<Check/>:<Plus/>}</button>)}</div>
                <small>参演角色的简介会一起交给模型。请先核对备注中是否含有不想公开的设定。</small></>
                :<Picker people={people} id={ids[0]||''} choose={id=>update({...config,ids:[id]})}/>}
            <div className="gb-row"><h3>初始好感度</h3><strong><Heart weight="fill"/> {initial}</strong></div>
            <input type="range" aria-label="初始好感度" min={-100} max={100} value={initial} onChange={e=>update({...config,initial:Number(e.target.value)})}/>
            <h3>回合数</h3><div className="gb-count">{[3,5,8,10].map(n=><button key={n} aria-pressed={n===count}
                onClick={()=>{update({...config,count:n});trackEvent('选择攻略回合数',{rounds:n})}}>{n} 回合</button>)}</div>
        </div>
        <div className="gb-box gb-stack">
            <h3><Sparkle weight="duotone"/> 幻想场景</h3>
            <div className="gb-count gb-themes">{scenes.map(s=><button key={s} aria-pressed={s===scene||(!scene&&s==='自由想象')}
                onClick={()=>{update({...config,scene:s==='自由想象'?'':s});trackEvent('选择幻想场景预设',{preset:s})}}>{s}</button>)}</div>
            <textarea className="gb-field" aria-label="幻想场景" placeholder="自定义开场，比如在一场夏日烟火大会偶遇……" rows={3} value={scene}
                maxLength={1200} onChange={e=>update({...config,scene:e.target.value})}/>
        </div>
        {issue&&<button className="gb-box gb-row" onClick={preferences}>{issue}<CaretRight/></button>}
        <button className="gb-primary" disabled={ids.length<(party?2:1)} onClick={issue?preferences:start}>
            <GameController weight="fill"/>{issue?'选择独立 API':'开始游戏'}</button>
    </>;
}
