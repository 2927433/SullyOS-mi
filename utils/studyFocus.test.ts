import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import type {Agreement, CharacterProfile, Task} from '../types';
import {DB} from './db';
import type {StudyRequest} from './studyApi';
import {
    askFocus, finishFocus, focusHistory, focusPacts, focusView, getFocusMode,
    loadFocus, pauseFocus, resumeFocus, setFocusMode, startFocus,
} from './studyFocus';

const a = {id:'a:渡',name:'渡'} as CharacterProfile;
const b = {id:'a',name:'山'} as CharacterProfile;
const base = new Date(2026,11,31,23,50).getTime();
const at = (minutes:number)=>vi.setSystemTime(base+minutes*60_000);
const invitation = {topic:'日语会话',minutes:25,char:a};
const welcome = {availability:'available',opening:'我就在旁边。',activity:'看书',lines:[
    {minute:4,text:'你那边还好吗？'},{minute:11,text:'给你泡了茶。'},
]};
const invite = (overrides={})=>vi.fn<StudyRequest>().mockResolvedValue(JSON.stringify({...welcome,...overrides}));

beforeEach(async()=>{
    vi.useFakeTimers({toFake:['Date']});
    at(0);
    localStorage.clear();
    for (const {id} of await DB.getAllAssets()) {
        if (id.startsWith('otter:focus:')) await DB.deleteAsset(id);
    }
    for (const task of await DB.getAllTasks()) await DB.deleteTask(task.id);
});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});

it('独自计时无请求，跨午夜按在场时间分日，暂停和刷新均不丢时',async()=>{
    const request = invite();
    const s = await startFocus({topic:'画画',minutes:0,request});
    at(2);
    const paused = await pauseFocus(s);
    at(8);
    expect(focusView(paused)).toMatchObject({elapsedMs:120000,present:false,lines:[]});
    const live = await resumeFocus((await loadFocus())!);
    at(15);
    const [one,two] = await Promise.all([finishFocus(live),finishFocus(live)]);
    expect(one).toEqual(two);
    expect(one).toMatchObject({durationMs:9*60000,togetherMs:0,days:[
        {date:'2026-12-31',durationMs:4*60000,togetherMs:0},
        {date:'2027-01-01',durationMs:5*60000,togetherMs:0},
    ]});
    expect(await loadFocus()).toBeNull();
    expect(await focusHistory()).toHaveLength(1);
    expect(await focusHistory(a.id)).toHaveLength(0);
    expect(request).not.toHaveBeenCalled();
});

it('安静模式即使模型输出台词也不打扰，后台超时重开只保存实际目标时长与结束时刻',async()=>{
    setFocusMode(b.id,'supervise');
    expect(getFocusMode(a.id)).toBe('quiet');
    expect(getFocusMode(b.id)).toBe('supervise');
    const request = invite();
    const s = await startFocus({...invitation,request});
    at(12);
    const paused = await pauseFocus(s);
    at(22);
    const live = await resumeFocus(paused);
    at(98);
    expect(focusView(live)).toMatchObject({
        done:true,remainingMs:0,lines:[{text:welcome.opening}],elapsedMs:25*60000,
    });
    expect(await loadFocus()).toBeNull();
    expect(await loadFocus()).toBeNull();
    expect(await focusHistory(a.id)).toMatchObject([{endedAt:base+35*60000,durationMs:25*60000,togetherMs:25*60000}]);
    expect(await focusHistory(b.id)).toHaveLength(0);
    expect(request).toHaveBeenCalledTimes(1);
});

