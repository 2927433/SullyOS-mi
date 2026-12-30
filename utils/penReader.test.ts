// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import PenReader from '../components/novel/PenReader';
import {createPenWork,listPenWorks,updatePenWork,type PenWork} from './penShelf';
import {handleLocalBack} from './localBackHandlers';
import {DB} from './db';
import type {NovelBook,CharacterProfile} from '../types';

const {people,ready,review,generate,toast,settings,download,copy}=vi.hoisted(()=>({
    people:[{id:'a',name:'小满'},{id:'b',name:'小川'},{id:'c',name:'小霜'}],
    ready:vi.fn(),review:vi.fn(),generate:vi.fn(),toast:vi.fn(),settings:vi.fn(),download:vi.fn(),copy:vi.fn()
}));
vi.mock('../context/OSContext',()=>({useOS:()=>({
    characters:people,apiPresets:[],userProfile:{name:'读者'},addToast:toast,
})}));
vi.mock('./penApi',()=>({resolvePenApi:ready,penReview:review,penGenerate:generate}));
vi.mock('./shareExport',()=>({shareOrDownloadBlob:download}));

let host:HTMLDivElement,root:Root;
beforeEach(()=>{
    vi.resetAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
    host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{
    await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();
});
const buttons=()=>[...host.querySelectorAll('button')];
const waitForDB=async()=>{await Promise.resolve();for(let i=0;i<5;i++)await listPenWorks([]);};
const render=async(work:PenWork)=>{
    await act(async()=>root.render(React.createElement(PenReader,{work,settings,edit:vi.fn(),close:vi.fn(),remove:vi.fn()})));
};
const press=async(name:string)=>{
    const btn=buttons().find(b=>b.textContent?.trim()===name||b.getAttribute('aria-label')===name);
    expect(btn,name+' '+host.textContent?.slice(0,130)).toBeDefined();
    await act(async()=>{btn!.click();await waitForDB();});
};
const pick=async(id:string)=>{
    await act(async()=>{
        const select=host.querySelector('select')!;
        select.value=id;
        select.dispatchEvent(new Event('change',{bubbles:true}));
    });
};
const read=async(id:string)=>(await listPenWorks([])).find(w=>w.id===id)!;
const title='夏天的来信',body='枇杷树下，落了一只蓝色信封。';

it('匿名稿按候选集猜署名，揭晓状态落盘，浏览和调字号不发请求',async()=>{
    const work=await createPenWork({mode:'anonymous',title,body,authorId:'b',candidates:['a','b']});
    await render(work);
    expect(host.querySelector('.pr-intro')?.textContent).not.toContain('小川');
    expect(host.textContent).not.toMatch(/邀请读者|接着写|编辑|小霜/);
    expect([...host.querySelectorAll('option')].map(o=>o.value)).toEqual(['','a','b']);
    await press('放大字号');expect(host.querySelector<HTMLElement>('.pr-prose')?.style.fontSize).toBe('19px');
    await pick('a');await press('猜好啦，拆信');
    expect(host.textContent).toContain('这次没猜中，落款是 小川');
    expect(host.textContent).toContain('邀请读者');
    expect((await read(work.id)).revealed).toBe(true);
    expect(review).not.toHaveBeenCalled();expect(generate).not.toHaveBeenCalled();
});

it('匿名自主来稿可直接拆信，续篇沿用原作者和匿名设置',async()=>{
    await DB.saveCharacter(people[0] as CharacterProfile);
    const work=await createPenWork({mode:'auto',anonymous:true,title,body,authorId:'a'});
    await render(work);
    await press('直接揭晓');
    expect(generate).not.toHaveBeenCalled();
    generate.mockResolvedValueOnce(null);
    await press('接着写');
    expect(generate.mock.calls[0][0]).toMatchObject({char:people[0],mode:'auto',previous:body,anonymous:true});
    expect((await read(work.id)).body).toBe(body);
    expect(host.textContent).toContain('原稿已保留');
});

it('小剧场保留原指令与出场人，续写追加到稿件，复制和导出只有作品内容',async()=>{
    const work=await createPenWork({mode:'theater',title,body,castId:'c',words:7000,truncated:true,
        context:'旧故事',instruction:'独立的番外'});
    const next='风把邮票吹到了她的脚边。';
    generate.mockResolvedValueOnce({title:'新标题',body:next});
    await render(work);
    await press('续写番外');
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][0]).toMatchObject({char:people[2],mode:'theater',previous:body,words:7000,
        context:'旧故事',instruction:'独立的番外'});
    const written=await read(work.id);
    expect(written.body).toEqual(body+'\n\n'+next);
    expect(written.title).toBe(title);
    expect(written.authorId).toBeUndefined();
    expect(written.truncated).toBe(false);
    vi.stubGlobal('navigator',{clipboard:{writeText:copy}});
    await press('复制正文');expect(copy).toHaveBeenCalledWith(written.body);
    await press('存为 TXT');expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0][0]).toMatchObject({fileName:title+'.txt',preferDownloadOnWeb:true});
    expect(host.textContent).not.toMatch(/独立的番外|旧故事/);
    expect(await DB.getMessagesByCharId('c')).toEqual([]);
});

