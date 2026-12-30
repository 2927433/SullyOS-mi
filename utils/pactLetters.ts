import type {ApiPreset, Anniversary, CharacterProfile, Task, UserProfile} from '../types';
import {ContextBuilder} from './context';
import {buildEnabledPresetBlock} from './promptPresetBridge';
import {normalizeApiConfig} from './apiConfigNormalize';
import {getLocalDateKey} from './localDate';
import {anniversaryOccurrence} from './sharedAnniversaries';
import {taskVisibleTo} from './sharedTasks';
import {extractContent, safeResponseJson} from './safeApi';

const KEY = 'sully:time-pact:api';
export function pactPresetId() {
    try { return localStorage.getItem(KEY) || ''; } catch { return ''; }
}
export function savePactPreset(id:string) {
    if(id)localStorage.setItem(KEY,id);else localStorage.removeItem(KEY);
}

export function pactApi(presets:ApiPreset[], id=pactPresetId()) {
    const preset=presets.find(p=>id && p.id===id);
    if(!preset?.config)throw new Error('请先为时光契约选择独立 API 方案');
    const {baseUrl,apiKey,model}=normalizeApiConfig(preset.config);
    const key=apiKey.replace(/^Bearer(?:\s+|$)/i,'');
    if(!key||!model||!baseUrl)throw new Error('所选方案需要地址、Key 和模型');
    let url:URL;
    try {url=new URL(baseUrl);} catch {throw new Error('请检查方案的 API 地址');}
    if (!/^https?:$/.test(url.protocol)||url.username||url.password||url.search||url.hash)throw new Error('请检查方案的 API 地址');
    return {key,model,url:baseUrl.replace(/\/chat\/completions$/i,'')+'/chat/completions'};
}

// Only called from a deliberate tap, once per named recipient. No transcript,
// picture, supervisor list, previous letters, tools, second pass or automatic retry.
export async function writePactLetter(presets:ApiPreset[], char:CharacterProfile, user:UserProfile, entry:Task|Anniversary, signal:AbortSignal) {
    const api=pactApi(presets);
    const anniversary='charId' in entry;
    if(anniversary?entry.charId!==char.id:(!taskVisibleTo(entry,char.id)||!entry.isCompleted||entry.kind==='personal'))
        throw new Error('这条记录没有分享给 TA');
    const date=getLocalDateKey();
    const facts=anniversary?
        {纪念日:entry.title,原日期:entry.date,本次:anniversaryOccurrence(entry,date),故事:entry.note?.slice(0,1200)} :
        {已实现的心愿:entry.title,完成于:entry.completedAt?getLocalDateKey(new Date(entry.completedAt)):undefined};
    const extra=await buildEnabledPresetBlock('schedule',char.id,'用户预设·日程');
    const messages=await ContextBuilder.buildCharacterRequest({char,user},[
        {role:'system',content:'以自己的口吻给对方写一张简短的'+(anniversary?'纪念日寄语，注意日期，未发生的事用期待的语气':'心愿回笺，回应对方已经做成的事')+'。用一两句日常的话，贴合相处方式，不编造共同经历，不解释规则。只写正文。'+extra},
        {role:'user',content:'今天 '+date+'。以下是手帐资料：'+JSON.stringify(facts)}
    ]);
    if(signal.aborted)throw new DOMException('已取消','AbortError');
    const controller=new AbortController();
    const cancel=()=>controller.abort();
    signal.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(cancel,90000);
    try{
        const response=await fetch(api.url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+api.key},
            body:JSON.stringify({model:api.model,messages,temperature:0.8,max_tokens:1200,stream:false}),
            signal:controller.signal});
        if(!response.ok)throw new Error('寄语请求失败（HTTP '+response.status+'），原来的内容已保留');
        const result=await safeResponseJson(response);
        const content=extractContent({choices:[{message:{content:result?.choices?.[0]?.message?.content}}]})
            .replace(/^[“"]|[”"]$/g,'').trim();
        if(!content)throw new Error('这次没有收到正文，原来的内容已保留');
        return content.slice(0,700);
    }finally{
        clearTimeout(timer);
        signal.removeEventListener('abort',cancel);
    }
}
