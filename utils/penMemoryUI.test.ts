// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import PenReader from '../components/novel/PenReader';
import {handleLocalBack} from './localBackHandlers';
import type {PenWork} from './penShelf';

const fixtures=vi.hoisted(()=>({
    chars:[{id:'a',name:'知秋',memoryPalaceEnabled:true},{id:'b',name:'南风',memoryPalaceEnabled:true},
        {id:'c',name:'初夏',memoryPalaceEnabled:false}],
    lightLLM:{baseUrl:'https://test.invalid',apiKey:'local',model:'memory'},
    embedding:{baseUrl:'https://test.invalid',apiKey:'local',model:'embedding'},
    preview:vi.fn(),save:vi.fn(),list:vi.fn(),revoke:vi.fn(),toast:vi.fn()
}));
vi.mock('../context/OSContext',()=>({useOS:()=>({
    characters:fixtures.chars,apiPresets:[],userProfile:{name:'读者'},addToast:fixtures.toast,
    memoryPalaceConfig:{lightLLM:fixtures.lightLLM,embedding:fixtures.embedding},
})}));
vi.mock('./penApi',()=>({resolvePenApi:()=>{throw Error('无笔友会方案');}}));
vi.mock('./penMemoryPreview',()=>({previewPenMemory:fixtures.preview}));
vi.mock('./penMemories',()=>({listPenMemories:fixtures.list,savePenMemories:fixtures.save,revokePenMemories:fixtures.revoke}));
vi.mock('./fitEditorViewport',()=>({fitEditorViewport:()=>()=>{}}));

const {preview,save,list,revoke}=fixtures;
const work:PenWork={id:'w',mode:'theater',castId:'b',title:'周末',body:'南风推开了门。\n\n没有人说话。\n两个人一起吃早饭。',
    comments:[],createdAt:123,updatedAt:124,instruction:'不该发的创作指令'};
const nodes=[{id:'x',charId:'b',content:'开门了。'},{id:'y',charId:'b',content:'一起吃了早饭。'}];
const entry={nodes,charId:'b',workId:'w',date:'2026-05-16',revision:'v1',missing:0};
const link={charId:'b',date:entry.date,revision:'v1',nodeIds:['x','y']};
let host:HTMLDivElement,root:Root;
beforeEach(()=>{
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
    vi.resetAllMocks();
    Object.assign(HTMLDialogElement.prototype,{
        showModal(this:HTMLDialogElement){this.open=true;},close(this:HTMLDialogElement){this.open=false;}
    });
    host=document.createElement('div');document.body.append(host);root=createRoot(host);
    list.mockResolvedValue([]);preview.mockResolvedValue(nodes);
});
afterEach(async()=>{
    await act(async()=>root.unmount());host.remove();
    fixtures.embedding.apiKey=fixtures.lightLLM.apiKey='local';
    vi.unstubAllGlobals();
});
const button=(name:string)=>[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()===name||b.ariaLabel===name||b.getAttribute('aria-label')===name);
const selector=()=>host.querySelector<HTMLSelectElement>('.pm-sheet select')!;
const run=async(fn:()=>void)=>act(async()=>{fn();await vi.dynamicImportSettled();});
async function render(source=work){
    await run(()=>root.render(React.createElement(PenReader,{work:source,settings:vi.fn(),edit:vi.fn(),close:vi.fn(),remove:vi.fn()})));
}
async function open(source=work){
    await render(source);
    await run(()=>host.querySelector<HTMLButtonElement>('.pm-open')!.click());
}
async function press(name:string){
    const target=button(name);expect(target,'Missing '+name).toBeDefined();
    await run(()=>target!.click());
}
const pick=async(id:string)=>run(()=>{
    selector().value=id;
    selector().dispatchEvent(new Event('change',{bubbles:true}));
});
const fill=async(label:string,value:string)=>run(()=>{
    const field=host.querySelector('[aria-label="'+label+'"]')!;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field),'value')!.set!.call(field,value);
    field.dispatchEvent(new Event('input',{bubbles:true}));
});

it('只给小剧场和平行世界开放，读稿和关闭不触发整理与写入',async()=>{
    for(const mode of ['request','book','anonymous','auto'] as const){
        await render({...work,mode,id:mode});expect(host.querySelector('.pm-open')).toBeNull();
    }
    await open({...work,id:'parallel',mode:'parallel',authorId:'a'});
    expect(selector().value).toBe('a');
    await press('关闭回忆');
    await open({...work,castId:undefined});
    expect(selector().value).toBe('');
    expect(button('整理预览')?.disabled).toBe(true);
    await pick('c');expect(button('整理预览')?.disabled).toBe(true);
    await run(()=>{expect(handleLocalBack()).toBe(true);});
    expect(host.querySelector('.pm-sheet')).toBeNull();
    expect(preview).not.toHaveBeenCalled();expect(save).not.toHaveBeenCalled();
});

