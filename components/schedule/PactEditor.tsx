import React, {useEffect, useRef, useState} from 'react';
import {X, Trash, Check} from '@phosphor-icons/react';
import type {Task} from '../../types';
import {useOS} from '../../context/OSContext';
import {useLocalBackHandler} from '../../hooks/useLocalBackHandler';
import {fitEditorViewport} from '../../utils/fitEditorViewport';
import {taskAudience,taskSupervisorIds,taskVisibleTo} from '../../utils/sharedTasks';
import {prepareTask,writePact} from '../../utils/pactBook';
import {markAmsgStateDirty} from '../../utils/amsgStateSync';
import './timePact.css';

export function PactSheet({title,children,close,busy=false,priority=80}:{
    title:string; children:React.ReactNode;close:()=>void;busy?:boolean;priority?:number;
}){
    const ref=useRef<HTMLDialogElement>(null);
    useEffect(()=>{
        const sheet=ref.current!;
        sheet.showModal();
        const cleanup=fitEditorViewport(sheet,sheet.querySelector<HTMLElement>('.tp-body')!,'tp');
        return ()=>{cleanup();sheet.close();};
    },[]);
    useLocalBackHandler(()=>{if(!busy)close();return true;},priority);
    return <dialog ref={ref} className="tp-sheet tp-palette" aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
        <div className="tp-row tp-heading"><h2>{title}</h2>
            <button type="button" className="tp-icon" aria-label="关闭" disabled={busy} onClick={close}><X size={18}/></button>
        </div>
        <div className="tp-body">{children}</div>
    </dialog>;
}

export function usePactSync(){
    const {characters,userProfile,groups,realtimeConfig}=useOS();
    return (before:Task|null,after:Task|null)=>{
        for(const char of characters){
            if(!char.activeMsg2Config?.enabled)continue;
            const was=before && taskVisibleTo(before,char.id);
            const is=after && taskVisibleTo(after,char.id);
            if(was||is)markAmsgStateDirty({char,userProfile,groups,realtimeConfig},was?'invalidate':'refresh');
        }
    };
}

const supportTypes=[['company','陪伴'],['encourage','鼓励'],['supervise','监督']] as const;
export type PactDraft={task:Task;original?:Task};

export default function PactEditor({draft,close,saved}:{
    draft:PactDraft;close:()=>void;saved:(t:Task|null)=>void
}){
    const {characters}=useOS();
    const sync=usePactSync();
    const [value,setValue]=useState<Task>(()=>({...draft.task,audience:taskAudience(draft.task)}));
    const [confirm,setConfirm]=useState(false);
    const [error,setError]=useState('');
    const [busy,setBusy]=useState(false);
    const lock=useRef(false);
    const wish=value.kind!=='personal',audience=taskAudience(value),ids=taskSupervisorIds(value);
    const patch=(next:Partial<Task>)=>{setConfirm(false);setError('');setValue(v=>({...v,...next}));};
    async function save(remove=false){
        if(lock.current)return;
        lock.current=true;setBusy(true);
        try{
            const result=remove?null:prepareTask(value,characters);
            if(result&&draft.original&&result.title!==draft.original.title)delete result.feedback;
            await writePact(draft.original||null,result);
            sync(draft.original||null,result);
            saved(result);
        }catch(e){setError(e instanceof Error?e.message:'没有保存，请再试一次');}
        finally{setBusy(false);lock.current=false;}
    }

    return <PactSheet title={draft.original?'编辑这件事':'记入时光契约'} close={close} busy={busy}>
        <fieldset className="tp-stack" disabled={busy}>
            <div className="tp-options">
                <button aria-pressed={!wish} onClick={()=>patch({kind:'personal'})}>日程</button>
                <button aria-pressed={wish} onClick={()=>patch({kind:'wish'})}>心愿单</button>
            </div>
            <label>{wish?'想实现的心愿':'想记住的事'}
                <textarea rows={2} maxLength={500} placeholder={wish?'想把春天的照片洗出来…':'比如，下午去面试'} value={value.title}
                    onChange={e=>patch({title:e.target.value})}/>
            </label>
            <div className="tp-pair">
                <label>日期{wish?'（可选）':''}<input aria-label="日期" type="date" value={value.deadline||''} onChange={e=>patch({deadline:e.target.value})}/></label>
                <label>时间（可选）<input aria-label="时间" type="time" value={value.plannedTime||''} onChange={e=>patch({plannedTime:e.target.value})}/></label>
            </div>
            {wish&&(value.deadline||value.plannedTime)&&<button className="tp-link" onClick={()=>patch({deadline:undefined,plannedTime:undefined})}>不设期限</button>}
            <div>
                <h3>想让谁记得</h3>
                <div className="tp-options">
                    <button aria-pressed={audience==='private'} onClick={()=>patch({audience:'private'})}>仅自己</button>
                    <button aria-pressed={audience==='selected'} onClick={()=>patch({audience:'selected'})}>选角色</button>
                    <button aria-pressed={audience==='all'} onClick={()=>patch({audience:'all'})}>所有角色</button>
                </div>
                {audience==='selected'&&<div className="tp-people">{characters.length?characters.map(c=>
                    <button key={c.id} aria-pressed={ids.includes(c.id)}
                        onClick={()=>patch({supervisorIds:ids.includes(c.id)?ids.filter(i=>i!==c.id):[...ids,c.id]})}>
                        {ids.includes(c.id)&&<Check weight="bold"/>}{c.name}
                    </button>):<small>添加角色后就能邀请 TA。</small>}</div>}
                <small>{audience==='private'?'这条记录只放在你的手帐里。':'各自记得，彼此看不到名单。'}</small>
            </div>
            {wish&&audience!=='private'&&<div>
                <h3>希望 TA 怎么陪你</h3>
                <div className="tp-options">{supportTypes.map(([id,name])=>
                    <button key={id} aria-pressed={(value.support||'supervise')===id} onClick={()=>patch({support:id})}>{name}</button>)}</div>
            </div>}
            {error&&<p className="tp-error" role="alert">{error}</p>}
            {confirm?<div className="tp-row">
                <button className="tp-link" onClick={()=>setConfirm(false)}>先留着</button>
                <button className="tp-danger" onClick={()=>save(true)}>确认删除</button>
            </div>:<div className="tp-row">
                {draft.original&&<button className="tp-link" onClick={()=>setConfirm(true)}><Trash/>删除</button>}
                <button className="tp-primary tp-grow" onClick={()=>save()}>{wish?'收进心愿单':'收进日历'}</button>
            </div>}
        </fieldset>
    </PactSheet>;
}
