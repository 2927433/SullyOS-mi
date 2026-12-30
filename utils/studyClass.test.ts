// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {CharacterProfile} from '../types';
import {DB} from './db';
import {listStudyNotes} from './studyPractice';
import {makeCourse,presetKey} from './studyCourses';
import StudyClass from '../components/study/StudyClass';

const api=vi.hoisted(()=>({request:vi.fn(),ready:vi.fn(),remember:vi.fn(),practice:vi.fn()}));
vi.mock('./studyApi',()=>({useStudyRequest:()=>api}));
vi.mock('./studyJournal',()=>({rememberLesson:api.remember}));
vi.mock('./analytics',()=>({trackEvent:vi.fn()}));
vi.mock('./pdfText',()=>({
    isPdfFile:()=>true,
    extractPdfText:async()=>({text:'第一课 出发\n在车站买火车票。\n第二课 到达\n到达以后如何问路？',pageCount:2,extractedPages:2}),
}));

let root:Root,host:HTMLDivElement;
beforeEach(async()=>{
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
    vi.stubGlobal('requestAnimationFrame',(cb:FrameRequestCallback)=>cb(0));
    vi.resetAllMocks();
    api.ready.mockReturnValue(true);
    host=document.createElement('div');
    root=createRoot(host);
    document.body.append(host);
});
afterEach(async()=>{
    await act(async()=>root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    localStorage.clear();
    for(const c of await DB.getAllCourses())await DB.deleteCourse(c.id);
});
const el=(sel:string)=>host.querySelector<HTMLElement>(sel)!;
async function settle(){
    await act(async()=>{
        for(let i=0;i<3;i++)await DB.getAllCourses();
    });
}
async function render(id:string,openId?:string,together?:boolean){
    await act(async()=>root.render(React.createElement(StudyClass,{
        key:id,char:{id,name:'同学'+id} as CharacterProfile,openId,together,consumed:vi.fn(),
        changed:vi.fn(),settings:vi.fn(),practice:api.practice,
    })));
    await settle();
}
async function click(label:string){
    const btn=label.startsWith('.')||label.startsWith('[')?el(label):
        Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.trim()===label);
    expect(btn,'找不到 '+label+'，当前显示 '+host.textContent).toBeTruthy();
    await act(async()=>btn!.click());
    await settle();
}
async function fill(label:string,value:string){
    const field=el('[aria-label="'+label+'"]');
    await act(async()=>{
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(field,value);
        field.dispatchEvent(new Event('input',{bubbles:true}));
    });
}

it('碎片课、问答、收藏和完成分开操作，换角色或离线复习不另发请求',async()=>{
    api.request.mockResolvedValueOnce('## 初次见面\n**おはよう**\n[[STUDY:{"progress":22,"note":"短音和长音听得更清楚了"}]]')
        .mockResolvedValueOnce('好的，试试敬语。');
    await render('one');
    await click('碎片学习');
    await fill('学习主题','打招呼');
    await click('.oc-together');
    await click('开始一起学');
    expect(api.request).toHaveBeenCalledTimes(1);
    expect(el('.oc-text strong').textContent).toBe('おはよう');
    expect(host.textContent).not.toContain('STUDY');
    expect(el('.oc-tracks').textContent).toContain('同学one · 22%');
    await fill('课堂提问','能对老师说吗？');
    await click('[aria-label="发送课堂提问"]');
    expect(el('.oc-own').textContent).toContain('能对老师说吗？');
    await click('摘知识点');
    await click('收进练习册');
    expect((await listStudyNotes('one'))[0].content).toContain('おはよう');
    expect(await listStudyNotes('two')).toHaveLength(0);
    await click('刷题');
    expect(api.practice).toHaveBeenCalledOnce();
    await click('学完这一课');
    expect(api.remember).toHaveBeenCalledOnce();
    const [c]=await DB.getAllCourses();
    expect(c.totalProgress).toBe(100);
    expect(c.partnerProgress).toBe(22);
    await render('two',c.id);
    expect(host.textContent).not.toContain('打招呼');
    expect(el('[role="alert"]').textContent).toContain('不在当前角色');
    api.ready.mockReturnValue(false);
    await render('one',c.id);
    expect(host.textContent).toContain('试试敬语');
    expect(host.textContent).toContain('おはよう');
    expect(api.request).toHaveBeenCalledTimes(2);
});

it('导入 PDF、复用旧预设、按需逐章学，重讲失败不覆盖旧讲义',async()=>{
    localStorage.setItem(presetKey,JSON.stringify([{id:'old',name:'我的预设',prompt:'少用术语'}]));
    api.request.mockResolvedValueOnce('{"chapters":[{"title":"出发","start":1},{"title":"到达","start":2}]}')
        .mockResolvedValueOnce('第一课的讲义').mockRejectedValueOnce(new Error('暂时没有回应')).mockResolvedValueOnce('第二课的讲义');
    await render('three',undefined,true);
    await click('教材学习');
    const file=el('input[type=file]');
    await act(async()=>{
        Object.defineProperty(file,'files',{value:[{name:'旅行.pdf',arrayBuffer:async()=>new ArrayBuffer(1)}]});
        file.dispatchEvent(new Event('change',{bubbles:true}));
    });
    await vi.waitFor(async()=>{await settle();expect(host.textContent).toContain('已读取 2 页');});
    await click('我的预设');
    await click('生成课程目录');
    expect(api.request).toHaveBeenCalledOnce();
    await click('开始本课');
    expect(api.request.mock.calls[1][0].data).toContain('少用术语');
    expect(api.request.mock.calls[1][0].data).not.toContain('问路');
    await click('重讲');
    await click('确认重讲');
    expect(host.textContent).toContain('暂时没有回应');
    expect(host.textContent).toContain('第一课的讲义');
    await click('学完这一课');
    expect(api.request).toHaveBeenCalledTimes(3);
    expect(host.textContent).toContain('到达');
    await click('开始本课');
    expect(api.request.mock.calls[3][0].data).toContain('问路');
    expect(api.request.mock.calls[3][0].data).not.toContain('买火车票');
    expect(host.textContent).toContain('第二课的讲义');
});

it('明确选择才迁移旧课，移入后其他角色没有入口',async()=>{
    const old=makeCourse({mode:'quick',title:'旧课',charId:'a',rawText:'',preference:'',together:false});
    old.chapters[0].content='已保存的课文';
    delete old.charId;delete old.mode;
    await DB.saveCourse(old);
    await render('older');
    await click('.oc-book-open');
    expect((await DB.getAllCourses())[0].charId).toBeUndefined();
    await click('移入书架');
    expect(host.textContent).toContain('已保存的课文');
    expect((await DB.getAllCourses())[0].charId).toBe('older');
    await render('other');
    expect(host.textContent).not.toContain('旧课');
    expect(api.request).not.toHaveBeenCalled();
});

it('切换角色时取消未完成的讲课，迟来的回复不保存',async()=>{
    let resolve!:(s:string)=>void;
    api.request.mockReturnValueOnce(new Promise<string>(r=>{resolve=r;}));
    await render('before');
    await click('自由答疑');
    await fill('学习主题','连续的促音怎么发音');
    await click('开始学习');
    const signal=api.request.mock.calls[0][0].signal;
    await render('after');
    expect(signal.aborted).toBe(true);
    resolve('刚才提到的促音…');
    await settle();
    expect(await DB.getAllCourses()).toHaveLength(0);
    expect(host.textContent).not.toContain('促音');
});
