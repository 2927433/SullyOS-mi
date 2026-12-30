import type {CharacterProfile, Task} from '../types';
import {DB, openDB, transactionDone} from './db';
import {getDailyScheduleForChar} from './dailySchedule';
import {getLocalDateKey, getLocalDayRange} from './localDate';
import {extractJson} from './safeApi';
import {isScheduleFeatureOn} from './scheduleFeature';
import {resolveScheduleSlots} from './scheduleInjection';
import {getScheduleWallClock} from './scheduleTime';
import {taskVisibleTo} from './sharedTasks';
import type {StudyRequest} from './studyApi';

export type FocusMode = 'quiet' | 'occasional' | 'supervise';
type Availability = 'solo' | 'busy' | 'late' | 'leave' | 'available';
type Line = {role:'user'|'assistant'; text:string};
type Day = {date:string; durationMs:number; togetherMs:number};
type Base = {
    id:string; topic:string; charId?:string; pactId?:string; minutes:number;
    mode:FocusMode; activity:string; startedAt:number;
};

export type FocusSession = Base & {
    opening:string; availability:Availability; arrivesMs:number; leavesMs?:number;
    paused:boolean; resumedAt:number; accruedMs:number; days:Day[]; revision:number;
    cues:(Line & {at:number})[];
};
export type FocusRecord = Base & {
    endedAt:number; durationMs:number; togetherMs:number; days:Day[]; lines:Line[];
};

const minute = 60_000;
const activeKey = 'otter:focus:active';
const historyKey = 'otter:focus:history:';
const modeKey = (id:string) => 'sully:otter:mode:'+id;
const modeNames = {quiet:'安静陪伴',occasional:'偶尔互动',supervise:'监督模式'};
const clean = (value:unknown,max:number) => typeof value==='string' ? value.replace(/\s+/g,' ').trim().slice(0,max) : '';

export function getFocusMode(charId:string):FocusMode {
    try {
        const value = localStorage.getItem(modeKey(charId));
        if (value==='supervise' || value==='occasional') return value;
    } catch {}
    return 'quiet';
}
export function setFocusMode(charId:string,mode:FocusMode) {
    if (charId) localStorage.setItem(modeKey(charId),mode);
}

export async function focusPacts(charId?:string):Promise<Task[]> {
    const today = getLocalDateKey();
    const rank = (t:Task) => t.deadline===today ? 0 : !t.deadline ? 2 : t.deadline>today ? 1 : 3;
    return (await DB.getAllTasks())
        .filter(t=>!t.isCompleted && (charId===undefined || taskVisibleTo(t,charId)))
        .sort((a,b)=>rank(a)-rank(b) || (a.deadline||'').localeCompare(b.deadline||'')
            || (a.plannedTime||'99').localeCompare(b.plannedTime||'99') || b.createdAt-a.createdAt);
}

async function checkPact(id:string|undefined,topic:string,charId?:string,starting=false) {
    if (!id) return;
    const task = (await DB.getAllTasks()).find(t=>t.id===id);
    if (!task || (starting && task.isCompleted) || task.title.trim()!==topic ||
        (charId!==undefined && !taskVisibleTo(task,charId))) {
        throw new Error('这条时光契约已变动或不可见，请重新选择');
    }
}

// ContextBuilder already supplies the character's active plans and schedule.
// Resolve just the invitation window, including a linked plan when applicable.
async function invitationWindow(char:CharacterProfile) {
    if (!isScheduleFeatureOn(char)) return;
    const at = new Date();
    const schedule = await getDailyScheduleForChar(char,at);
    if (!schedule || schedule.charId!==char.id) return;
    const wall = getScheduleWallClock(char,at);
    const {current,next} = resolveScheduleSlots(schedule,wall);
    const plan = current?.planId && await DB.getAgreementById(current.planId,char.id);
    let changeIn:number|undefined;
    if (next && char.timeAwarenessEnabled!==false) {
        const [h,m] = next.startTime.split(':').map(Number);
        changeIn = h*60+m-wall.getHours()*60-wall.getMinutes();
    }
    return {
        当前时段:current ? clean(current.activity,64) : '今天第一项还没开始',
        关联目标:plan && plan.status==='active' && plan.progress<100 ? clean(plan.title,56) : undefined,
        距下一时段分钟:changeIn,
    };
}

