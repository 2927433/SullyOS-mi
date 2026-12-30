import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {ChatCircleDots, Check, Copy, DownloadSimple, Envelope, EnvelopeOpen, Feather, MagnifyingGlass, PencilSimple, Trash, UserPlus, X} from '@phosphor-icons/react';
import {useOS} from '../../context/OSContext';
import {useLocalBackHandler} from '../../hooks/useLocalBackHandler';
import {penGenerate, penReview, resolvePenApi} from '../../utils/penApi';
import {penLength, penNames, sealed, updatePenWork, type PenWork} from '../../utils/penShelf';
import {shareOrDownloadBlob} from '../../utils/shareExport';
import type {CharacterProfile} from '../../types';
import TokenImg from '../os/TokenImg';
import PenMemories from './PenMemories';
import './penReader.css';

type Props={
    work:PenWork; settings:()=>void; edit:()=>void; close:()=>void; remove:()=>void;
};
const date=(ms:number)=>new Date(ms).toLocaleDateString('zh-CN',{month:'long',day:'numeric'});
const message=(e:unknown)=>e instanceof Error?e.message:'请稍后再试';
const jump=(node:HTMLElement|null)=>node?.scrollIntoView?.({block:'start'});
const fileName=(title:string)=>Array.from(title.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_')).slice(0,58).join('')+'.txt';

function Avatar({char}:{char?:CharacterProfile}){
    return <span className="pr-portrait" aria-hidden="true">
        {char?.name.slice(0,1)||'读'}
        {char?.avatar&&<TokenImg key={char.avatar} value={char.avatar} alt="" onError={e=>{e.currentTarget.hidden=true;}}/>}
    </span>;
}

// Only the explicit invitation submits a paid request. Changing the selected list is local.
function Guests({people,ids,setIds}:{people:CharacterProfile[];ids:string[];setIds:(v:string[])=>void}){
    const [query,search]=useState('');
    const shown=people.filter(c=>c.name.toLowerCase().includes(query.trim().toLowerCase()));
    return <>
        {people.length>6&&<label className="pr-search">
            <MagnifyingGlass size={18}/>
            <input className="pn-field" placeholder="找一位读者" aria-label="搜索读者" value={query} onChange={e=>search(e.target.value)}/>
        </label>}
        <div className="pr-guests">
            {shown.map(char=>{
                const selected=ids.includes(char.id);
                return <button key={char.id} aria-pressed={selected}
                    onClick={()=>setIds(selected?ids.filter(id=>id!==char.id):[...ids,char.id])}>
                    <Avatar char={char}/><span className="pn-grow">{char.name}</span>
                    {selected&&<Check weight="bold" size={14}/>}
                </button>;
            })}
            {!shown.length&&<small>没找到这位读者。</small>}
        </div>
    </>;
}

export default function PenReader(props:Props){
    return <Reading key={props.work.id} {...props}/>;
}

function Reading({work:input,settings,edit,close,remove}:Props){
    const {characters,apiPresets,userProfile,addToast}=useOS();
    const [local,setLocal]=useState<PenWork>();
    // Book comments live in a separate store and never bump a manuscript's edit time.
    const work=local&&(local.updatedAt>input.updatedAt||
        (local.updatedAt===input.updatedAt&&local.comments.length>input.comments.length))?local:input;
    const [size,setSize]=useState(17);
    const [guess,setGuess]=useState('');
    const [result,setResult]=useState('');
    const [inviting,invite]=useState(false);
    const [chosen,choose]=useState<string[]>([]);
    const [busy,setBusy]=useState('');
    const [error,setError]=useState('');
    const [offset,mark]=useState(0);
    const active=useRef<AbortController|null>(null);
    const section=useRef<HTMLElement>(null);
    const header=useRef<HTMLDivElement>(null);
    const next=useRef<HTMLSpanElement>(null);
    const people=useRef(characters);
    const current=useRef(work);
    const book=work.mode==='book',hidden=sealed(work);
    const byId=(id?:string)=>characters.find(c=>c.id===id);
    const author=byId(work.authorId);
    const cast=work.mode==='theater'?work.castId:work.authorId;
    const writer=hidden?'匿名来信':book?'共创手稿':work.mode==='theater'?'独立番外':author?.name||'未署名';
    const valid=chosen.filter(id=>id!==work.authorId&&byId(id));
    const total=penLength(work.body);
    const candidates=characters.filter(c=>!work.candidates?.length||work.candidates.includes(c.id));
    const guests=characters.filter(c=>c.id!==work.authorId);
    let configured=true;
    try {resolvePenApi(apiPresets);}catch{configured=false;}
    useLayoutEffect(()=>{people.current=characters;current.current=work;},[characters,work]);
    useLayoutEffect(()=>{if(offset)jump(next.current);},[offset]);
    useEffect(()=>()=>{active.current?.abort();},[]);

    useLocalBackHandler(()=>{
        if(active.current)active.current.abort();
        else invite(false);
        return true;
    },35,!!busy||inviting);

    async function run(label:string,act:(signal:AbortSignal)=>Promise<void>){
        if(active.current)return;
        const controller=new AbortController();
        active.current=controller;
        setBusy(label);setError('');
        try{await act(controller.signal);}
        catch(e){if(!controller.signal.aborted)setError(message(e));}
        finally{active.current=null;setBusy('');}
    }

    function reveal(id?:string){
        void run('正在拆信',async()=>{
            const revealed=await updatePenWork(work,{revealed:true});
            setLocal(revealed);
            const prefix=!id?'':id===work.authorId?'猜对了，':'这次没猜中，';
            setResult(author?prefix+'落款是 '+author.name+'。':'署名的笔友已经离开。');
        });
    }
    function continueWriting(){
        const mode=work.mode;
        if(hidden||mode==='book')return;
        if(!configured)return settings();
        invite(false);
        void run('续篇落笔中…',async signal=>{
            const char=byId(cast);
            if(cast&&!char)throw Error('原来的角色已不在通讯录中。');
            const response=await penGenerate({mode,char,user:userProfile,presets:apiPresets,previous:work.body,
                instruction:work.instruction||'',context:work.context,words:work.words,anonymous:work.anonymous,signal});
            if(signal.aborted)return;
            if(!response?.body.trim())throw Error('这次没有新下文，原稿已保留。');
            if(cast&&!people.current.some(c=>c.id===cast))throw Error('原来的角色已不在通讯录中。');
            const body=work.body+'\n\n'+response.body.trim();
            const updated=await updatePenWork(work,{body,truncated:!!response.truncated});
            setLocal(updated);
            mark(work.body.length);
        });
    }
    function sendInvites(){
        if(!valid.length||hidden)return;
        if(!configured)return settings();
        void run('邀请读者中…',async signal=>{
            const failures:string[]=[];
            for(const [i,id] of valid.entries()){
                if(signal.aborted)return;
                const char=people.current.find(c=>c.id===id);
                if(!char)continue;
                if(current.current.body!==work.body||current.current.title!==work.title)throw Error('稿件已更改，请重新邀请。');
                setBusy(char.name+' 正在读 · '+(i+1)+' / '+valid.length);
                let text:string;
                try{
                    text=(await penReview({char,user:userProfile,presets:apiPresets,title:work.title,body:work.body,signal})).trim();
                    if(!text)throw Error('还没收到回信');
                }catch(e){
                    if(signal.aborted)return;
                    failures.push(char.name+' · '+message(e));
                    continue;
                }
                if(signal.aborted)return;
                if(!people.current.some(c=>c.id===id))continue;
                const comment={id:crypto.randomUUID(),charId:id,text,at:Date.now()};
                const updated=await updatePenWork(work,{comments:[comment]});
                setLocal(updated);
                choose(prev=>prev.filter(k=>k!==id));
            }
            if(failures.length)setError(failures.join('。'));
            else invite(false);
        });
    }
    async function copy(){
        try{await navigator.clipboard.writeText(work.body);addToast('正文已复制','success');}
        catch{addToast('请长按正文选取文字','info');}
    }
    async function saveText(){
        try{
            const blob=new Blob([work.title+'\n\n'+work.body],{type:'text/plain;charset=utf-8'});
            const state=await shareOrDownloadBlob({blob,fileName:fileName(work.title),preferDownloadOnWeb:true});
            if(state==='downloaded')addToast('已导出 TXT','success');
        }catch{addToast('导出失败，可以先复制正文','error');}
    }
    const feedback=<>
        {busy&&<div className="pn-row pr-status" role="status">
            <span className="pn-grow">{busy}</span><button disabled={busy==='正在拆信'} onClick={()=>active.current?.abort()}>取消</button>
        </div>}
        {error&&<p className="pr-error" role="alert">{error}</p>}
    </>;
    return <div className="pn-stack pr-reader">
        <article className="pn-panel pr-sheet">
            <div className="pr-intro" ref={header}>
                <div className="pr-edition"><Feather size={15} weight="duotone"/>{penNames[work.mode]}</div>
                <h2>{work.title}</h2>
                <p>{writer}　·　{date(work.createdAt)}　·　{total} 字</p>
            </div>
            <div className="pn-row pr-tools">
                <button onClick={()=>jump(section.current)}>
                    {hidden?<Envelope size={16}/>:<ChatCircleDots size={16}/>}{hidden?'猜作者':'读者来信 '+work.comments.length}
                </button>
                <span className="pn-grow"/>
                <button aria-label="缩小字号" disabled={size<=15} onClick={()=>setSize(size-2)}>A−</button>
                <button aria-label="放大字号" disabled={size>=23} onClick={()=>setSize(size+2)}>A+</button>
            </div>
            <div className="pr-prose" style={{fontSize:size}}>
                {offset?<>{work.body.slice(0,offset)}<span ref={next}>{work.body.slice(offset)}</span></>:work.body||'这本手稿还没有正文。'}
            </div>
            <div className="pr-end" aria-hidden="true"><Feather size={16}/></div>
            {work.truncated&&<small>故事停在了这里。{hidden?'揭晓作者后可以接着写。':'可以从断处接着写。'}</small>}
            <div className="pr-actions">
                <button onClick={copy} disabled={!total}><Copy size={16}/>复制正文</button>
                {!book&&<button onClick={saveText}><DownloadSimple size={16}/>存为 TXT</button>}
                {!book&&!hidden&&<button onClick={edit} disabled={!!busy}><PencilSimple size={16}/>编辑</button>}
            </div>
            {!book&&!hidden&&<button className="pn-soft pr-more" onClick={continueWriting} disabled={!!busy}>
                <Feather size={17}/>{work.mode==='theater'?'续写番外':'接着写'}
            </button>}
            {!hidden&&(work.mode==='theater'||work.mode==='parallel')&&<PenMemories work={work} disabled={!!busy}/>}
            {!inviting&&!hidden&&feedback}
        </article>

        {hidden?<section className="pn-stack pn-panel pr-seal" ref={section}>
            <h3><Envelope size={21} weight="duotone"/>猜猜是谁写的？</h3>
            {candidates.length>0&&<select className="pn-field" aria-label="猜作者" value={guess} disabled={!!busy} onChange={e=>setGuess(e.target.value)}>
                <option value="">选一位笔友</option>
                {candidates.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
            </select>}
            <div className="pn-row">
                {candidates.length>0&&<button className="pn-go pn-grow" disabled={!guess||!!busy} onClick={()=>reveal(guess)}>猜好啦，拆信</button>}
                <button className="pn-soft" disabled={!!busy} onClick={()=>reveal()}>直接揭晓</button>
            </div>
            {feedback}
        </section>:<section className="pn-stack pr-mail" ref={section}>
            {result&&<div className="pn-panel pr-seal pn-row" role="status"><EnvelopeOpen size={22} weight="duotone"/>{result}</div>}
            <div className="pn-row">
                <h3 className="pn-grow"><ChatCircleDots size={21} weight="duotone"/>读者来信</h3>
                {guests.length>0&&!!total&&<button className="pn-soft" disabled={!!busy} onClick={()=>{
                    setError('');invite(v=>!v);
                }}>{inviting?<><X size={16}/>收起</>:<><UserPlus size={16}/>邀请读者</>}</button>}
            </div>
            {inviting&&<div className="pn-panel pn-stack">
                <fieldset disabled={!!busy} className="pn-stack">
                    <Guests people={guests} ids={chosen} setIds={choose}/>
                    <small>每人单独读稿，只在这里留言。</small>
                    {configured?<button className="pn-go" onClick={sendInvites} disabled={!valid.length}>
                        {valid.length?'请 '+valid.length+' 位读者写短评':'选择读者'}
                    </button>:<button className="pn-go" onClick={settings}>选择笔友会 API</button>}
                </fieldset>
                {feedback}
            </div>}
            {!inviting&&!work.comments.length&&<p className="pr-empty">
                {!total?'写下第一段后，就可以邀请读者了。':guests.length?'还没有人给这篇故事写短评。':'认识更多笔友后，邀请他们读读这篇吧。'}
            </p>}
            {[...work.comments].reverse().map(c=>{
                const reviewer=byId(c.charId);
                return <div key={c.id} className="pn-panel pr-letter">
                    <div className="pn-row"><Avatar char={reviewer}/>
                        <strong className="pn-grow">{reviewer?.name||'曾经的读者'}</strong><small>{date(c.at)}</small>
                    </div>
                    <p>{c.text}</p>
                </div>;
            })}
        </section>}
        <div className="pr-foot">
            <button onClick={()=>jump(header.current)}>回到篇首</button>
            <button onClick={close} disabled={!!busy}>返回书架</button>
            {!book&&<button onClick={remove} disabled={!!busy}><Trash size={15}/>删除作品</button>}
        </div>
    </div>;
}
