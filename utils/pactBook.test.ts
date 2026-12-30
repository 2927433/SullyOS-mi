// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Anniversary, ApiPreset, CharacterProfile, Message, UserProfile} from '../types';
import {DB} from './db';
import {blankTask, changeMonth, eventsOn, monthGrid, onDay, prepareTask, taskFromChat, writePact} from './pactBook';
import {pactApi, savePactPreset, writePactLetter} from './pactLetters';
import {photoFile, resetPactPicture} from './pactPicture';
import {hasAmbiguousPactDate, parsePactDate} from './pactDate';
import {taskVisibleTo} from './sharedTasks';

vi.mock('./context',()=>({ContextBuilder:{buildCharacterRequest:vi.fn(async (_who, messages)=>messages)}}));
vi.mock('./promptPresetBridge',()=>({buildEnabledPresetBlock:vi.fn(async ()=>'自选预设')}));
const a={id:'cha',name:'小白'} as CharacterProfile;
const b={id:'chb',name:'小黑'} as CharacterProfile;
const user={name:'小米'} as UserProfile;
const presets=[{id:'p',name:'时光',config:{apiKey:'Bearer one',baseUrl:'https://example.invalid/v1/',model:'test'}}] as ApiPreset[];
const date='2026-12-31';
const message={id:24,type:'text',role:'user',charId:a.id,content:'明天下午三点半要去花房',timestamp:new Date(2026,11,31,23,53).getTime()} as Message;
const entry:Anniversary={id:'e',charId:a.id,title:'初次相见',date:'2020-02-29',repeatYearly:true,cover:'private-cover',aiThought:'previous-letter'};
const letter=(who:CharacterProfile,item:Parameters<typeof writePactLetter>[3],signal=new AbortController().signal)=>
    writePactLetter(presets,who,user,item,signal);

beforeEach(async ()=>{
    savePactPreset('');
    for(const task of await DB.getAllTasks())await DB.deleteTask(task.id);
});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();savePactPreset('');});

describe('时光契约手帐',()=>{
    it('保留日期和时刻的数字边界，跳过编号、版本号和过长的小时数字',()=>{
        const now=new Date(message.timestamp);
        expect(parsePactDate('订在２０２７年１月２号下午三点一刻',now)).toEqual({date:'2027-01-02',time:'15:15'});
        expect(parsePactDate('编号123-45，版本1.2/3，编号123:45，明早九点',now))
            .toEqual({date:'2027-01-01',time:'09:00'});
        expect(parsePactDate('1/2 08:30',now)).toEqual({date:'2027-01-02',time:'08:30'});
    });
    it('两个相邻日期或两个相邻时刻也有歧义，不自动填入契约',()=>{
        for(const text of ['1月2日3月4日','1/2号3/4','三点半四点半','下午3点一刻4点','明天1月2日','周一周二']){
            expect(hasAmbiguousPactDate(text),text).toBe(true);
            expect(parsePactDate(text,new Date(message.timestamp)),text).toStrictEqual({});
        }
    });
    it('新建仅自己，长按只给当时的角色，时间以消息发送日为准',()=>{
        const t=prepareTask({...blankTask(date),title:'  复习  '},[a,b]);
        expect(t.title).toBe('复习');
        expect(taskVisibleTo(t,a.id)).toBe(false);
        const from=prepareTask(taskFromChat(message),[a,b]);
        expect(from).toMatchObject({deadline:'2027-01-01',plannedTime:'15:30',originMessageId:24});
        expect(taskVisibleTo(from,a.id)).toBe(true);
        expect(taskVisibleTo(from,b.id)).toBe(false);
        expect(()=>prepareTask(from,[b])).toThrow('请选择角色');
        expect(()=>prepareTask({...from,plannedTime:'24:30'},[a])).toThrow('时间');
        expect(parsePactDate('明天或后天去花房')).toEqual({});
        expect(parsePactDate('下周五晚上八点',new Date(message.timestamp))).toMatchObject({date:'2027-01-08',time:'20:00'});
    });
    it('跨月、闰日以及无期限心愿的完成日可查',()=>{
        const grid=monthGrid('2024-02-29');
        expect(grid.indexOf('2024-02-01')).toBe(3);
        expect(grid.filter(Boolean)).toHaveLength(29);
        expect(changeMonth(date,1)).toBe('2027-01-01');
        expect(eventsOn('2027-02-28',[entry])).toHaveLength(1);
        expect(eventsOn('2028-02-28',[entry])).toHaveLength(0);
        expect(onDay([{...blankTask(date,true),isCompleted:true,completedAt:message.timestamp}],date)).toHaveLength(1);
    });
    it('并发只落一条，回笺晚到不覆盖编辑，也不会复活已删除的心愿',async()=>{
        const task=taskFromChat(message);
        const writes=await Promise.allSettled([writePact(null,task),writePact(null,taskFromChat(message))]);
        expect(writes.filter(r=>r.status==='fulfilled')).toHaveLength(1);
        const [current]=await DB.getAllTasks();
        const edit={...current,title:'去买花'};
        await writePact(current,edit);
        await expect(writePact(current,{...current,feedback:{cha:'晚到'}})).rejects.toThrow('变动');
        await writePact(edit,null);
        await expect(writePact(edit,edit)).rejects.toThrow('变动');
        expect(await DB.getAllTasks()).toHaveLength(0);
    });
    it('本机插画独立于主库，可替换、恢复默认和彻底重置',async()=>{
        const image=new Blob(['png'],{type:'image/png'});
        await photoFile(image);
        expect(await photoFile()).toBeTruthy();
        expect(await DB.getAssetRaw('picture')).toBeFalsy();
        await photoFile(null);
        expect(await photoFile()).toBeNull();
        await photoFile(image);
        await resetPactPicture();
        expect(await photoFile()).toBeNull();
    });
});

