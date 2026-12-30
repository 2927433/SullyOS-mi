import type {StudyCourse,StudyChapter} from '../types';
import {DB} from './db';
import {getLocalDateKey} from './localDate';
import {readPlanLifeSettings} from './planLife';
import {hasRelatedPlan} from './planLifePrompt';
import {focusHistory,type FocusRecord} from './studyFocus';

export type StudyStamp={courseId:string;chapterId:string;at:number;course:string;chapter:string;together:boolean;note?:string};
const key=(id:string)=>'otter:lessons:'+id;
function parse(text:string|null):StudyStamp[]{
    const rows=JSON.parse(text||'[]');
    if(!Array.isArray(rows))throw new Error('学习记录无法读取');
    return rows;
}
export async function studyStamps(id:string,courses:StudyCourse[]){
    const valid=new Set(courses.filter(c=>c.charId===id).map(c=>c.id));
    return parse(await DB.getAsset(key(id))).filter(s=>valid.has(s.courseId));
}
export async function rememberLesson(course:StudyCourse,chapter:StudyChapter,plan?:StudyChapter['plan']){
    const charId=course.charId;
    if(!charId||!chapter.isCompleted||!course.chapters.some(c=>c.id===chapter.id&&c.isCompleted))return;
    const at=Date.now();
    const event:StudyStamp={courseId:course.id,chapterId:chapter.id,at,course:course.title.slice(0,90),
        chapter:chapter.title.slice(0,90),together:!!course.together,note:course.together?chapter.partnerNote?.slice(0,160):undefined};
    await DB.mutateAsset(key(charId),old=>{
        const rows=parse(old);
        return JSON.stringify(rows.some(s=>s.courseId===course.id&&s.chapterId===chapter.id)?rows:[event,...rows]);
    });
    const title=plan?.title.trim().slice(0,64),reason=plan?.reason.trim().slice(0,180);
    if(!course.together||!event.note||!title||!reason||!readPlanLifeSettings(charId).allowCreate)return;
    const count=await DB.updateCharacterPlans(charId,[],()=>undefined,(_,titles)=>{
        if(!readPlanLifeSettings(charId).allowCreate||hasRelatedPlan(title,titles))return;
        return {id:'agreement-'+crypto.randomUUID(),charId,title,description:reason,kind:'plan',status:'active',
            progress:0,checkins:[],createdAt:at,updatedAt:at};
    });
    if(count)window.dispatchEvent(new CustomEvent('sully:agreements-changed',{detail:{charId}}));
}

export function studyTime(ms:number){
    const minutes=Math.floor(ms/60000);
    return minutes<1?(ms>0?'不足 1 分钟':'0 分钟'):minutes<60?minutes+' 分钟':
        Math.floor(minutes/60)+' 小时'+(minutes%60?' '+minutes%60+' 分钟':'');
}
export function studyMonth(rows:FocusRecord[],month:string){
    let total=0;
    const partners=new Map<string,number>(), hours=new Map<number,number>(),days=new Set<string>();
    for(const r of rows){
        for(const d of r.days){
            if(!d.date.startsWith(month+'-')||d.durationMs<=0)continue;
            total+=d.durationMs;
            days.add(d.date);
            if(r.charId&&d.togetherMs>0)partners.set(r.charId,(partners.get(r.charId)||0)+d.togetherMs);
        }
        const t=new Date(r.startedAt);
        if(r.durationMs>0&&getLocalDateKey(t).startsWith(month+'-'))hours.set(t.getHours(),(hours.get(t.getHours())||0)+1);
    }
    const first=<T>(map:Map<T,number>)=>[...map].sort((a,b)=>b[1]-a[1])[0]?.[0];
    return {total,days:days.size,buddy:first(partners),hour:first(hours)};
}

// Private-chat recall is scoped to the current partner. Never include solo timers or whole lessons.
export async function studyChatHint(id:string){
    const [sessions,stamps]=await Promise.all([focusHistory(id,1),DB.getAllCourses().then(c=>studyStamps(id,c))]);
    const f=sessions[0],s=stamps[0];
    const bits=[];
    if(f&&f.charId===id&&f.togetherMs>0)bits.push(getLocalDateKey(new Date(f.startedAt))+' 陪对方做「'+f.topic.slice(0,40)+'」'+studyTime(f.togetherMs));
    if(s)bits.push(getLocalDateKey(new Date(s.at))+(s.together?' 一起学了':' 陪对方学了')+s.course.slice(0,30)+' · '+s.chapter.slice(0,24)+(s.note?'。你的随记「'+s.note.slice(0,48)+'」':''));
    return bits.length?'\n自习室回忆（相关时才提） '+bits.join('。')+'\n':'';
}
