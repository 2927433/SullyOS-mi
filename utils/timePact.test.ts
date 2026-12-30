import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {CharacterProfile, Message, Task, UserProfile} from '../types';
import {DB} from './db';
import {ContextBuilder} from './context';
import {ChatPrompts} from './chatPrompts';
import {addLocalDays, getLocalDateKey} from './localDate';
import {applyPactAction, buildPactPrompt, getPactMode, getPactNotes, resolvePactNote, setPactMode} from './timePact';
import {renderSharedAgenda} from './sharedAgenda';
import {renderSupervisedTasks, taskAudience, taskVisibleTo} from './sharedTasks';
import {renderAnniversaryContext} from './sharedAnniversaries';

const alice = {id:'pact-a', name:'云', systemPrompt:'角色私聊', scheduleFeatureEnabled:false} as CharacterProfile;
const bob = {id:'pact-b', name:'雨'} as CharacterProfile;
const a=alice.id, b=bob.id, user={name:'我'} as UserProfile;
const when = new Date(2026,11,31,23,35).getTime();
const tomorrow='2027-01-01';
const message=(patch: Partial<Message>={}): Message => ({
    id:999, role:'user', charId:a, type:'text', content:'明天下午三点我要去面试，好紧张', timestamp:when, ...patch,
});
async function say(content?:string, charId=a) {
    const {id:_, ...draft}=message({charId,...(content ? {content} : {})});
    const id=await DB.saveMessage(draft);
    return {...draft,id} as Message;
}
const action={title:'面试',date:tomorrow,time:'15:00'};
const event: Task = {id:'ev', title:'私人事项', kind:'personal', deadline:tomorrow,
    supervisorId:a,supervisorIds:[a],tone:'gentle',isCompleted:false,createdAt:when};
const now=new Date(when);

beforeEach(async()=>{
    localStorage.clear();
    for(const char of [alice,bob]){
        await DB.saveCharacter(char);
        await DB.deleteAsset('time-pact:inbox:'+char.id);
    }
    for(const task of await DB.getAllTasks()) await DB.deleteTask(task.id);
});
afterEach(()=>{vi.restoreAllMocks();});