type Company = Pick<FocusSession,'availability'|'arrivesMs'|'leavesMs'|'opening'|'activity'|'cues'>;
const invitePrompt = [
    '自习室邀请。你做自己的事，结合此刻日程和个人计划决定是否陪伴。睡觉或忙碌时可以没空、晚到或先走，不预支下一时段，不自动完成计划。',
    '只返回 JSON，availability 取 available（有空）、busy（没空）、late（晚到）或 leave（提前离开）。activity 是你要做的事，opening 是你回应邀请的一两句。',
    'arriveAt 仅晚到、leaveAt 仅提前离开时填正整数，表示第几分钟。lines 为可选互动数组，格式 [{"minute":10,"text":"一句话"}]，按人设安排，不要虚构对方的进展。',
].join('\n');

function parseCompany(raw:string,mode:FocusMode,minutes:number):Company {
    const data = extractJson(raw,{silent:true});
    const state = data?.availability;
    const opening = clean(data?.opening,300);
    const activity = clean(data?.activity,80);
    const limit = minutes || Infinity;
    const within = (n:unknown):n is number =>
        typeof n==='number' && Number.isInteger(n) && n>0 && n<limit && Number.isSafeInteger(n*minute);
    if (!['available','busy','late','leave'].includes(state) || !opening || (!activity && state!=='busy') ||
        (state==='late' && !within(data.arriveAt)) || (state==='leave' && !within(data.leaveAt))) {
        throw new Error('这次没收到完整的陪伴安排，可以先独自计时');
    }
    const begins = state==='late' ? data.arriveAt : 0;
    const ends = state==='leave' ? data.leaveAt : limit;
    const cues:Company['cues'] = [];
    if (mode!=='quiet' && state!=='busy' && Array.isArray(data.lines)) {
        const items = data.lines.slice(0,12).filter((line:any)=>within(line?.minute) && line.minute>=begins && line.minute<ends);
        for (const item of items.sort((a:any,b:any)=>a.minute-b.minute)) {
            const text = clean(item.text,200);
            const at = item.minute*minute;
            if (!text || text===opening || cues.some(c=>c.text===text || at-c.at<3*minute)) continue;
            cues.push({role:'assistant',text,at});
            if (cues.length>=(mode==='supervise'?4:2)) break;
        }
    }
    return {activity,opening,availability:state,arrivesMs:begins*minute,leavesMs:state==='leave'?ends*minute:undefined,cues};
}

const duration = (s:FocusSession,now:number) =>
    Math.min(s.minutes ? s.minutes*minute : Infinity,s.accruedMs+(s.paused ? 0 : Math.max(0,now-s.resumedAt)));
const joint = (s:FocusSession,elapsed:number) =>
    !s.charId || s.availability==='busy' ? 0 : Math.max(0,Math.min(elapsed,s.leavesMs??Infinity)-s.arrivesMs);

export function focusView(s:FocusSession,now=Date.now()) {
    const elapsedMs = duration(s,now);
    const remainingMs = Math.max(0,s.minutes*minute-elapsedMs);
    const done = s.minutes>0 && remainingMs===0;
    const waiting = elapsedMs<s.arrivesMs;
    const left = s.leavesMs!==undefined && elapsedMs>=s.leavesMs;
    const present = !done && !!s.charId && s.availability!=='busy' && !waiting && !left;
    const status = done?'已完成':s.paused?'已暂停':!s.charId?'独自专注':s.availability==='busy'?'TA 暂时没空':
        waiting?'约 '+Math.ceil((s.arrivesMs-elapsedMs)/minute)+' 分钟后来':left?'TA 先离开了':'正在陪你';
    const lines:Line[] = s.opening?[{role:'assistant',text:s.opening}]:[];
    for (const {role,text,at} of s.cues) if (at<=elapsedMs) lines.push({role,text});
    return {elapsedMs,remainingMs,togetherMs:joint(s,elapsedMs),done,present,status,lines};
}

// Persist only on an action. Split each active interval at local midnights, so
// sleep, tab throttling, paused time and DST cannot inflate daily totals.
function closeInterval(s:FocusSession,elapsed:number):Day[] {
    const days = s.days.map(d=>({...d}));
    for (let n=s.accruedMs; n<elapsed;) {
        const time = s.resumedAt+(n-s.accruedMs);
        const date = getLocalDateKey(new Date(time));
        const range = getLocalDayRange(date);
        if (!range || range.end<=time) throw new Error('请检查本机日期');
        const length = Math.min(elapsed-n,range.end-time);
        let day = days.find(d=>d.date===date);
        if (!day) days.push(day={date,durationMs:0,togetherMs:0});
        day.durationMs+=length;
        day.togetherMs+=joint(s,n+length)-joint(s,n);
        n+=length;
    }
    return days;
}