it('先打开聊天或手帐也能看到后台到点的自习，并发读取只结算一次，暂停或正计时不结算',async()=>{
    const request = invite();
    const s = await startFocus({...invitation,request});
    at(10);
    expect(await focusHistory(a.id,2)).toHaveLength(0);
    const paused = await pauseFocus(s);
    at(100);
    expect(await focusHistory()).toHaveLength(0);
    await expect(finishFocus(s)).rejects.toThrow('计时状态');
    const live = await resumeFocus(paused);
    at(120);
    const [chat,journal,other] = await Promise.all([focusHistory(a.id,2),focusHistory(),focusHistory(b.id,2)]);
    expect(chat).toMatchObject([{id:s.id,endedAt:base+115*60000,togetherMs:25*60000}]);
    expect(journal).toEqual(chat);
    expect(other).toEqual([]);
    expect(await loadFocus()).toBeNull();
    expect(await finishFocus(live)).toEqual(journal[0]);
    const free = await startFocus({topic:'读书',minutes:0});
    at(600);
    expect(await focusHistory()).toEqual(journal);
    expect(await loadFocus()).toEqual(free);
    expect(request).toHaveBeenCalledTimes(1);
});

it('陪伴模式独立，迟到期间不出声，不重复邀请，主动问话只发一次且不泄露将来台词',async()=>{
    setFocusMode(a.id,'occasional');
    const request = invite({availability:'late',arriveAt:5});
    const opening = startFocus({...invitation,request});
    await expect(startFocus({...invitation,request})).rejects.toThrow();
    const s = await opening;
    expect(request.mock.calls[0][0]).toMatchObject({kind:'focus',char:a});
    at(4);
    expect(focusView(s)).toMatchObject({present:false,togetherMs:0,lines:[{text:welcome.opening}]});
    await expect(askFocus(s,a,request,'你在哪儿？')).rejects.toThrow();
    at(10);
    await expect(askFocus(s,b,request,'你在哪儿？')).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
    const chat = vi.fn<StudyRequest>().mockResolvedValue('好，等我一下。');
    const updated = await askFocus(s,a,chat,'陪我念一句？');
    expect(chat).toHaveBeenCalledTimes(1);
    expect(chat.mock.calls[0][0].data).not.toContain('泡了茶');
    at(12);
    expect(focusView(updated).lines.map(l=>l.text)).toEqual([welcome.opening,'陪我念一句？','好，等我一下。']);
    const log=await finishFocus(updated);
    expect(log.days).toMatchObject([{durationMs:600000,togetherMs:300000},{durationMs:120000,togetherMs:120000}]);
    expect(log.togetherMs).toBe(420000);
    expect(await DB.getMessagesByCharId(a.id)).toHaveLength(0);
});

it('提前离开后只计个人时长，到点展示已预制的互动，离场后不再出现',async()=>{
    const request = invite({availability:'leave',leaveAt:10});
    const s = await startFocus({...invitation,mode:'supervise',request});
    at(3);
    expect(focusView(s).lines).toHaveLength(1);
    at(4);
    expect(focusView(s).lines.at(-1)?.text).toBe(welcome.lines[0].text);
    at(12);
    expect(focusView(s)).toMatchObject({present:false,togetherMs:600000,status:'TA 先离开了'});
    await expect(askFocus(s,a,request,'在吗？')).rejects.toThrow();
    const record = await finishFocus(s);
    expect(record.lines).toHaveLength(2);
    expect(record.durationMs).toBe(720000);
    expect(record.togetherMs).toBe(600000);
    expect(request).toHaveBeenCalledTimes(1);
});

it('拒绝邀请或未到先结束，都不生成一起学习的记忆',async()=>{
    for(const availability of ['busy','late']){
        const s = await startFocus({...invitation,mode:'supervise',request:invite({availability,arriveAt:10})});
        at(6);
        expect(focusView(s)).toMatchObject({present:false,lines:[{text:welcome.opening}]});
        expect((await finishFocus(s)).charId).toBeUndefined();
        at(0);
    }
    expect(await focusHistory()).toHaveLength(2);
    expect(await focusHistory(a.id)).toHaveLength(0);
});

