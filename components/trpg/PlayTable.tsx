import React, {useState} from 'react';
import { Eye, Feather, Fire, MapPin } from '@phosphor-icons/react';
import type { GameSession, GameAtmosphere } from '../../types';
import { attributeNames, attributePoints, actionDetails } from '../../utils/trpgDice';
import { sceneFor, atmospheres, sceneName } from '../../utils/trpgAtmosphere';
import { Scenery } from './Scenery';
import TokenImg from '../os/TokenImg';

export function Cover({scene,token,title,chapter,place}:{scene:GameAtmosphere; token?:string; title:string; chapter:string; place?:string}) {
    const [failed,setFailed]=useState<string>();
    const image=token && token!==failed;
    return <span className="rp-cover" data-art={scene} data-painted={image||undefined}>
        <Scenery scene={scene}/>
        {image && <TokenImg value={token} alt="" onError={()=>setFailed(token)}/>}
        <span className="rp-caption">
            <span className="rp-chapter">{chapter}</span>
            <strong className="rp-title" data-long={title.length>6}>{title}</strong>
            {place&&<span className="rp-place"><MapPin/>{place}</span>}
        </span>
    </span>
}
export function SceneSelector({value,auto,onChange}:{value:GameAtmosphere|'';auto:GameAtmosphere;onChange:(key:GameAtmosphere|'')=>void}) {
    return <label className="rp-row">剧本画风<select value={value} onChange={e=>onChange(e.target.value as GameAtmosphere|'')}>
        <option value="">自动 · {sceneName(auto)}</option>
        {atmospheres.map(k=><option key={k} value={k}>{sceneName(k)}</option>)}
    </select></label>;
}
export function Attributes({scene,points,change}:{scene:GameAtmosphere;points?:number[];change?:(points:number[])=>void}) {
    const names=attributeNames(scene);
    const values=attributePoints(points);
    return <>
        <div className="rp-points">{names.map((name,i)=>
            <label key={name}>{name}
            {change?<select aria-label={name+'加值'} value={values[i]} onChange={e=>{
                const next=[...values],other=values.indexOf(Number(e.target.value));
                if(other<0)return;
                [next[i],next[other]]=[next[other],next[i]];
                change(next);
            }}>{[1,2,3].map(n=><option key={n} value={n}>+{n}</option>)}</select>:<b>+{values[i]}</b>}
            </label>
        )}</div>
        <p>{change?'调整一项会与另一项交换加值。':''}骰点加属性，满 8 点勉强成功，满 15 点成功。原骰 1 点大失败，20 点大成功。</p>
    </>;
}
interface ChoiceProps {
    game:GameSession;
    selected?:number;
    onPick:(label:string,attribute:number,choice:number)=>void;
}
const symbols=[Fire,Eye,Feather];
export function ActionCards({game,selected,onPick}:ChoiceProps){
    const scene=sceneFor(game);
    const names=attributeNames(scene),values=attributePoints(game.attributes);
    return <div className="rp-choices">
        {game.suggestedActions?.slice(0,3).map((a,i)=>{
            const {label,attribute,skill}=actionDetails(a,i,scene);
            const Icon=symbols[attribute];
            return <button key={i} data-attr={attribute} aria-pressed={selected===i} onClick={()=>onPick(label,attribute,i)}>
                <div><Icon size={18}/>{!game.diceDisabled&&<strong>+{values[attribute]}</strong>}</div>
                <b>{names[attribute]} · {skill}</b>
                <span>{label}</span>
            </button>
        })}
    </div>;
}
