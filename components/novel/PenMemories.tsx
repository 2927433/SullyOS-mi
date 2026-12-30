import React, {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {BookmarkSimple, Feather, Heart, PencilSimple, X} from '@phosphor-icons/react';
import {useOS} from '../../context/OSContext';
import {useLocalBackHandler} from '../../hooks/useLocalBackHandler';
import {fitEditorViewport} from '../../utils/fitEditorViewport';
import {parseLocalDateKey} from '../../utils/localDate';
import {getScheduleDateKey} from '../../utils/scheduleTime';
import type {MemoryNode} from '../../utils/memoryPalace/types';
import type {PenMemoryEntry} from '../../utils/penMemories';
import type {PenWork} from '../../utils/penShelf';
import TokenImg from '../os/TokenImg';
import './penMemories.css';

type Props = {work: PenWork; disabled: boolean};
type Phase = 'choose' | 'preview' | 'edit' | 'revoke';
const message = (e:unknown) => e instanceof Error ? e.message : '没能完成这一步，请稍后再试。';
const ready = (api?:{baseUrl:string;apiKey:string;model:string}) =>
    !!(api?.baseUrl?.trim() && api.apiKey?.trim() && api.model?.trim());

// Merely reading, sharing or editing a story never runs the memory pipeline.
export default function PenMemories({work,disabled}:Props) {
    const [open,setOpen] = useState(false);
    const count = work.memoryLinks?.length || 0;
    return <>
        <button className="pr-more pm-open" disabled={disabled} onClick={()=>setOpen(true)}>
            {count ? <><BookmarkSimple size={18} weight="fill"/>管理回忆 · {count} 位已记录</>
                : <><Heart size={18} weight="duotone"/>让故事成为回忆</>}
        </button>
        {open && <MemorySheet work={work} close={()=>setOpen(false)}/>}
    </>;
}

function MemorySheet({work,close}:{work:PenWork;close:()=>void}) {
    const {characters,userProfile,memoryPalaceConfig,remoteVectorConfig,addToast} = useOS();
    const dialog = useRef<HTMLDialogElement>(null);
    const body = useRef<HTMLDivElement>(null);
    const pending = useRef<AbortController|null>(null);
    const saving = useRef(false);
    const mounted = useRef(false);
    const [source] = useState(work);
    const [entries,setEntries] = useState<PenMemoryEntry[]>();
    const [role,setRole] = useState('');
    const [phase,setPhase] = useState<Phase>('choose');
    const [date,setDate] = useState('');
    const [partial,setPartial] = useState(false);
    const [checked,setChecked] = useState<number[]>([]);
    const [draft,setDraft] = useState<MemoryNode[]>([]);
    const [error,setError] = useState('');
    const [busy,setBusy] = useState('');
    const previous = entries?.find(e=>e.charId===role);
    const char = characters.find(c=>c.id===role);
    const labels = useMemo(()=>{
        const groups=new Map<string,string[]>();
        const names=new Map<string,string>();
        for(const c of characters){
            const ids=groups.get(c.name);
            if(ids)ids.push(c.id);else groups.set(c.name,[c.id]);
        }
        groups.forEach((ids,label)=>ids.forEach((id,i)=>names.set(id,ids.length>1 ? label+' · '+(i+1) : label)));
        return names;
    },[characters]);
    const name = labels.get(role) || '已移除的角色';
    const reviewing = phase==='preview' || phase==='edit';
    const managing = !!previous && phase==='choose';
    const changed = source.body!==work.body || source.title!==work.title;
    const paragraphs = useMemo(()=>source.body.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),[source]);
    const text = partial ? paragraphs.filter((_,i)=>checked.includes(i)).join('\n\n') : source.body;
    const dateOK = !!parseLocalDateKey(date);
    const problem = !char ? (previous?'该角色已移除，仍可撤回这份回忆。':'请选择要记住这段经历的角色。')
        : !char.memoryPalaceEnabled ? '请先在记忆宫殿为 '+name+' 开启记忆。'
        : !ready(memoryPalaceConfig?.embedding) ? '请先在记忆宫殿设置里配置 Embedding API。'
        : !previous && !ready(memoryPalaceConfig?.lightLLM) ? '请先在记忆宫殿设置里配置副 API。'
        : changed ? '原稿已更改，请关闭后重新打开。' : '';

    function reset(id:string,list:PenMemoryEntry[]) {
        pending.current?.abort();
        pending.current=null;
        setBusy('');setError('');setPhase('choose');setDraft([]);
        setRole(id);
        setDate(list.find(e=>e.charId===id)?.date || getScheduleDateKey(characters.find(c=>c.id===id)));
    }

    useLayoutEffect(()=>{
        mounted.current=true;
        const sheet=dialog.current!;
        sheet.showModal();
        const cleanup=fitEditorViewport(sheet,body.current!,'pn');
        let active=true;
        void import('../../utils/penMemories').then(m=>m.listPenMemories(source.id)).then(rows=>{
            if(!active)return;
            setEntries(rows);
            const invited=source.mode==='theater'?source.castId:source.authorId;
            const initial=rows.find(e=>e.charId===invited)?.charId || rows[0]?.charId ||
                (characters.some(c=>c.id===invited)?invited:'');
            reset(initial || '',rows);
        }).catch(e=>{if(active)setError(message(e));});
        return ()=>{
            active=false;mounted.current=false;
            pending.current?.abort();
            cleanup();sheet.close();
        };
    },[]);
    useLayoutEffect(()=>{if(body.current)body.current.scrollTop=0;},[phase,role]);

    function back() {
        if(saving.current)return;
        if(document.activeElement instanceof HTMLTextAreaElement && body.current?.contains(document.activeElement)){
            document.activeElement.blur();
        }else if(phase!=='choose' || pending.current){
            if(entries)reset(role,entries);
        }else close();
    }
    useLocalBackHandler(()=>{back();return true;},85);

    async function preview() {
        if(!char || previous || problem || phase!=='choose' || busy || pending.current || !dateOK || !text.trim())return;
        const ctrl=new AbortController();
        pending.current=ctrl;setError('');setBusy('正在整理回忆…');
        try{
            const {previewPenMemory}=await import('../../utils/penMemoryPreview');
            if(ctrl.signal.aborted)return;
            const nodes=await previewPenMemory({text,char,user:userProfile,date,llm:memoryPalaceConfig.lightLLM,signal:ctrl.signal});
            if(ctrl.signal.aborted)return;
            if(!nodes.length)throw Error('这次没有整理出回忆，试试换些段落。');
            if(nodes.some(n=>n.charId!==char.id))throw Error('记忆归属已变化，请重新整理。');
            setDraft(nodes);setPhase('preview');
        }catch(e){if(!ctrl.signal.aborted)setError(message(e));}
        finally{if(pending.current===ctrl){pending.current=null;if(mounted.current)setBusy('');}}
    }

    const canSave = reviewing && !!char && !problem && dateOK && draft.length>0 &&
        draft.every(n=>n.charId===role && n.content.trim()) && ((phase==='edit')===!!previous);
    // These are the only two paths to a mutation. Both require a separate, named confirmation.
    async function commit() {
        if(saving.current || busy || !entries || (phase==='revoke'?!previous:!canSave))return;
        saving.current=true;setError('');setBusy(phase==='revoke'?'正在撤回…':'正在保存…');
        try{
            const store=await import('../../utils/penMemories');
            if(phase==='revoke' && previous){
                await store.revokePenMemories(previous,remoteVectorConfig);
                addToast('已撤回这篇故事的回忆','success');
            }else if(canSave && char){
                await store.savePenMemories({work:source,char,date,previous,
                    nodes:draft.map(n=>({...n,content:n.content.trim()})),
                    embedding:memoryPalaceConfig.embedding,remote:remoteVectorConfig});
                addToast(name+(previous?' 的回忆已更新':' 记住了这段故事'),'success');
            }
            if(mounted.current)close();
        }catch(e){if(mounted.current){setError(message(e));setBusy('');saving.current=false;}}
    }

    return <dialog className="pn-theme pn-sheet pm-sheet" aria-label="让故事成为回忆" ref={dialog}
        onCancel={e=>{e.preventDefault();back();}}>
        <div className="pn-stack">
            <div className="pn-row">
                <h2 className="pn-heading pn-grow"><Heart size={20} weight="duotone"/>
                    {phase==='revoke'?'撤回记忆':phase==='edit'?'修改回忆':phase==='preview'?'回忆预览':managing?'管理回忆':'让故事成为回忆'}
                </h2>
                <button className="pn-icon" aria-label="关闭回忆" disabled={saving.current} onClick={close}><X size={20}/></button>
            </div>
            <div ref={body} className="pn-options pn-stack">
                {!entries && !error && <p className="pn-hint">翻找记录中…</p>}
                {entries && <>
                    <label className="pn-label">记忆归属
                        <span className="pn-row pm-target">
                            {char?.avatar && <span className="pn-avatar" aria-hidden="true">{char.name.slice(0,1)}
                                <TokenImg key={char.avatar} value={char.avatar} alt="" onError={e=>{e.currentTarget.hidden=true;}}/>
                            </span>}
                            <select className="pn-field pn-grow" aria-label="记忆归属" value={role} disabled={!!busy || phase==='revoke'}
                                onChange={e=>reset(e.target.value,entries)}>
                                <option value="">选择角色</option>
                                {characters.map(c=><option value={c.id} key={c.id}>{labels.get(c.id)}
                                    {entries.some(item=>item.charId===c.id)?' · 已记录':''}</option>)}
                                {entries.filter(item=>!labels.has(item.charId)).map((item,i)=>
                                    <option value={item.charId} key={item.charId}>已移除的角色 {i+1} · {item.date}</option>)}
                            </select>
                        </span>
                    </label>
                    {phase==='revoke' && previous ? <section className="pn-panel pn-stack">
                        <strong>从 {name} 的记忆里撤回《{source.title}》？</strong>
                        <p>会移除这篇故事对应的宫殿记忆和关联档案。故事原文、其他角色的回忆和私聊记录都会保留。</p>
                    </section> : managing && previous ? <>
                        <p className="pm-caption">{previous.date}　·　已记录 {previous.nodes.length} 条</p>
                        {previous.missing>0 && <p className="pn-hint">有 {previous.missing} 条已移除。{!previous.nodes.length?'撤回关联后可以重新整理。':''}</p>}
                        {previous.nodes.map(n=><p className="pn-panel pm-prose" key={n.id}>{n.content}</p>)}
                    </> : <>
                        <label className="pn-row pn-label">发生日期
                            <input type="date" className="pn-field pn-grow" aria-label="发生日期" value={date}
                                disabled={!!busy} onChange={e=>setDate(e.target.value)}/>
                        </label>
                        {!dateOK && <p className="pn-hint">请填写故事发生的日期。</p>}
                        {reviewing ? <>
                            <div className="pm-caption">
                                <strong>留给 {name} 的 {draft.length} 条回忆</strong>
                                <p>核对 TA 当时知道的事。确认后同步到记忆宫殿和神经链接，切换角色会放弃本次修改。</p>
                            </div>
                            {draft.map((node,i)=><div className="pm-note" key={node.id}>
                                <div className="pn-row"><label className="pn-grow" htmlFor={'pm-'+i}>回忆 {i+1}</label>
                                    {draft.length>1 && <button className="pn-text" disabled={!!busy} onClick={()=>
                                        setDraft(draft.filter((_,j)=>i!==j))}>移除</button>}
                                </div>
                                <textarea aria-label={'回忆 '+(i+1)} id={'pm-'+i} rows={4} className="pn-field"
                                    disabled={!!busy} value={node.content}
                                    onChange={e=>setDraft(draft.map((n,j)=>j===i?
                                        {...n,content:e.target.value,tags:[],entities:[]}:n))}/>
                            </div>)}
                        </> : <>
                            <div className="pn-row pm-range">
                                <button aria-pressed={!partial} disabled={!!busy} onClick={()=>setPartial(false)}>全文</button>
                                <button aria-pressed={partial} disabled={!!busy} onClick={()=>setPartial(true)}>勾选段落</button>
                            </div>
                            <p className="pn-hint">记忆宫殿会用副 API 整理{partial?'已选的 '+checked.length+' 段':'整篇正文'}。预览可以修改，确认前不会写入。</p>
                            {partial && <div>{paragraphs.map((p,i)=><label key={i} className="pm-paragraph">
                                <input type="checkbox" checked={checked.includes(i)} disabled={!!busy}
                                    onChange={e=>setChecked(e.target.checked?[...checked,i]:checked.filter(j=>i!==j))}/>
                                <span>{p}</span>
                            </label>)}</div>}
                        </>}
                    </>}
                </>}
            </div>
            {entries && problem && phase!=='revoke' && <p className="pn-hint">{problem}</p>}
            {error && <p className="pn-warn" role="alert">{error}</p>}
            {busy ? <div className="pn-row" role="status"><strong className="pn-grow">{busy}</strong>
                {pending.current && <button className="pn-soft" onClick={back}>取消</button>}</div>
                : entries && (phase==='revoke' ? <div className="pn-row">
                    <button className="pn-soft pn-grow" onClick={back}>保留</button>
                    <button className="pn-go pn-grow" onClick={commit}>确认撤回</button>
                </div> : managing && previous ? <div className="pn-row">
                    <button className="pn-soft pn-grow" onClick={()=>{setPhase('revoke');setError('');}}>撤回记忆</button>
                    <button className="pn-go pn-grow" disabled={!!problem||!previous.nodes.length} onClick={()=>{
                        setDraft(previous.nodes);setPhase('edit');setError('');
                    }}><PencilSimple size={16}/>修改回忆</button>
                </div> : reviewing ? <div className="pn-row">
                    <button className="pn-soft" onClick={()=>reset(role,entries)}>{previous?'取消':'重选'}</button>
                    <button className="pn-go pn-grow pm-confirm" disabled={!canSave} onClick={commit}>
                        {previous?'确认修改':'确认写入'} · {name}
                    </button>
                </div> : <button className="pn-go" disabled={!!problem||!dateOK||!text.trim()} onClick={preview}>
                    <Feather size={18}/>整理预览
                </button>)}
        </div>
    </dialog>;
}