it('邀请只带当前角色可见的时光契约，取消共享后不再给角色读历史',async()=>{
    const task:Task = {id:'personal',title:'写小说',kind:'personal',audience:'selected',supervisorId:a.id,
        isCompleted:false,tone:'gentle',createdAt:base};
    await DB.saveTask(task);
    await DB.saveTask({...task,id:'secret',title:'不让人知道的事',audience:'private'});
    await DB.saveTask({...task,id:'old',title:'已经完成',isCompleted:true});
    expect((await focusPacts()).map(t=>t.title)).toHaveLength(2);
    expect((await focusPacts(a.id)).map(t=>t.title)).toEqual([task.title]);
    expect(await focusPacts(b.id)).toHaveLength(0);
    const request = invite();
    const input = {...invitation,topic:task.title,pactId:task.id,request};
    await expect(startFocus({...input,char:b})).rejects.toThrow();
    await expect(startFocus({...input,topic:'过期的名称'})).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
    const s = await startFocus(input);
    at(4);
    await DB.saveTask({...task,audience:'private'});
    await expect(askFocus(s,a,request,'进展怎么样')).rejects.toThrow();
    await finishFocus(s);
    expect(await focusHistory(a.id)).toHaveLength(0);
    expect(await focusHistory()).toHaveLength(1);
    await DB.saveTask(task);
    expect(await focusHistory(a.id,1)).toMatchObject([{topic:task.title}]);
    await DB.deleteTask(task.id);
    expect(await focusHistory(a.id)).toHaveLength(0);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0].data).not.toContain('不让人知道');
});

it('按角色当地日期提取当前时段，不把未来日程提前，不写入角色长期计划进度',async()=>{
    const char = {...a,scheduleFeatureEnabled:true,customTimezoneEnabled:true,customTimezone:'Asia/Tokyo'};
    const date='2027-01-01';
    const stamp = Date.parse('2026-12-31T22:05:00Z');
    vi.setSystemTime(stamp);
    await DB.saveDailySchedule({charId:a.id,id:a.id+'_'+date,date,generatedAt:stamp,slots:[
        {startTime:'07:00',activity:'整理笔记',planId:'daily'},
        {startTime:'08:00',activity:'出门散步'},
    ]});
    const plan:Agreement = {id:'daily',charId:a.id,kind:'plan',title:'整理读书笔记',progress:15,status:'active',createdAt:stamp,updatedAt:stamp};
    await DB.saveAgreement(plan);
    const request = invite();
    const s = await startFocus({...invitation,char,request});
    const data = JSON.parse(request.mock.calls[0][0].data);
    expect(data.你的日程).toEqual({当前时段:'整理笔记',关联目标:'整理读书笔记',距下一时段分钟:55});
    expect(request.mock.calls[0][0].data).not.toContain('出门散步');
    vi.setSystemTime(stamp+15*60000);
    await finishFocus(s);
    expect(await DB.getAgreementById('daily',a.id)).toEqual(plan);
    expect(request).toHaveBeenCalledTimes(1);
});

it('旧页面和迟到回复不能覆盖暂停或复活已结束的计时',async()=>{
    const s = await startFocus({...invitation,request:invite()});
    at(2);
    const paused = await pauseFocus(s);
    await expect(pauseFocus(s)).rejects.toThrow('计时状态');
    const live = await resumeFocus(paused);
    const chat:StudyRequest = async()=>{await finishFocus(live); return '迟到的回复';};
    await expect(askFocus(live,a,chat,'看到了吗？')).rejects.toThrow('计时状态');
    expect(await loadFocus()).toBeNull();
    expect((await focusHistory(a.id,1))[0].lines).toEqual([{role:'assistant',text:welcome.opening}]);
});

it('无效参数、无独立线路、取消、无效回复都不会自行发起第二个请求或创建计时',async()=>{
    const request = vi.fn<StudyRequest>().mockResolvedValue('抱歉没看懂');
    await expect(startFocus({...invitation,minutes:-1,request})).rejects.toThrow();
    await expect(startFocus(invitation)).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    await expect(startFocus({...invitation,signal:controller.signal,request})).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
    await expect(startFocus({...invitation,request})).rejects.toThrow('完整');
    expect(request).toHaveBeenCalledTimes(1);
    expect(await loadFocus()).toBeNull();
});
