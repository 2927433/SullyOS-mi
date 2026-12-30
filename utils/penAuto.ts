import type {ApiPreset,CharacterProfile,UserProfile} from '../types';
import {DB} from './db';
import {getLocalDateKey} from './localDate';
import {getScheduleWallClock} from './scheduleTime';
import {resolveCharTimeZone} from './timezone';

export type PenAutoPreferences={enabled:boolean;anonymous:boolean;hour:number};
type PenRule=PenAutoPreferences & {revision:string};
export const PEN_AUTO_CHANGE='sully:novel:auto';
export const PEN_AUTO_STATUS='sully:novel:status';
export const penLedger=(id:string)=>'pen:auto:charged:'+id;
const ruleKey=(id:string)=>'sully:novel:auto:'+id;
const statusKey=(id:string)=>'sully:novel:status:'+id;
const hourValid=(hour:number)=>Number.isInteger(hour)&&hour>=0&&hour<=23;

export function readPenAuto(id:string):PenRule{
    const disabled={enabled:false,anonymous:false,hour:19,revision:''};
    if(!id)return disabled;
    try{
        const r=JSON.parse(localStorage.getItem(ruleKey(id))||'null');
        if(hourValid(r?.hour)&&typeof r?.revision==='string'&&r.revision&&typeof r.anonymous==='boolean')
            return {enabled:r.enabled===true,anonymous:r.anonymous,hour:r.hour,revision:r.revision};
    }catch{}
    return disabled;
}

export function savePenAuto(id:string,settings:PenAutoPreferences){
    if(!id)throw new Error('请选择一位作者');
    if(!hourValid(settings.hour))throw new Error('请选择 0 到 23 点间的写作时段');
    const {enabled,anonymous,hour}=settings;
    const prior=readPenAuto(id);
    if(enabled===prior.enabled&&anonymous===prior.anonymous&&hour===prior.hour)return;
    localStorage.setItem(ruleKey(id),JSON.stringify({enabled:enabled===true,anonymous:anonymous===true,hour,revision:crypto.randomUUID()}));
    window.dispatchEvent(new CustomEvent(PEN_AUTO_CHANGE,{detail:{charId:id}}));
}

// Status is for display only. It never contains the story, the author's name or credentials.
export function readPenAutoStatus(id:string):string{
    try{return localStorage.getItem(statusKey(id))||'';}catch{return '';}
}
function status(id:string,date:string,text:string){
    const next=date+' · '+text;
    try{
        if(readPenAutoStatus(id)===next)return;
        localStorage.setItem(statusKey(id),next);
        window.dispatchEvent(new CustomEvent(PEN_AUTO_STATUS,{detail:{charId:id}}));
    }catch{}
}

type PenState={characters:CharacterProfile[];userProfile:UserProfile;apiPresets:ApiPreset[]};
function sameWriter(a:CharacterProfile,b?:CharacterProfile){
    return b?.id===a.id&&a.name===b.name&&a.systemPrompt===b.systemPrompt&&a.description===b.description
        &&a.writerPersona===b.writerPersona&&resolveCharTimeZone(a)===resolveCharTimeZone(b);
}

// Return the charged date to the runtime so routine foreground checks stay local and cheap.
// The atomic IndexedDB claim survives page restarts, off/on, deletion of a work and other tabs.
export async function tryPenAuto(id:string,state:()=>PenState,signal:AbortSignal):Promise<string|undefined>{
    const rule=readPenAuto(id);
    const original=state().characters.find(c=>c.id===id);
    if(!rule.enabled||!original||signal.aborted||navigator.onLine===false)return;
    const wall=getScheduleWallClock(original);
    if(wall.getHours()!==rule.hour)return;
    const date=getLocalDateKey(wall);
    const {getPenApiId,resolvePenApi,penGenerate}=await import('./penApi');
    const presetId=getPenApiId();
    const presets=state().apiPresets;
    const user=state().userProfile;
    let source:string;
    const current=()=>{
        if(signal.aborted||readPenAuto(id).revision!==rule.revision||getPenApiId()!==presetId)return false;
        const live=state();
        if(!sameWriter(original,live.characters.find(c=>c.id===id))
            ||user.name!==live.userProfile.name||user.bio!==live.userProfile.bio)return false;
        try{
            // Check both React's current selection and the shared preset store in case another tab changed it.
            const saved=JSON.parse(localStorage.getItem('os_api_presets')||'[]') as ApiPreset[];
            return JSON.stringify(resolvePenApi(live.apiPresets))===source&&JSON.stringify(resolvePenApi(saved))===source;
        }catch{return false;}
    };
    const stillDue=()=>{
        const now=getScheduleWallClock(original);
        return !document.hidden&&navigator.onLine!==false&&now.getHours()===rule.hour&&getLocalDateKey(now)===date&&current();
    };
    try{source=JSON.stringify(resolvePenApi(presets));}
    catch{status(id,date,'请为笔友会选择可用的独立 API 方案');return;}
    if(!stillDue())return;
    const key=penLedger(id);
    const last=await DB.getAsset(key);
    if(last&&last>=date)return date;
    const char=await DB.getCharacter(id);
    if(!char||!sameWriter(original,char)||!stillDue())return;
    const {createPenWork}=await import('./penShelf');
    if(!stillDue())return;
    let claimed=false;
    await DB.mutateAsset(key,previous=>{
        if(previous&&previous>=date)return previous;
        claimed=true;
        return date;
    });
    if(!claimed)return date;
    try{
        if(!stillDue())return date;
        status(id,date,'正在构思');
        const story=await penGenerate({
            mode:'auto',char,user,presets,signal,anonymous:rule.anonymous,instruction:'',
        });
        if(!current())return date;
        if(story){
            if(!sameWriter(char,await DB.getCharacter(id))||!current()){
                status(id,date,'作者资料已变更，未收稿');
                return date;
            }
            await createPenWork({mode:'auto',authorId:id,anonymous:rule.anonymous,
                title:story.title,body:story.body,truncated:story.truncated},current);
        }
        status(id,date,rule.anonymous?'今日已收笔':story?'来稿已收进书架':'今天没有灵感，留白一日');
    }catch{
        if(current())status(id,date,'未能收稿，今日不再自动尝试');
    }finally{
        if(!current())status(id,date,'本次已取消，今日不再自动尝试');
    }
    return date;
}