const owner = (id:string) => historyKey+'char:'+encodeURIComponent(id)+':';
const recordKey = (s:FocusSession) => (s.charId ? owner(s.charId) : historyKey+'solo:')+s.startedAt+':'+s.id;
const changed = () => new Error('计时状态已变化，请重新打开自习室');

// Compare the live session and change its state in one IndexedDB transaction.
// A delayed reply cannot restart a stopped timer or overwrite another session.
async function mutate<T>(change:(s:FocusSession|null,store:IDBObjectStore)=>T):Promise<T> {
    const db = await openDB();
    const tx = db.transaction('assets','readwrite');
    const done = transactionDone(tx,'保存自习记录');
    const store = tx.objectStore('assets');
    const read = store.get(activeKey);
    let result:T, failure:unknown;
    read.onsuccess = ()=>{
        try { result=change(read.result?.data??null,store); }
        catch (error) { failure=error; tx.abort(); }
    };
    try { await done; } catch (e) { throw failure || e; }
    return result!;
}

function save(expected:FocusSession|null,next:FocusSession,signal?:AbortSignal) {
    return mutate((active,store)=>{
        if (signal?.aborted) throw new Error('已取消');
        if (active?.id!==expected?.id || active?.revision!==expected?.revision) throw changed();
        store.put({id:activeKey,data:next});
        return next;
    });
}

function archive(live:FocusSession,store:IDBObjectStore,now:number):FocusRecord {
    const {elapsedMs,togetherMs,lines,done} = focusView(live,now);
    const {id,topic,minutes,mode,startedAt,pactId} = live;
    const entry:FocusRecord = {
        id,topic,minutes,mode,startedAt,pactId,durationMs:elapsedMs,togetherMs,
        charId:togetherMs>0?live.charId:undefined,activity:togetherMs>0?live.activity:'',
        lines:togetherMs>0?lines:[],days:closeInterval(live,elapsedMs),
        endedAt:done?live.resumedAt+(elapsedMs-live.accruedMs):now,
    };
    store.put({id:recordKey(live),data:entry});
    store.delete(activeKey);
    return entry;
}

export async function finishFocus(s:FocusSession):Promise<FocusRecord> {
    const record = await mutate((live,store)=>{
        if (live?.id!==s.id) return;
        if (live.revision!==s.revision) throw changed();
        return archive(live,store,Date.now());
    });
    if (record) return record;
    const saved = await DB.getAssetRaw(recordKey(s));
    if (!saved) throw changed();
    return saved;
}

export async function loadFocus():Promise<FocusSession|null> {
    const active:FocusSession|null = await DB.getAssetRaw(activeKey);
    if (!active || !focusView(active).done) return active;
    // Another tab may have paused, finished or replaced the timer since our read.
    return mutate((live,store)=>{
        const now = Date.now();
        if (!live || !focusView(live,now).done) return live;
        archive(live,store,now);
        return null;
    });
}

export async function focusHistory(charId?:string,limit=Infinity):Promise<FocusRecord[]> {
    if (charId==='' || limit<=0) return [];
    // The user may open chat first after a countdown expired in the background.
    await loadFocus();
    const prefix = charId ? owner(charId) : historyKey;
    const db = await openDB();
    const tx = db.transaction(charId ? ['assets','tasks'] : 'assets','readonly');
    const done = transactionDone(tx,'读取自习记录');
    const cursor = tx.objectStore('assets').openCursor(IDBKeyRange.bound(prefix,prefix+'\uffff'),'prev');
    const list:FocusRecord[] = [];
    cursor.onsuccess = ()=>{
        const row = cursor.result;
        if (!row) return;
        const entry:FocusRecord = row.value.data;
        if (charId && (entry.charId!==charId || !entry.togetherMs)) return row.continue();
        if (charId && entry.pactId) {
            // Recheck current permissions only for linked items. Never scan all
            // of the user's private tasks to retrieve the last couple of sessions.
            const read = tx.objectStore('tasks').get(entry.pactId);
            read.onsuccess = ()=>{
                const task:Task|undefined = read.result;
                if (task && taskVisibleTo(task,charId) && task.title.trim()===entry.topic) list.push(entry);
                if (list.length<limit) row.continue();
            };
            return;
        }
        list.push(entry);
        if (!charId || list.length<limit) row.continue();
    };
    await done;
    return list.sort((a,b)=>b.startedAt-a.startedAt).slice(0,limit);
}

