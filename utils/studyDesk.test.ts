// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {DB} from './db';
import {rememberLesson,studyStamps,studyChatHint,studyMonth} from './studyJournal';
import {savePlanLifePreferences} from './planLife';
import {SHARED_LINE,studyLine,studyOptions,studyReply} from './studyApi';
import type {ApiPreset,CharacterProfile,StudyChapter,StudyCourse,UserProfile} from '../types';
import type {FocusRecord} from './studyFocus';

vi.mock('../context/OSContext',()=>({useOS:vi.fn()}));
vi.mock('./context',()=>({ContextBuilder:{buildCharacterRequest:vi.fn((_,m)=>m)}}));
vi.mock('./meals',()=>({getMealPreferences:()=>({visible:false})}));
const char={id:'classmate',name:'茉莉'} as CharacterProfile;
const plan={title:'学会独自在东京点餐',reason:'今年想一个人旅行'};
const chapter={id:'lesson-a',isCompleted:true,title:'饮料',partnerNote:'学会了说奶茶'} as StudyChapter;
const book={id:'book-a',title:'日语',chapters:[chapter],charId:char.id,together:true} as StudyCourse;
const config={baseUrl:'https://test.invalid/v1/',apiKey:'Bearer keyA',model:'model-A'};
const presets=[{id:'line-A',config},{id:'line-B',config:{...config,apiKey:'keyB',model:'model-B'}}] as ApiPreset[];
beforeEach(async()=>{
    localStorage.clear();
    await DB.saveCharacter(char);
    await DB.saveCourse(book);
    await DB.deleteAsset('otter:lessons:'+char.id);
    for(const p of await DB.getAllAgreements())await DB.deleteAgreement(p.id);
});
afterEach(()=>{localStorage.clear();vi.unstubAllGlobals();});
it('默认不使用全局 API，只读所选完整预设，陪伴可显式复用教学',()=>{
    const opts=studyOptions();
    expect(()=>studyLine('focus',opts,presets)).toThrow();
    opts.tutor='line-A';opts.focus='line-B';
    expect(studyLine('tutor',opts,presets)).toEqual({model:'model-A',key:'keyA',url:'https://test.invalid/v1/chat/completions'});
    expect(studyLine('focus',opts,presets).key).toBe('keyB');
    opts.focus=SHARED_LINE;
    expect(studyLine('focus',opts,presets).key).toBe('keyA');
    expect(()=>studyLine('focus',opts,presets.slice(1))).toThrow();
});
it('一次邀请只请求一次，陪伴与教学偏好互不影响',async()=>{
    const send=vi.fn(async(_url:string,_opts:RequestInit)=>new Response(JSON.stringify({choices:[{message:{content:'一起坐吧'}}]})));
    vi.stubGlobal('fetch',send);
    expect(await studyReply({kind:'focus',char,prompt:'邀请',data:'日语'},{} as UserProfile,presets,
        {focus:'line-A',tutor:'line-B',focusPrompt:'安静陪我',tutorPrompt:'出题偏好'})).toBe('一起坐吧');
    expect(send).toHaveBeenCalledTimes(1);
    const body=String(send.mock.calls[0][1].body);
    expect(body).toContain('安静陪我');expect(body).not.toContain('出题偏好');
});
it('记录不重复，私聊只取当前角色已完成且仍在书架的课',async()=>{
    await rememberLesson(book,chapter,plan);await rememberLesson(book,chapter,plan);
    expect(await studyStamps(char.id,[book])).toHaveLength(1);
    expect(await DB.getAllAgreements()).toHaveLength(0);
    expect(await studyChatHint(char.id)).toContain('学会了说奶茶');
    expect(await studyChatHint('someone-else')).toBe('');
    await DB.deleteCourse(book.id);
    expect(await studyChatHint(char.id)).toBe('');
});
it('只有一起学，且有随记、允许自主制定，才记录新目标，不替角色推进',async()=>{
    savePlanLifePreferences(char.id,{mode:'auto',presetId:'line-A',allowCreate:true});
    await rememberLesson({...book,together:false},chapter,plan);
    await rememberLesson(book,{...chapter,partnerNote:undefined},plan);
    expect(await DB.getAllAgreements()).toHaveLength(0);
    await Promise.all([rememberLesson(book,chapter,plan),rememberLesson(book,chapter,plan)]);
    const plans=await DB.getAllAgreements();
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({charId:char.id,title:plan.title,progress:0});
});
it('跨月只计入本月的部分，陪伴排行剔除独自专注',()=>{
    const row={startedAt:new Date(2026,11,31,23,55).getTime(),charId:'friend',durationMs:900000,days:[
        {date:'2026-12-31',durationMs:300000,togetherMs:200000},{date:'2027-01-01',durationMs:600000,togetherMs:300000}
    ]} as FocusRecord;
    expect(studyMonth([row],'2027-01')).toMatchObject({total:600000,buddy:'friend',days:1});
    expect(studyMonth([row],'2026-12')).toMatchObject({total:300000,hour:23});
});