describe('时光契约代记',()=>{
    it('模式独立，默认不注入；启用后仅含日期的明确私聊才追加提示，跨年取用户当地日期',()=>{
        expect(getPactMode(a)).toBe('off');
        expect(buildPactPrompt(a,message())).toBe('');
        setPactMode(a,'ask');
        expect(getPactMode(b)).toBe('off');
        expect(buildPactPrompt(a,message())).toContain('"date":"2027-01-01","time":"15:00"');
        for(const patch of [{charId:b},{groupId:'g'},{role:'assistant' as const},{type:'meal_card' as const},
            {metadata:{hidden:true}},{metadata:{shijiOrder:{}}},{metadata:{agreement:{}}},{metadata:{source:'date'}},
            {content:'大概想去面试'},{content:'如果明天去面试就好了'},{content:'我昨天去面试了'},
            {content:'明天的面试取消了'},{content:'可能明天要去面试'},{content:'明天面试后天去花店'},
            {content:'你明天去面试吗？'},{content:'她明天去面试'},{content:'我今天面试已经结束了'},
            {content:'明天下午三点面试，五点去花店'},{content:'今天下午三点我有面试'}]){
            expect(buildPactPrompt(a,message(patch))).toBe('');
        }
    });
    it('自动只入用户自己的个人安排，绑定原角色和本轮，并发重放不多写一次，不请求 API 或复制消息',async()=>{
        const spy=vi.spyOn(globalThis,'fetch');
        const m=await say();
        setPactMode(a,'auto');
        const n=(await DB.getMessagesByCharId(a)).length;
        const results=await Promise.all([applyPactAction(a,m,action),applyPactAction(a,m,action)]);
        expect(results.filter(Boolean)).toEqual(['saved']);
        const tasks=await DB.getAllTasks();
        expect(tasks).toHaveLength(1);
        expect(tasks[0]).toMatchObject({audience:'selected',supervisorIds:[a],originMessageId:m.id,kind:'personal',
            isCompleted:false,deadline:tomorrow,plannedTime:'15:00'});
        expect(renderSharedAgenda(tasks,now,a)).toContain('面试');
        expect(renderSharedAgenda(tasks,now,b)).toBe('');
        expect(await getPactNotes(a)).toEqual([]);
        expect(await DB.getMessagesByCharId(a)).toHaveLength(n);
        expect(await DB.getAgreementsByCharId(a)).toEqual([]);
        expect(spy).not.toHaveBeenCalled();
    });
    it('待确认不进任务或角色背景；别人无法接受，点两次也只进一次',async()=>{
        setPactMode(a,'ask');
        const m=await say();
        expect(await applyPactAction(a,m,action)).toBe('pending');
        expect(await applyPactAction(a,m,action)).toBeNull();
        expect(await getPactNotes(b)).toEqual([]);
        const [note]=await getPactNotes(a);
        expect(note).toMatchObject({...action,charId:a});
        await resolvePactNote(b,note.id,true);
        expect(await DB.getAllTasks()).toEqual([]);
        expect(await ContextBuilder.buildCoreContext(alice,user)).not.toContain('面试');
        await Promise.all([resolvePactNote(a,note.id,true),resolvePactNote(a,note.id,true)]);
        expect(await DB.getAllTasks()).toHaveLength(1);
        expect(await getPactNotes(a)).toEqual([]);
    });
    it('拒绝后重试、重新提及不反复发同一张纸条，不妨碍另一位角色',async()=>{
        setPactMode(a,'ask');setPactMode(b,'ask');
        const m=await say();
        await applyPactAction(a,m,action);
        const [note]=await getPactNotes(a);
        await resolvePactNote(a,note.id,false);
        expect(await applyPactAction(a,await say(),action)).toBeNull();
        expect(await applyPactAction(a,await say(),{...action,title:'去面试'})).toBeNull();
        expect(await getPactNotes(a)).toEqual([]);
        expect(await applyPactAction(b,await say(undefined,b),action)).toBe('pending');
    });
    it('拒收非原话和错误时间、关闭、撤回、编辑、取消或其他人的消息',async()=>{
        const m=await say();
        expect(await applyPactAction(a,m,action)).toBeNull();
        setPactMode(a,'auto');setPactMode(b,'auto');
        for(const patch of [{title:'银行取款'},{title:'明天下午三点我要去取款'},{time:'22:00'},{date:'2026-12-31'},{title:''}]){
            expect(await applyPactAction(a,m,{...action,...patch})).toBeNull();
        }
        expect(await applyPactAction(b,{...m,charId:b},action)).toBeNull();
        const controller=new AbortController();
        controller.abort();
        expect(await applyPactAction(a,m,action,controller.signal)).toBeNull();
        await DB.updateMessage(m.id,'明天不用面试了');
        expect(await applyPactAction(a,m,action)).toBeNull();
        const other=await say();
        await DB.deleteMessages([other.id]);
        expect(await applyPactAction(a,other,action)).toBeNull();
        expect(await DB.getAllTasks()).toEqual([]);
    });
    it('已有同日事项或已完成时不重建、不改变可见人，也不把代记变成打勾',async()=>{
        setPactMode(a,'auto');
        const old={...event,title:'下午去面试',audience:'private' as const,isCompleted:true};
        await DB.saveTask(old);
        expect(await applyPactAction(a,await say(),action)).toBeNull();
        expect(await DB.getAllTasks()).toEqual([old]);
    });
    it('确认之前已手动保存同一条消息，以手动为准',async()=>{
        setPactMode(a,'ask');
        const m=await say();
        await applyPactAction(a,m,action);
        const [note]=await getPactNotes(a);
        await DB.saveTask({...event,originMessageId:m.id});
        await resolvePactNote(a,note.id,true);
        expect(await DB.getAllTasks()).toHaveLength(1);
        expect(await getPactNotes(a)).toEqual([]);
    });
});

