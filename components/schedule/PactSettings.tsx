import React,{useState} from 'react';
import {useOS} from '../../context/OSContext';
import {getPactMode,setPactMode,type PactMode} from '../../utils/timePact';
import {pactApi,pactPresetId,savePactPreset} from '../../utils/pactLetters';
import {PactSheet} from './PactEditor';
import {PictureChoice,type useLocalPicture} from './TimeLeopard';

export const themes={snow:'雪豹台历',soft:'樱花粉',minimal:'雾蓝灰',cyber:'夜空蓝'};
export type PactTheme=keyof typeof themes;
export function currentTheme():PactTheme{
    try{
        const key=localStorage.getItem('schedule_app_theme');
        if(key&&Object.hasOwn(themes,key))return key as PactTheme;
    }catch{}
    return 'snow';
}

export default function PactSettings({close,theme,changeTheme,hint,art}:{
    art:ReturnType<typeof useLocalPicture>;
    close:()=>void;theme:PactTheme;changeTheme:(theme:PactTheme)=>void;hint?:string;
}){
    const {apiPresets,characters,activeCharacterId}=useOS();
    const [preset,setPreset]=useState(pactPresetId);
    const [modes,setModes]=useState(()=>new Map(characters.map(c=>[c.id,getPactMode(c.id)])));
    const [error,setError]=useState(hint||'');
    const [tone,setTone]=useState(theme);
    const [query,setQuery]=useState('');
    const list=characters.filter(c=>c.name.toLowerCase().includes(query.trim().toLowerCase()))
        .sort((a,b)=>Number(b.id===activeCharacterId)-Number(a.id===activeCharacterId));
    function save(){
        try{
            if(preset&&preset!==pactPresetId())pactApi(apiPresets,preset);
            savePactPreset(preset);
            localStorage.setItem('schedule_app_theme',tone);
            for(const [id,mode] of modes)if(mode!==getPactMode(id))setPactMode(id,mode);
            changeTheme(tone);close();
        }catch(e){setError(e instanceof Error?e.message:'暂时无法保存，请再试一次');}
    }
    return <PactSheet title="时光契约设置" close={close} priority={95}>
        <div className="tp-stack">
            {error&&<div className="tp-error" role="alert">{error}</div>}
            <label>独立 API 方案
                <select value={preset} onChange={e=>{setPreset(e.target.value);setError('');}}>
                    <option value="">暂不生成回笺或寄语</option>
                    {preset&&!apiPresets.some(p=>p.id===preset)&&<option value={preset}>原方案已移除，请重选</option>}
                    {apiPresets.map(p=><option key={p.id} value={p.id}>{p.name} · {p.config.model}</option>)}
                </select>
                <small>只在你点名要一封心愿回笺或纪念日寄语时使用。请从系统设置已保存的方案中选择。</small>
            </label>
            <PictureChoice {...art}/>
            <label>台历配色<select value={tone} onChange={e=>setTone(e.target.value as PactTheme)}>
                {Object.entries(themes).map(([id,name])=><option key={id} value={id}>{name}</option>)}
            </select></label>
            <section>
                <h3>让 TA 帮我记日程</h3>
                <small>只随私聊回复判断，不额外请求。选「征求同意」时先留张小纸条。自动记下的安排只让这位角色知道。</small>
                {characters.length>6&&<input type="search" placeholder="找一位角色" value={query} onChange={e=>setQuery(e.target.value)}/>}
                {list.map(c=><label className="tp-person" key={c.id}>{c.name}
                    <select aria-label={c.name+' 的代记模式'} value={modes.get(c.id)||'off'}
                        onChange={e=>setModes(new Map(modes).set(c.id,e.target.value as PactMode))}>
                        <option value="off">关闭</option>
                        <option value="ask">征求同意</option>
                        <option value="auto">自动记录</option>
                    </select>
                </label>)}
                {!list.length&&<p className="tp-empty">{characters.length?'没找到这位角色':'添加角色后，就能邀请 TA 帮忙记日程了。'}</p>}
            </section>
            <button className="tp-primary tp-save" onClick={save}>保存设置</button>
        </div>
    </PactSheet>;
}
