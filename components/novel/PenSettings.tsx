import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {CaretRight,Feather,GearSix,X} from '@phosphor-icons/react';
import {useOS} from '../../context/OSContext';
import {AppID,type CharacterProfile} from '../../types';
import {useLocalBackHandler} from '../../hooks/useLocalBackHandler';
import {fitEditorViewport} from '../../utils/fitEditorViewport';
import {getPenApiId,openPenPresets,resolvePenApi,setPenApiId} from '../../utils/penApi';
import {getEnabledPresetTexts} from '../../utils/promptPresetBridge';
import {PEN_AUTO_CHANGE,PEN_AUTO_STATUS,readPenAuto,readPenAutoStatus,savePenAuto} from '../../utils/penAuto';
import TokenImg from '../os/TokenImg';

export function PenAvatar({char}:{char:CharacterProfile}){
    return <span className="pn-avatar">{char.name.slice(0,1)}
        {char.avatar&&<TokenImg key={char.avatar} value={char.avatar} alt="" onError={e=>{e.currentTarget.hidden=true;}}/>}
    </span>;
}

export function PenSettings({close,id}:{close:()=>void;id?:string}){
    const {apiPresets,characters,openApp}=useOS();
    const [preset,set]=useState(getPenApiId);
    const [role,choose]=useState(id??'');
    const [count,show]=useState<number>();
    const [error,fail]=useState('');
    const dialog=useRef<HTMLDialogElement>(null),body=useRef<HTMLDivElement>(null);
    useLayoutEffect(()=>{
        const sheet=dialog.current!;
        sheet.showModal();
        const done=fitEditorViewport(sheet,body.current!,'pn');
        return ()=>{done();sheet.close();};
    },[]);
    useLocalBackHandler(()=>{close();return true;},90);
    useEffect(()=>{
        let active=true;
        getEnabledPresetTexts('novel',role||undefined).then(items=>{if(active)show(items.length);});
        return ()=>{active=false;};
    },[role]);
    function save(){
        try{
            const old=getPenApiId();
            if(preset&&!apiPresets.some(p=>p.id===preset))throw Error('原方案已移除，请重新选择');
            setPenApiId(preset);
            if(preset)try{resolvePenApi(apiPresets);}catch(e){setPenApiId(old);throw e;}
            close();return true;
        }catch(e){fail(e instanceof Error?e.message:'没能保存设置');return false;}
    }
    return <dialog className="pn-theme pn-sheet" ref={dialog} aria-label="笔友会设置" onCancel={e=>{e.preventDefault();close();}}>
        <div className="pn-stack">
            <div className="pn-row"><h2 className="pn-heading pn-grow"><GearSix/>笔友会设置</h2><button aria-label="关闭设置" className="pn-icon" onClick={close}><X size={20}/></button></div>
            <div className="pn-options pn-stack" ref={body}>
                <label className="pn-label">笔友会独立 API
                    <select aria-label="笔友会独立 API" className="pn-field" value={preset} onChange={e=>{set(e.target.value);fail('');}}>
                        <option value="">暂不使用</option>
                        {preset&&!apiPresets.some(p=>p.id===preset)&&<option disabled value={preset}>原方案已删除</option>}
                        {apiPresets.map(p=><option key={p.id} value={p.id}>{p.name} · {p.config.model}</option>)}
                    </select>
                </label>
                <p className="pn-hint">写稿、共创、章节总结、评论和创作档案分析共用这个方案。可以随时关掉，原稿仍能阅读。</p>
                <div className="pn-panel pn-stack">
                    <label className="pn-label">文风预设
                        <select className="pn-field" value={role} onChange={e=>choose(e.target.value)}>
                            <option value="">全局 · 笔友会</option>
                            {characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </label>
                    <p className="pn-hint">全局规则和对应角色的规则会一起生效。只勾选「笔友会」就不会影响聊天。小剧场不选角色时只读全局规则。</p>
                    <button className="pn-soft" onClick={()=>{if(save()){openPenPresets(role);openApp(AppID.Preset);}}}>
                        <Feather/>管理文风预设{count!==undefined?' · '+count+' 条启用':''}<CaretRight/>
                    </button>
                </div>
            </div>
            {error&&<p className="pn-warn" role="alert">{error}</p>}
            <button className="pn-go" onClick={save}>保存设置</button>
        </div>
    </dialog>;
}

export function AutoDesk({settings}:{settings:(id?:string)=>void}){
    const {characters,apiPresets,addToast}=useOS();
    const [term,search]=useState('');
    const [expanded,expand]=useState('');
    const [,refresh]=useState(0);
    useEffect(()=>{
        const redraw=()=>refresh(n=>n+1);
        const events=[PEN_AUTO_CHANGE,PEN_AUTO_STATUS,'storage','sully:novel:api'];
        events.forEach(e=>window.addEventListener(e,redraw));
        return ()=>events.forEach(e=>window.removeEventListener(e,redraw));
    },[]);
    let ready=true;
    try{resolvePenApi(apiPresets);}catch{ready=false;}
    const filtered=characters.filter(c=>c.name.toLowerCase().includes(term.trim().toLowerCase()));
    return <>
        <div className="pn-auto-intro pn-stack">
            <h2>有灵感，就寄来一篇。</h2>
            <p>每位作者各自决定写什么，也可以不写。来稿只收进你的书架。</p>
            <small>按角色当地时间，在选定的一小时内打开并解锁小手机，每人每天最多请求一次。错过不补，没灵感也不再请求。</small>
            {!ready&&<button className="pn-soft" onClick={()=>settings()}>选择笔友会独立 API <CaretRight/></button>}
        </div>
        {characters.length>5&&<input className="pn-field" aria-label="搜索作者" placeholder="搜索作者" value={term} onChange={e=>search(e.target.value)}/>}
        {filtered.length===0&&<div className="pn-panel pn-hint">{characters.length?'没有找到这位作者。':'通讯录里有角色后，就可以邀请 TA 来投稿了。'}</div>}
        {filtered.map(c=>{
            const rule=readPenAuto(c.id),status=readPenAutoStatus(c.id),open=expanded===c.id;
            const save=(patch:Partial<typeof rule>)=>{
                if(!ready&&patch.enabled){settings(c.id);return;}
                try{savePenAuto(c.id,{...rule,...patch});}catch(e){addToast(e instanceof Error?e.message:'无法保存设置','error');}
            };
            return <section key={c.id} className="pn-panel pn-stack">
                <div className="pn-row"><PenAvatar char={c}/>
                    <button className="pn-grow pn-left" aria-expanded={open} onClick={()=>expand(open?'':c.id)}>
                        <strong>{c.name}</strong>
                        <small>{rule.enabled?(ready?'已开启':'等待选择方案'):'未开启'} · {rule.hour} 点 · {rule.anonymous?'匿名':'署名'} 〈调整〉</small>
                    </button>
                    <button className="pn-switch" role="switch" aria-label={c.name+' 自由来稿'} aria-checked={rule.enabled} onClick={()=>{if(!rule.enabled)expand(c.id);save({enabled:!rule.enabled});}}><span/></button>
                </div>
                {open&&<>
                    <label className="pn-row pn-label">写作时段
                        <select className="pn-field pn-grow" aria-label={c.name+' 写作时段'} value={rule.hour} onChange={e=>save({hour:Number(e.target.value)})}>
                            {Array.from({length:24},(_,i)=><option key={i} value={i}>{String(i).padStart(2,'0')}:00 – {String(i).padStart(2,'0')}:59</option>)}
                        </select>
                    </label>
                    <label className="pn-row"><input type="checkbox" checked={rule.anonymous} onChange={e=>save({anonymous:e.target.checked})}/>匿名寄来，先猜作者</label>
                    {status&&!rule.anonymous&&<p className="pn-hint">{status}</p>}
                    <button className="pn-soft" onClick={()=>settings(c.id)}>文风与 API <CaretRight/></button>
                </>}
            </section>;
        })}
    </>;
}