describe('时光契约私聊边界与轻量上下文',()=>{
    it('旧日程默认全员，旧心愿按原监督人；空名单、仅自己和不同人互相隔离',()=>{
        expect(taskAudience(event)).toBe('all');
        expect(taskVisibleTo({...event,kind:'wish'},b)).toBe(false);
        expect(taskVisibleTo({...event,kind:'wish',audience:'all'},b)).toBe(true);
        expect(taskVisibleTo({...event,audience:'selected',supervisorIds:[]},a)).toBe(false);
        expect(taskVisibleTo({...event,audience:'private'},a)).toBe(false);
        const changed={...event,audience:'selected' as const,supervisorIds:[a,b],feedback:{[b]:'不许串台'}};
        expect(renderSharedAgenda([changed],now)).toBe('');
        expect(renderSharedAgenda([changed],now,a)).not.toMatch(/pact-b|不许串台/);
        expect(renderSupervisedTasks([{...changed,kind:'wish',support:'encourage'}],b)).toContain('鼓励');
    });
    it('按当前话题、临近和最近变动择少量事实，无关的过去日程不反复进入提示',()=>{
        const entries=Array.from({length:40},(_,i)=>({...event,title:'事项'+i,deadline:'2022-04-05',createdAt:1}));
        entries.push({...entries[0],title:'资格考试'});
        const opts={topic:'资格考试那天发生什么了？',relevantOnly:true};
        expect(renderSharedAgenda(entries,now,a,{relevantOnly:true})).toBe('');
        const result=renderSharedAgenda([...entries,event],now,a,opts);
        expect(result).toContain('资格考试');
        expect(result).toContain('私人事项');
        expect(result).not.toContain('事项3');
        expect(renderSharedAgenda(entries.map(t=>({...t,deadline:tomorrow})),now,a,opts).match(/2027-01-01/g)).toHaveLength(3);
        expect(renderSupervisedTasks([{...event,kind:'wish',isCompleted:true,completedAt:when}],a,now,opts)).toContain('已完成');
        expect(renderAnniversaryContext([{id:'abc',charId:a,title:'跨年',date:'2010-01-01',repeatYearly:true}],a,now,opts)).toContain('2027-01-01');
    });
    it('核心单角色只拿可见安排，群聊不混入。私聊放到实时段，预生成快照不固化今天明天',async()=>{
        const deadline=addLocalDays(getLocalDateKey(),1);
        await DB.saveTask({...event,audience:'selected',deadline});
        const core=await ContextBuilder.buildCoreContext(alice,user);
        expect(core).toContain('私人事项');
        expect(await ContextBuilder.buildCoreContext(bob,user)).not.toContain('私人事项');
        expect(await ContextBuilder.buildCoreContext(alice,user,true,undefined,{skipUserProfile:true})).not.toContain('私人事项');
        await DB.saveTask({...event,id:'history',deadline:'2012-10-10',title:'山海大学面试',createdAt:1});
        const build=(forFirePack:boolean)=>ChatPrompts.buildSystemPromptParts(
            alice,user,[],[],[],[message({content:'面试那天我说了什么？'})],
            undefined,undefined,undefined,undefined,undefined,undefined,{forFirePack});
        const parts=await build(false);
        expect(parts.stable).not.toContain('私人事项');
        expect(parts.volatileState).toContain('私人事项');
        expect(parts.volatileState).toContain('山海大学面试');
        const bg=await build(true);
        expect(bg.volatileState).toContain(deadline);
        expect(bg.volatileState).not.toContain('山海大学面试');
        expect(bg.volatileState).not.toContain('（明天）：私人事项');
    });
});
