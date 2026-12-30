// @vitest-environment jsdom
import React, {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {CharacterProfile, StudyCourse} from '../types';
import {DB} from './db';
import StudyPractice from '../components/study/StudyPractice';
import {
    changeQuiz, editStudyNote, gradeQuiz, listStudyNotes, listStudyQuizzes, newQuiz,
    quizInput, saveStudyNote, shareStudyScore, showAnswer, type QuestionType,
} from './studyPractice';

const {request,ready,toast}=vi.hoisted(()=>({request:vi.fn(),ready:vi.fn(),toast:vi.fn()}));
vi.mock('./studyApi',()=>({useStudyRequest:()=>({request,ready})}));
vi.mock('../context/OSContext',()=>({useOS:()=>({addToast:toast})}));
const a={id:'study-a',name:'小白'} as CharacterProfile;
const b={id:'study-b',name:'小树'} as CharacterProfile;
const questions=[
    {type:'choice',stem:'选出猫的读音',options:['A. いぬ','B. ねこ','C. もり','D. はな'],answer:'b',explanation:'ねこ 是猫。'},
    {type:'true_false',stem:'犬是狗。',answer:true,explanation:'いぬ 指狗。'},
    {type:'fill_blank',stem:'花的假名是___',answer:'はな',explanation:'はな 也可以表示鼻子。'},
];
const types:QuestionType[]=['choice','true_false','fill_blank'];
const raw=JSON.stringify({questions});
const course:StudyCourse={
    id:'study-course',charId:a.id,title:'日语',rawText:'上节内容本节内容下节内容',currentChapterIndex:0,
    chapters:[{id:'intro',title:'词汇',summary:'基础',isCompleted:false,difficulty:'easy',rawContentRange:{start:4,end:8}}],
    createdAt:Date.now(),coverStyle:'',totalProgress:0,
};
const make=()=>newQuiz(raw,course,a.id,types,3);
const cleared=async()=>{
    for (const q of await DB.getAllQuizzes())await DB.deleteQuiz(q.id);
    for (const p of [a,b])await DB.deleteAsset('study:notes:'+p.id);
};
let host:HTMLDivElement,root:Root;
beforeEach(async()=>{
    vi.clearAllMocks();ready.mockReturnValue(true);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
    host=document.createElement('div');
    document.body.appendChild(host);root=createRoot(host);
    await cleared();
    await DB.saveCourse(course);
});
afterEach(async()=>{
    await act(async()=>root.unmount());
    host.remove();vi.unstubAllGlobals();
});

it('出题只读本角色当章，坏题和残卷不保存',()=>{
    const input=quizInput(course,a.id,types,3);
    expect(input.data).toContain('本节内容');
    expect(input.data).not.toMatch(/下节|上节/);
    expect(()=>quizInput(course,b.id,types,3)).toThrow('选择');
    expect(()=>newQuiz(raw,course,a.id,types,8)).toThrow('数量');
    expect(()=>newQuiz(raw,course,a.id,['choice'],3)).toThrow('题');
    expect(()=>newQuiz(raw.replace('"b"','"F"'),course,a.id,types,3)).toThrow('题');
});

it('本地判题兼容带序号选项、布尔值和日语全角，不误把空题标正确',()=>{
    const paper=make();
    const graded=gradeQuiz({...paper,questions:paper.questions.map((q,i)=>({...q,userAnswer:['Ｂ','true',' はな '][i]}))});
    expect(graded.score).toBe(3);
    expect(showAnswer(graded.questions[0])).toBe('B · ねこ');
    expect(showAnswer(graded.questions[1])).toBe('正确');
    expect(gradeQuiz(paper).score).toBe(0);
    expect(gradeQuiz(graded)).toBe(graded);
    expect(request).not.toHaveBeenCalled();
});

it('并发收藏不重复、不串人，随后复习和掌握状态落盘',async()=>{
    const note={charId:a.id,kind:'word' as const,title:'空',content:'そら'};
    await Promise.all([saveStudyNote(note),saveStudyNote(note),saveStudyNote({...note,kind:'point'})]);
    const list=await listStudyNotes(a.id);
    expect(list).toHaveLength(2);
    expect(await listStudyNotes(b.id)).toEqual([]);
    await expect(editStudyNote(b.id,list[0].id,null)).rejects.toThrow();
    await editStudyNote(a.id,list[0].id,{later:true,mastery:2});
    expect((await listStudyNotes(a.id))[0]).toMatchObject({later:true,mastery:2});
    expect(await editStudyNote(a.id,list[0].id,null)).toHaveLength(1);
});

it('旧卷只允许一人认领，不可跨角色分享、写入或复活被删试卷',async()=>{
    const quiz=make();
    await DB.saveQuiz({...quiz,charId:undefined});
    const list=await listStudyQuizzes(a.id);
    expect(list.own).toHaveLength(0);
    expect(list.legacy).toHaveLength(1);
    await changeQuiz(a.id,quiz.id,q=>q,true);
    await expect(changeQuiz(b.id,quiz.id,q=>q,true)).rejects.toThrow();
    await expect(shareStudyScore(a.id,quiz.id)).rejects.toThrow();
    await changeQuiz(a.id,quiz.id,gradeQuiz);
    await expect(shareStudyScore(b.id,quiz.id)).rejects.toThrow();
    expect((await listStudyQuizzes(b.id)).own).toHaveLength(0);
    await changeQuiz(a.id,quiz.id,()=>null);
    await expect(changeQuiz(a.id,quiz.id,q=>({...q,aiReview:'晚到'}))).rejects.toThrow();
    expect(await DB.getAllQuizzes()).toHaveLength(0);
});

const pause=async()=>{await new Promise(r=>setTimeout(r,22));};
const render=async(char=a,input?:StudyCourse)=>{
    const consumed=vi.fn(),settings=vi.fn(),changed=vi.fn(),nested=vi.fn();
    await act(async()=>{root.render(React.createElement(StudyPractice,{char,course:input,consumed,settings,changed,nested}));});
    await act(pause);
    return {consumed,settings,changed,nested};
};
const click=async(text:string)=>{
    const buttons=[...host.querySelectorAll('button')].filter(btn=>btn.textContent?.trim().startsWith(text));
    expect(buttons[0],text+' '+host.textContent?.slice(0,180)).toBeDefined();
    await act(async()=>{buttons[0].click();await pause();});
};
const type=async(selector:string,value:string)=>{
    const el=host.querySelector(selector)!;
    await act(async()=>{
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')!.set!.call(el,value);
        el.dispatchEvent(new Event('input',{bubbles:true}));await pause();
    });
};

it('课堂入口只打开设置，题型和题量可调，离线交卷与错题复习零请求，成绩需手动分享',async()=>{
    request.mockResolvedValueOnce(raw);
    const start=(await DB.getMessagesByCharId(a.id)).length;
    const {consumed,nested}=await render(a,course);
    expect(consumed).toHaveBeenCalledOnce();
    expect(nested).toHaveBeenCalledWith(true);
    expect(request).not.toHaveBeenCalled();
    await type('input[type=range]','3');
    await click('开始出题');
    await click('B · ねこ');
    await click('下一题');
    await click('错误');
    await click('下一题');
    await type('input[aria-label=填空答案]','はな');
    await click('交卷');
    await click('交卷，只看分数');
    const [q]=await DB.getAllQuizzes();
    expect(q).toMatchObject({score:2,status:'graded',charId:a.id});
    expect((await DB.getMessagesByCharId(a.id)).length).toBe(start);
    await click('分享成绩到私聊');
    const history=await DB.getMessagesByCharId(a.id);
    expect(history.at(-1)).toMatchObject({role:'user',type:'score_card',metadata:{scoreCard:{type:'quiz_card',score:2}}});
    expect(history.at(-1)?.content).not.toContain('はな');
    await click('练习册');
    await click('错题本');
    await click('开始复习');
    expect(host.textContent).toContain('犬是狗。');
    await click('稍后复习');
    await click('翻开看看');
    await click('已掌握');
    await click('稍后复习');
    expect(host.textContent).toContain('已掌握');
    expect(request).toHaveBeenCalledTimes(1);
    await render(b);
    expect(host.textContent).not.toContain('词汇');
});

it('点评失败保留分数，可再点一次。追问独立落盘，无方案不调用主模型',async()=>{
    const quiz=make();
    await DB.saveQuiz(quiz);
    const {settings}=await render();
    await click('词汇');
    await click('交卷');
    request.mockRejectedValueOnce(new Error('暂时无响应'));
    await click('交卷并请 TA 点评');
    expect(host.textContent).toContain('暂时无响应');
    expect((await DB.getAllQuizzes())[0].status).toBe('graded');
    request.mockResolvedValueOnce('先复习一下。');
    await click('请 TA 点评');
    expect(host.textContent).toContain('先复习一下。');
    await type('textarea','能用假名再讲一遍吗？');
    ready.mockReturnValue(false);
    await click('追问');
    expect(settings).toHaveBeenCalledTimes(1);
    request.mockResolvedValueOnce('ねこ');
    ready.mockReturnValue(true);
    await click('追问');
    expect(request).toHaveBeenCalledTimes(3);
    expect((await DB.getAllQuizzes())[0].questions[0].notes).toMatchObject([{answer:'ねこ'}]);
});

it('另一窗口保存的答案不会被已打开的试卷覆盖',async()=>{
    const quiz=make();
    await DB.saveQuiz(quiz);
    await render();
    await click('词汇');
    await changeQuiz(a.id,quiz.id,q=>({...q,questions:q.questions.map((item,i)=>i?item:{...item,userAnswer:'B'})}));
    await click('交卷');
    await click('交卷并请 TA 点评');
    expect(host.textContent).toContain('答案和已存记录不同');
    const [current]=await DB.getAllQuizzes();
    expect(current.status).toBe('in_progress');
    expect(current.questions[0].userAnswer).toBe('B');
    expect(request).not.toHaveBeenCalled();
});
