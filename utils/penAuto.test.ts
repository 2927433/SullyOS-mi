// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {ApiPreset,CharacterProfile,UserProfile} from '../types';
import PenRuntime from '../components/novel/PenRuntime';
import {DB} from './db';
import {setPenApiId} from './penApi';
import {penLedger,readPenAuto,readPenAutoStatus,savePenAuto,tryPenAuto} from './penAuto';
import {listPenWorks,removePenWork,sealed} from './penShelf';

vi.mock('../context/OSContext',()=>({useOS:()=>os}));
vi.mock('./context',()=>({ContextBuilder:{
    buildCharacterRequest:async (opts:{instructions:string;char:CharacterProfile})=>[
        {role:'system',content:opts.instructions+' '+opts.char.systemPrompt}
    ],
}}));
vi.mock('./penPresets',()=>({penStyle:async(c:CharacterProfile)=>'笔记'+c.id,openPenPresets:vi.fn()}));

const a={id:'hiro',name:'阿树',systemPrompt:'主人公甲',customTimezoneEnabled:true,customTimezone:'Asia/Tokyo'} as CharacterProfile;
const b={...a,id:'sophie',name:'阿绒',systemPrompt:'主人公乙',customTimezone:'America/New_York'};
const presets=[{id:'pen',name:'稿纸',config:{model:'ink',baseUrl:'https://ink.invalid/v1',apiKey:'test'}},
    {id:'new',name:'另一组',config:{model:'new',baseUrl:'https://new.invalid/v1',apiKey:'test'}}] as ApiPreset[];
const os={isDataLoaded:true,isLocked:false,apiPresets:presets,userProfile:{name:'小桃'} as UserProfile,characters:[a,b]};
const ok=(text='《书房》\n阿树站在窗边。')=>Response.json({choices:[{message:{content:text}}]});
const hour=(time:string)=>vi.setSystemTime(new Date(time));
const enable=(id:string,hour=19,anonymous=false)=>savePenAuto(id,{enabled:true,anonymous,hour});
const run=(id:string,signal=new AbortController().signal)=>tryPenAuto(id,()=>os,signal);
let root:Root;
const mount=async()=>act(async()=>{root.render(React.createElement(PenRuntime));});
beforeEach(async()=>{
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
    vi.useFakeTimers({toFake:['Date']});
    vi.spyOn(globalThis,'fetch').mockImplementation(async()=>ok());
    hour('2026-12-30T10:05:00Z'); // 东京 19:05，纽约 05:05
    localStorage.clear();
    localStorage.setItem('os_api_presets',JSON.stringify(presets));
    setPenApiId('pen');
    os.characters=[a,b];
    os.isLocked=false;
    os.apiPresets=presets;
    root=createRoot(document.createElement('div'));
    for(const c of [a,b]){
        await DB.saveCharacter(c);
        await DB.deleteAsset(penLedger(c.id));
    }
});
afterEach(async()=>{
    await act(async()=>root.unmount());
    for(const work of await listPenWorks([]))await removePenWork(work);
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

it('默认关闭，设置分角色，损坏的授权和缺失的专用线路均不会扣次数',async()=>{
    expect(readPenAuto(a.id)).toMatchObject({enabled:false,hour:19,anonymous:false});
    expect(()=>enable(a.id,24)).toThrow();
    localStorage.setItem('sully:novel:auto:'+a.id,JSON.stringify({enabled:true,hour:19}));
    await run(a.id);
    enable(a.id,19,true);
    setPenApiId('');
    await run(a.id);
    expect(readPenAutoStatus(a.id)).toContain('独立 API');
    expect(readPenAuto(b.id).enabled).toBe(false);
    setPenApiId('pen');
    localStorage.removeItem('os_api_presets');
    await run(a.id);
    expect(fetch).not.toHaveBeenCalled();
    expect(await DB.getAsset(penLedger(a.id))).toBeNull();
});

it('每位作者只在自己的当地小时发起一次，错过日期不追补',async()=>{
    enable(a.id);enable(b.id);
    hour('2026-12-30T09:59:59Z');
    await run(a.id);
    expect(fetch).not.toHaveBeenCalled();
    hour('2026-12-30T10:00:00Z');
    await run(a.id);await run(b.id);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url,init]=vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://ink.invalid/v1/chat/completions');
    expect(init?.body).toContain('笔记hiro');
    expect(init?.body).not.toContain('主人公乙');
    hour('2026-12-31T00:55:00Z');
    await run(a.id);await run(b.id);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fetch).mock.calls[1][1]?.body).toContain('主人公乙');
    hour('2027-01-03T11:00:00Z');
    await run(a.id);await run(b.id);
    expect(fetch).toHaveBeenCalledTimes(2);
    hour('2027-01-04T10:30:00Z');
    await run(a.id);
    expect(fetch).toHaveBeenCalledTimes(3);
});

