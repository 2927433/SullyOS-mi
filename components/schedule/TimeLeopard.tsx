import React, {useEffect, useRef, useState} from 'react';
import {ImageSquare} from '@phosphor-icons/react';
import bundledArt from './pocket-watch.png';
import {photoFile} from '../../utils/pactPicture';

export function useLocalPicture(){
    const [picture,setPicture]=useState('');
    const generation=useRef(0);
    const load=async(file?:File|null)=>{
        const current=++generation.current;
        if(file){
            if(!/^image\/(png|jpeg|webp|gif|avif)$/i.test(file.type))throw new Error('请选择 PNG、JPG、WebP、GIF 或 AVIF 图片');
            const url=URL.createObjectURL(file);
            try{
                const image=new Image();
                image.src=url;
                await image.decode();
            }catch{throw new Error('这张图片打不开，请换一张试试');}
            finally{URL.revokeObjectURL(url);}
        }
        if(generation.current!==current)return;
        const saved=await photoFile(file?file.slice(0,file.size,file.type):file);
        if(generation.current===current)setPicture(saved?URL.createObjectURL(saved):'');
    };
    useEffect(()=>{void load().catch(()=>{});return ()=>{generation.current++;};},[]);
    useEffect(()=>()=>{if(picture)URL.revokeObjectURL(picture);},[picture]);
    return {picture,load};
}

export function PictureChoice({picture,load}:ReturnType<typeof useLocalPicture>){
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');
    const file=useRef<HTMLInputElement>(null);
    async function set(file:File|null){
        setBusy(true);setError('');
        try{await load(file);}
        catch(e){setError(e instanceof Error?e.message:'本机暂时无法保存插画');}
        finally{setBusy(false);}
    }
    return <div className="tp-choice">
        <img src={picture||bundledArt} alt="当前台历插画"/>
        <div className="tp-grow"><h3>台历插画</h3>
            <small>换图后立即生效，只保存在本机。</small>
            <input type="file" hidden aria-label="选择本地插画" ref={file} accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                onChange={e=>{const next=e.target.files?.[0];e.target.value='';if(next)void set(next);}}/>
            <div className="tp-row">
                <button className="tp-link" disabled={busy} onClick={()=>file.current?.click()}>{busy?'保存中…':'本地换图'}</button>
                {picture&&<button className="tp-link" disabled={busy} onClick={()=>set(null)}>恢复默认</button>}
            </div>
            {error&&<p className="tp-error" role="alert">{error}</p>}
        </div>
    </div>;
}

export default function TimeLeopard({picture,change}:{picture:string;change:()=>void}){
    return <button className="tp-mascot" aria-label="更换台历插画" onClick={change}>
        <img src={picture||bundledArt} alt={picture?'我的台历插画':'小雪豹抱着金色怀表'} className={picture?'tp-local':''}/>
        <span><ImageSquare size={15}/></span>
    </button>;
}
