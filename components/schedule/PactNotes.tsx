import React, {useEffect, useState} from 'react';
import {CaretDown, NotePencil} from '@phosphor-icons/react';
import {useOS} from '../../context/OSContext';
import {getPactNotes, PACT_CHANGED, resolvePactNote, type PactNote} from '../../utils/timePact';
import {BOOK_CHANGED} from '../../utils/pactBook';
import {markAmsgStateDirty} from '../../utils/amsgStateSync';
import './timePact.css';

export default function PactNotes({charId}:{charId?:string}){
    const {characters,groups,userProfile,realtimeConfig,addToast}=useOS();
    const [notes,setNotes]=useState<PactNote[]>([]);
    const [busy,setBusy]=useState(false);
    const [folded,setFolded]=useState('');
    const ids=JSON.stringify(charId?[charId]:characters.map(c=>c.id));
    useEffect(()=>{
        let seq=0;
        const owners=JSON.parse(ids) as string[];
        const load=async()=>{
            const n=++seq;
            try{
                const data=await Promise.all(owners.map(id=>getPactNotes(id)));
                if(n===seq)setNotes(data.flat());
            }catch{if(n===seq)setNotes([]);}
        };
        void load();
        window.addEventListener(PACT_CHANGED,load);
        window.addEventListener(BOOK_CHANGED,load);
        window.addEventListener('focus',load);
        return ()=>{seq++;window.removeEventListener(PACT_CHANGED,load);window.removeEventListener(BOOK_CHANGED,load);window.removeEventListener('focus',load);};
    },[ids]);

    const note=notes.find(n=>(!charId||charId===n.charId)&&characters.some(c=>c.id===n.charId));
    const char=characters.find(c=>c.id===note?.charId);
    if(!note||!char)return null;
    const decide=async (accept:boolean)=>{
        if(busy)return;
        setBusy(true);
        try{
            await resolvePactNote(char.id,note.id,accept);
            if(accept&&char.activeMsg2Config?.enabled)markAmsgStateDirty({char,groups,userProfile,realtimeConfig});
        }catch(e){addToast(e instanceof Error?e.message:'小纸条暂时打不开','error');}
        finally{setBusy(false);}
    };
    return <div className={'tp-palette tp-note'+(charId?' tp-in-chat':'')}>
        <button className="tp-note-toggle" aria-expanded={folded!==note.id} onClick={()=>setFolded(folded===note.id?'':note.id)}>
            <NotePencil size={18}/><span className="tp-grow">{char.name} 想帮你记一笔{notes.length>1?' · '+notes.length:''}</span>
            <CaretDown size={15}/>
        </button>
        {folded!==note.id&&<>
            <div className="tp-note-body">{note.date} {note.time}　{note.title}</div>
            <div className="tp-row">
                <small className="tp-grow">只让 TA 记得</small>
                <button className="tp-link" disabled={busy} onClick={()=>decide(false)}>不记了</button>
                <button className="tp-pill" disabled={busy} onClick={()=>decide(true)}>记下来</button>
            </div>
        </>}
    </div>;
}