it('跨窗口并发、删稿、改时段、关闭再开仍共享当日的一次机会',async()=>{
    enable(a.id,19,true);
    await Promise.all([run(a.id),run(a.id),run(a.id)]);
    const works=await listPenWorks([]);
    expect(works).toHaveLength(1);
    expect(works[0]).toMatchObject({authorId:a.id,anonymous:true,mode:'auto',title:'书房'});
    expect(sealed(works[0])).toBe(true);
    expect(works[0].body).not.toContain(a.name);
    expect(readPenAutoStatus(a.id)).not.toContain('书房');
    await removePenWork(works[0]);
    savePenAuto(a.id,{enabled:false,hour:19,anonymous:false});
    hour('2026-12-30T11:05:00Z');
    enable(a.id,20);
    await run(a.id);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await listPenWorks([])).toHaveLength(0);
});

it.each(['skip','error'])('模型不想写或失败不产生空作品，也不重试 · %s',async outcome=>{
    enable(a.id);
    if(outcome==='skip')vi.mocked(fetch).mockResolvedValueOnce(ok('[[SKIP]]'));
    else vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
    await run(a.id);await run(a.id);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(readPenAutoStatus(a.id)).toContain(outcome==='skip'?'留白':'未能收稿');
    expect(await listPenWorks([])).toHaveLength(0);
});

it.each(['abort','rule','api','same-id','removed','new-persona'])('请求途中取消、变更配置或作者不再存在会丢弃旧稿 · %s',async action=>{
    const controller=new AbortController();
    enable(a.id);
    vi.mocked(fetch).mockImplementationOnce(async()=>{
        if(action==='abort')controller.abort();
        if(action==='rule'){
            savePenAuto(a.id,{enabled:false,hour:19,anonymous:false});
            enable(a.id);
        }
        if(action==='api')setPenApiId('new');
        if(action==='same-id')localStorage.setItem('os_api_presets',JSON.stringify([{...presets[1],id:'pen'}]));
        if(action==='removed')await DB.deleteCharacter(a.id);
        if(action==='new-persona')os.characters=[{...a,name:'另一人'}];
        return ok();
    });
    await run(a.id,controller.signal);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await listPenWorks([])).toHaveLength(0);
});

it('解锁后监听设置和线路变更，离开笔友会也能自动运行',async()=>{
    os.isLocked=true;
    setPenApiId('');
    enable(a.id);
    await mount();
    expect(fetch).not.toHaveBeenCalled();
    os.isLocked=false;
    await mount();
    await vi.waitFor(()=>expect(readPenAutoStatus(a.id)).toContain('独立 API'));
    setPenApiId('pen');
    await vi.waitFor(async()=>expect(await listPenWorks([])).toHaveLength(1));
    enable(b.id,5);
    await vi.waitFor(async()=>expect(await listPenWorks([])).toHaveLength(2));
    window.dispatchEvent(new Event('pageshow'));
    expect(fetch).toHaveBeenCalledTimes(2);
});