it('按读者逐人请求和持久化，部分失败后只补失败的那一位',async()=>{
    const work=await createPenWork({mode:'request',title,body,authorId:'a',instruction:'秘密指令'});
    await render(work);
    await press('邀请读者');
    const chooseReader=async(i:number)=>{await act(async()=>{host.querySelectorAll('fieldset button')[i].dispatchEvent(new MouseEvent('click',{bubbles:true}));});};
    expect(host.querySelector('fieldset')?.textContent).not.toContain('小满');
    await chooseReader(1);await chooseReader(0);
    expect(review).not.toHaveBeenCalled();
    review.mockResolvedValueOnce('好喜欢那封信！').mockRejectedValueOnce(Error('下次再读'));
    await press('请 2 位读者写短评');
    expect(review.mock.calls.map(([r])=>r.char.id)).toEqual(['c','b']);
    expect(JSON.stringify(review.mock.calls[1])).not.toMatch(/秘密指令|好喜欢那封信/);
    expect((await read(work.id)).comments.map(c=>c.charId)).toEqual(['c']);
    expect(host.textContent).toContain('小川 · 下次再读');
    review.mockResolvedValueOnce('蓝色信封很漂亮。');
    await press('请 1 位读者写短评');
    expect((await read(work.id)).comments.map(c=>c.charId)).toEqual(['c','b']);
    expect(host.textContent).toContain('蓝色信封很漂亮');
    expect(await DB.getMessagesByCharId('b')).toEqual([]);
});

it('共创手稿只读，评论不改原稿，不附带讨论或章节摘要',async()=>{
    const now=Date.now(),book:NovelBook={title,id:'old',summary:'',createdAt:now,lastActiveAt:now,
        coverStyle:'',worldSetting:'',collaboratorIds:[],protagonists:[],segments:[
            {id:'one',authorId:'b',type:'discussion',timestamp:now,content:'不同意'},
            {id:'two',authorId:'b',type:'story',timestamp:now,content:body},
            {id:'three',authorId:'b',type:'story',timestamp:now,content:'章节总结',focus:'chapter_summary'},
        ]};
    await DB.saveNovel(book);
    const old=async()=>(await listPenWorks([book])).find(w=>w.id===book.id)!;
    await render(await old());
    expect(host.textContent).not.toMatch(/不同意|章节总结|编辑|删除作品|接着写|存为 TXT/);
    await press('邀请读者');
    await act(async()=>{host.querySelector<HTMLButtonElement>('fieldset button')!.click();});
    review.mockResolvedValueOnce('不错');
    await press('请 1 位读者写短评');
    expect(review.mock.calls[0][0].body).toEqual(body);
    expect((await old()).comments[0].text).toBe('不错');
    expect((await DB.getAllNovels()).find(b=>b.id===book.id)).toEqual(book);
    await DB.deleteNovel(book.id);
});

it('无独立线路只打开设置，取消和切换稿件会丢弃晚到的响应',async()=>{
    const first=await createPenWork({mode:'theater',title,body});
    const second=await createPenWork({mode:'parallel',title:'别的故事',body:'另一页',authorId:'b'});
    ready.mockImplementation(()=>{throw Error('没有方案');});
    await render(first);await press('续写番外');
    expect(settings).toHaveBeenCalledTimes(1);
    expect(generate).not.toHaveBeenCalled();
    ready.mockReturnValue({});
    for(const cancel of [true,false]){
        let finish!:(payload:unknown)=>void;
        generate.mockImplementationOnce(()=>new Promise(done=>{finish=done;}));
        await render(first);await press('续写番外');
        const params=generate.mock.calls.at(-1)![0];
        if(cancel)await act(async()=>{expect(handleLocalBack()).toBe(true);});
        else await render(second);
        expect(params.signal.aborted).toBe(true);
        await act(async()=>{finish({body:'晚到了'});await waitForDB();});
    }
    expect((await read(first.id)).body).toBe(body);
    expect(host.textContent).toContain('另一页');
    expect(host.textContent).not.toContain('晚到了');
});

it('读者逐人独立读稿，取消后不发送下一份，也不接收迟到的回信',async()=>{
    const work=await createPenWork({mode:'theater',title,body,castId:'a'});
    await render(work);await press('邀请读者');
    const readers=host.querySelectorAll<HTMLButtonElement>('.pr-guests button');
    expect(readers).toHaveLength(3);
    await act(async()=>{readers[0].click();});
    await act(async()=>{readers[1].click();});
    let finish!:(text:string)=>void;
    review.mockImplementationOnce(()=>new Promise(done=>{finish=done;}));
    await press('请 2 位读者写短评');
    await press('取消');
    expect(review.mock.calls[0][0].signal.aborted).toBe(true);
    await act(async()=>{finish('迟到的短评');await waitForDB();});
    expect(review).toHaveBeenCalledTimes(1);
    expect((await read(work.id)).comments).toEqual([]);
    expect(host.textContent).not.toContain('迟到的短评');
});

it('稿件在别处被修改后，旧续写不能覆盖新正文',async()=>{
    const work=await createPenWork({mode:'theater',title,body});
    await render(work);await updatePenWork(work,{body:'改稿'});
    generate.mockResolvedValueOnce({body:'旧续写'});
    await press('续写番外');
    expect((await read(work.id)).body).toBe('改稿');
    expect(host.textContent).toContain('稿件已变动');
});
