import type {Anniversary, CharacterProfile, Message, Task} from '../types';
import {openDB, transactionDone} from './db';
import {addLocalDays, getLocalDateKey, parseLocalDateKey} from './localDate';
import {anniversaryIdentity, anniversaryOccurrence} from './sharedAnniversaries';
import {taskAudience, taskSupervisorIds} from './sharedTasks';
import {parsePactDate} from './pactDate';
import {isChatPreviewMessage} from './chatMessageVisibility';

export const BOOK_CHANGED = 'time-pact-book-changed';
export const notifyPactBook = () => window.dispatchEvent(new Event(BOOK_CHANGED));
export const validTime = (value:string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function blankTask(day:string, wish=false): Task {
    return {id:'task-'+crypto.randomUUID(),title:'',kind:wish?'wish':'personal',tone:'gentle',deadline:wish?undefined:day,
        supervisorId:'',supervisorIds:[],audience:'private',support:'company',isCompleted:false,createdAt:Date.now()};
}
export function canKeepPact(message:Message | null, charId:string): message is Message {
    return !!message && !!charId && message.charId===charId && message.type==='text' && message.role==='user'
        && !message.metadata?.hidden && !message.metadata?.shijiOrder && !message.metadata?.agreement
        && isChatPreviewMessage(message) && !!message.content.trim();
}
export function taskFromChat(message:Message):Task {
    const {date,time}=parsePactDate(message.content, new Date(message.timestamp));
    return {...blankTask(date || ''),title:message.content.trim().slice(0,500),plannedTime:time,
        audience:'selected',supervisorId:message.charId,supervisorIds:[message.charId],originMessageId:message.id};
}

export function audienceLabel(task:Task, people:CharacterProfile[]) {
    const scope=taskAudience(task);
    if(scope==='private')return '仅自己可见';
    if(scope==='all')return '所有角色各自记得';
    const ids=taskSupervisorIds(task);
    const names=people.filter(c=>ids.includes(c.id)).map(c=>c.name);
    if(!names.length)return '原角色已移除';
    return names.slice(0,2).join('、')+(names.length>2?' 等 '+names.length+' 人':'')+(names.length===1?' 记得':' 各自记得');
}

export function prepareTask(t:Task,people:CharacterProfile[],now=Date.now()):Task {
    const title=t.title.trim();
    if(!title || title.length>500)throw new Error('请写下 1～500 个字');
    if ((t.kind==='personal'||t.deadline||t.plannedTime) && !parseLocalDateKey(t.deadline||'')) throw new Error('请选好日期');
    if (t.plannedTime&&!validTime(t.plannedTime))throw new Error('请检查时间');
    const scope=taskAudience(t);
    const ids=scope==='selected'?taskSupervisorIds(t).filter(id=>people.some(c=>c.id===id)):[];
    if(scope==='selected'&&!ids.length)throw new Error('请选择角色，或改成仅自己可见');
    return {...t,title,deadline:t.deadline||undefined,plannedTime:t.plannedTime||undefined,updatedAt:now,
        audience:scope, supervisorId:ids[0]||'',supervisorIds:ids};
}

export function eventsOn(day:string, entries:Anniversary[]) {
    return entries.filter(a=>a.date===day || (a.repeatYearly && anniversaryOccurrence(a,day)===day));
}
export function monthGrid(day:string) {
    const first=day.slice(0,7)+'-01';
    const firstDate=parseLocalDateKey(first)!;
    const offset=(firstDate.getDay()+6)%7;
    const last=new Date(firstDate.getFullYear(),firstDate.getMonth()+1,0).getDate();
    return Array.from({length:Math.ceil((offset+last)/7)*7},(_,index)=>
        index<offset||index>=last+offset?'':addLocalDays(first,index-offset));
}
export function changeMonth(day:string,amount:number) {
    const date=parseLocalDateKey(day)!;
    date.setMonth(date.getMonth()+amount,1);
    return getLocalDateKey(date);
}

export function onDay(tasks:Task[],day:string) {
    return tasks.filter(t=>(t.deadline || (t.isCompleted && t.completedAt ? getLocalDateKey(new Date(t.completedAt)) : ''))===day)
        .sort((a,b)=>(a.plannedTime||'99').localeCompare(b.plannedTime||'99')||b.createdAt-a.createdAt);
}

// Compare and write under one transaction. A late evaluation cannot undo an edit,
// recreate a deleted wish, or replace a proposal saved in the middle of a chat.
export async function writePact(before:Task | null, next:Task | null) {
    const db=await openDB();
    const tx=db.transaction('tasks','readwrite'), store=tx.objectStore('tasks');
    const done=transactionDone(tx,'时光契约');
    let failure='';
    const request=store.getAll();
    request.onsuccess=()=>{
        const tasks:Task[]=request.result;
        const previous=tasks.find(t=>t.id===(before||next)?.id);
        if(JSON.stringify(previous||null)!==JSON.stringify(before)){
            failure='这条记录刚刚有变动，请重新打开再试';return;
        }
        if (!next) { if(before)store.delete(before.id);return; }
        if(!before && tasks.some(t=>
            (next.originMessageId!=null && next.originMessageId===t.originMessageId) ||
            (next.kind==='personal' && t.kind==='personal' && t.deadline===next.deadline && t.plannedTime===next.plannedTime
                && anniversaryIdentity(t.title)===anniversaryIdentity(next.title)))) {
            failure='日历里已经有这条安排了';return;
        }
        store.put(next);
    };
    await done;
    if(failure)throw new Error(failure);
    notifyPactBook();
}