describe('点名回笺',()=>{
    it('不走默认 API，缺方案、未完成或角色无权时零请求',async()=>{
        const api=vi.fn();vi.stubGlobal('fetch',api);
        await expect(letter(a,entry)).rejects.toThrow('独立 API');
        savePactPreset('removed');
        expect(()=>pactApi(presets)).toThrow('独立 API');
        savePactPreset('p');
        await expect(letter(b,entry)).rejects.toThrow('分享');
        await expect(letter(a,{...blankTask(date,true),audience:'all'})).rejects.toThrow('分享');
        await expect(letter(a,{...blankTask(date,true),isCompleted:true})).rejects.toThrow('分享');
        const abort=new AbortController();abort.abort();
        await expect(letter(a,entry,abort.signal)).rejects.toThrow();
        expect(api).not.toHaveBeenCalled();
    });
    it('每次按下只请求一次，附预设，排除照片、旧回笺和其他收件人',async()=>{
        savePactPreset('p');
        const api=vi.fn().mockResolvedValueOnce(Response.json({choices:[{message:{content:'新年快乐'}}]}))
            .mockResolvedValueOnce(new Response('busy',{status:503}));
        vi.stubGlobal('fetch',api);
        expect(await letter(a,entry)).toBe('新年快乐');
        expect(api).toHaveBeenCalledTimes(1);
        const [url,options]=api.mock.calls[0];
        expect(url).toBe('https://example.invalid/v1/chat/completions');
        expect(options.headers.Authorization).toBe('Bearer one');
        expect(options.body).toContain('自选预设');
        expect(options.body).not.toMatch(/private-cover|previous-letter/);
        const done={...blankTask(date,true),title:'看雪',audience:'selected' as const,supervisorIds:[a.id,b.id],
            isCompleted:true,feedback:{[b.id]:'其他回笺'}};
        await expect(letter(a,done)).rejects.toThrow('503');
        expect(api).toHaveBeenCalledTimes(2);
        expect(api.mock.calls[1][1].body).not.toMatch(/chb|其他回笺/);
    });
});