it('只整理勾选段落，按原文顺序预览，确认后只保存编辑后的回忆和日期',async()=>{
    await open();
    expect(selector().value).toBe('b');
    await press('勾选段落');expect(button('整理预览')?.disabled).toBe(true);
    const boxes=host.querySelectorAll<HTMLInputElement>('.pm-paragraph input');
    await run(()=>boxes[2].click());await run(()=>boxes[0].click());
    await fill('发生日期','2024-08-19');
    await press('整理预览');
    expect(preview).toHaveBeenCalledWith(expect.objectContaining({
        char:fixtures.chars[1],date:'2024-08-19',text:'南风推开了门。\n\n两个人一起吃早饭。',llm:fixtures.lightLLM,
    }));
    await press('移除');
    await fill('回忆 1','我们一起烤了土司。');await fill('发生日期','2024-08-20');
    expect(save).not.toHaveBeenCalled();
    await press('确认写入 · 南风');
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
        work,date:'2024-08-20',char:fixtures.chars[1],embedding:fixtures.embedding,
        nodes:[{...nodes[1],content:'我们一起烤了土司。',tags:[],entities:[]}]
    }));
    expect(host.querySelector('.pm-sheet')).toBeNull();
    expect(preview).toHaveBeenCalledTimes(1);
});

it('预览中换角色、原文变动或关闭均不能写入先前预览',async()=>{
    await open();await press('整理预览');
    expect(preview.mock.calls[0][0].text).toBe(work.body);
    await pick('a');expect(host.querySelector('textarea')).toBeNull();
    expect(host.querySelector('.pm-confirm')).toBeNull();
    await pick('b');await press('整理预览');
    await render({...work,body:'正文已更换。'});
    expect(button('确认写入 · 南风')?.disabled).toBe(true);
    await press('关闭回忆');
    expect(save).not.toHaveBeenCalled();expect(revoke).not.toHaveBeenCalled();
});

it('同名的角色在选择和确认时都能区分，仅关联选中的角色 ID',async()=>{
    fixtures.chars.push({id:'d',name:'南风',memoryPalaceEnabled:true});
    try{
        await open();
        expect(selector().selectedOptions[0].textContent).toBe('南风 · 1');
        await pick('d');
        preview.mockResolvedValueOnce([{...nodes[0],charId:'d'}]);
        await press('整理预览');
        await press('确认写入 · 南风 · 2');
        expect(save.mock.calls[0][0].char.id).toBe('d');
    }finally{fixtures.chars.pop();}
});

it('取消整理会丢弃晚到结果。没配置宫殿副 API 不发请求',async()=>{
    let finish!:(payload:unknown)=>void;
    preview.mockReturnValueOnce(new Promise(resolve=>finish=resolve));
    await open();await press('整理预览');
    await press('取消');
    expect(preview.mock.calls[0][0].signal.aborted).toBe(true);
    await run(()=>finish(nodes));
    expect(host.querySelector('textarea')).toBeNull();
    fixtures.lightLLM.apiKey='';
    await render();expect(button('整理预览')?.disabled).toBe(true);
    expect(save).not.toHaveBeenCalled();
});

it('同一作品已经写入，直接修改单个角色的已存记录，无需重新整理，失败保留修改',async()=>{
    list.mockResolvedValueOnce([entry]);fixtures.lightLLM.apiKey='';
    await open({...work,memoryLinks:[link]});
    expect(button('整理预览')).toBeUndefined();
    await press('修改回忆');await fill('回忆 1','南风开了门。');
    expect(save).not.toHaveBeenCalled();
    save.mockRejectedValueOnce(Error('模拟向量失败'));
    await press('确认修改 · 南风');
    expect(host.querySelector('.pm-sheet [role=alert]')?.textContent).toBe('模拟向量失败');
    expect(host.querySelector('textarea')?.value).toBe('南风开了门。');
    await press('确认修改 · 南风');
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
        previous:entry,nodes:[{...nodes[0],content:'南风开了门。',tags:[],entities:[]},nodes[1]]
    }));
    expect(preview).not.toHaveBeenCalled();
});

it('角色被移除、API 不可用仍可单独撤回，取消不操作，确认后只撤回所选角色',async()=>{
    const other={...entry,charId:'removed',nodes:[],missing:2};
    list.mockResolvedValueOnce([entry,other]);
    fixtures.embedding.apiKey=fixtures.lightLLM.apiKey='';
    await open({...work,memoryLinks:[link,{...link,charId:'removed'}]});
    await pick('removed');await press('撤回记忆');await press('保留');
    expect(revoke).not.toHaveBeenCalled();
    await press('撤回记忆');await press('确认撤回');
    expect(revoke).toHaveBeenCalledTimes(1);expect(revoke.mock.calls[0][0]).toEqual(other);
    expect(save).not.toHaveBeenCalled();expect(preview).not.toHaveBeenCalled();
});