const pending = new Set<string>();
async function exclusive<T>(key:string,work:()=>Promise<T>):Promise<T> {
    const busy = ()=>new Error('上一条邀请或消息还在路上');
    if (pending.has(key)) throw busy();
    pending.add(key);
    try {
        if (typeof navigator!=='undefined' && navigator.locks) {
            return await navigator.locks.request(key,{ifAvailable:true},lock=>{
                if (!lock) throw busy();
                return work();
            });
        }
        return await work();
    } finally { pending.delete(key); }
}

export function startFocus(input:{
    topic:string; minutes:number; char?:CharacterProfile; request?:StudyRequest;
    mode?:FocusMode; pactId?:string; signal?:AbortSignal;
}):Promise<FocusSession> {
    return exclusive(activeKey,async()=>{
        const {minutes,char,request,pactId,signal} = input;
        const topic = input.topic.trim();
        if (!topic || topic.length>500) throw new Error('请写下这次要做的事，最多 500 字');
        if (!Number.isInteger(minutes) || minutes<0 || minutes>1440) throw new Error('请选正计时或输入 1～1440 分钟');
        if (await loadFocus()) throw new Error('已经有一场自习在进行');
        const mode = char ? (input.mode ?? getFocusMode(char.id)) : 'quiet';
        let company:Company = {availability:'solo',arrivesMs:0,activity:'',opening:'',cues:[]};
        if (char) {
            if (!char.id || !request) throw new Error('请选择陪伴角色和自习室专用方案');
            const window = await invitationWindow(char);
            await checkPact(pactId,topic,char.id,true);
            if (signal?.aborted) throw new Error('已取消');
            const style = mode==='quiet' ? '不主动打扰，lines 留空' : mode==='occasional' ? '至多两句，也可以不说' : '在适当时轻声提醒，至多四句';
            const raw = await request({
                kind:'focus',char,prompt:invitePrompt,signal,
                data:JSON.stringify({对方想做:topic,自习时长:minutes?minutes+' 分钟':'正计时',陪伴:modeNames[mode],互动:style,你的日程:window}),
            });
            company=parseCompany(raw,mode,minutes);
        } else {
            await checkPact(pactId,topic,undefined,true);
        }
        const now = Date.now();
        return save(null,{...company,id:crypto.randomUUID(),startedAt:now,resumedAt:now,topic,minutes,mode,
            charId:char?.id,pactId,paused:false,accruedMs:0,days:[],revision:0},signal);
    });
}

export async function pauseFocus(s:FocusSession):Promise<FocusSession> {
    const {elapsedMs,done} = focusView(s);
    if (s.paused || done) return s;
    return save(s,{...s,paused:true,days:closeInterval(s,elapsedMs),accruedMs:elapsedMs,revision:s.revision+1});
}
export async function resumeFocus(s:FocusSession):Promise<FocusSession> {
    if (!s.paused) return s;
    return save(s,{...s,paused:false,resumedAt:Date.now(),revision:s.revision+1});
}

export function askFocus(
    s:FocusSession,char:CharacterProfile,request:StudyRequest,question:string,signal?:AbortSignal,
):Promise<FocusSession> {
    return exclusive(activeKey+':ask:'+s.id,async()=>{
        const active = await loadFocus();
        if (active?.id!==s.id || active.revision!==s.revision || char.id!==active.charId) throw changed();
        if (!question.trim() || question.trim().length>1000) throw new Error('请写 1～1000 字');
        await checkPact(active.pactId,active.topic,active.charId);
        const view = focusView(active);
        if (active.paused || !view.present || signal?.aborted) throw new Error('现在不方便说话');
        const raw = await request({
            char,kind:'focus',signal,maxTokens:700,
            prompt:'自习室对话。陪伴期间对方主动来聊天，以平时的口吻简短回应，只发正文。不要虚构两人的进度。',
            data:JSON.stringify({对方说:question.trim(),对方在做:active.topic,你在做:active.activity,
                已专注分钟:Math.floor(view.elapsedMs/minute),最近对话:view.lines.slice(-6)}),
        });
        const answer = clean(raw,1200);
        if (!answer) throw new Error('没有收到回复');
        const {elapsedMs:at,present} = focusView(active);
        if (!present) throw new Error('这次陪伴已经结束了');
        const cues = active.cues.filter(c=>c.at<=at || c.at>=at+2*minute);
        cues.push({role:'user',text:question.trim(),at},{role:'assistant',text:answer,at});
        cues.sort((a,b)=>a.at-b.at);
        return save(active,{...active,cues,revision:active.revision+1},signal);
    });
}
