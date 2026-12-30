import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, BookmarkSimple, BookOpen, CaretRight, Check, CheckCircle, Clock, FileText, PencilSimple, Plus, Star, Trash, XCircle} from '@phosphor-icons/react';
import type {CharacterProfile, StudyCourse} from '../../types';
import {useOS} from '../../context/OSContext';
import {useLocalBackHandler} from '../../hooks/useLocalBackHandler';
import {DB} from '../../utils/db';
import {trackEvent} from '../../utils/analytics';
import {useStudyRequest} from '../../utils/studyApi';
import {
    changeQuiz, editStudyNote, gradeQuiz, levels, listStudyNotes, listStudyQuizzes, newQuiz, optionsOf,
    questionFacts, questionTypes, quizInput, saveStudyNote, shareStudyScore, showAnswer,
    type Progress, type QuestionType, type StudyNote, type StudyQuestion, type StudyQuiz,
} from '../../utils/studyPractice';
import StudyText from './StudyText';
import './studyPractice.css';

type Props={
    char:CharacterProfile; course?:StudyCourse; consumed:()=>void; settings:()=>void;
    changed:()=>void; nested?:(open:boolean)=>void;
};
type Shelf='paper'|'wrong'|'word'|'point'|'later';
type Panel='shelf'|'setup'|'paper'|'review'|'write';
type Card=Progress & {key:string;title:string;content:string;caption:string;note?:StudyNote;quiz?:StudyQuiz;question?:StudyQuestion};
const kinds=Object.keys(questionTypes) as QuestionType[];
const sections:Record<Shelf,string>={paper:'试卷',wrong:'错题本',word:'生词本',point:'知识点',later:'稍后复习'};
const date=(t:number)=>new Date(t).toLocaleDateString('zh-CN');
const message=(e:unknown)=>e instanceof Error ? e.message : '没有保存成功，请再试一次。';

export default function StudyPractice(props:Props) {
    return <Practice key={props.char.id} {...props}/>;
}

function Practice({char,course,consumed,settings,changed,nested}:Props){
    const {request,ready}=useStudyRequest();
    const {addToast}=useOS();
    const [quizzes,setQuizzes]=useState<StudyQuiz[]>([]);
    const [legacy,setLegacy]=useState<StudyQuiz[]>([]);
    const [notes,setNotes]=useState<StudyNote[]>([]);
    const [courses,setCourses]=useState<StudyCourse[]>([]);
    const [started,setStarted]=useState(false);
    const [shelf,setShelf]=useState<Shelf>('paper');
    const [panel,setPanel]=useState<Panel>('shelf');
    const [courseId,setCourseId]=useState('');
    const [chapter,setChapter]=useState(0);
    const [types,setTypes]=useState<QuestionType[]>(kinds);
    const [count,setCount]=useState(8);
    const [paperId,setPaperId]=useState('');
    const [pos,setPos]=useState(0);
    const [follow,setFollow]=useState('');
    const [busy,setBusy]=useState('');
    const [error,setError]=useState('');
    const [confirm,setConfirm]=useState('');
    const [front,setFront]=useState('');
    const [back,setBack]=useState('');
    const [flip,setFlip]=useState(false);
    const [limit,setLimit]=useState(16);
    const [shared,setShared]=useState('');
    const active=useRef<AbortController>();
    const alive=useRef(true);
    const answers=useRef(Promise.resolve());
    const region=useRef<HTMLDivElement>(null);
    const nestedRef=useRef(nested);
    nestedRef.current=nested;
    const quiz=quizzes.find(q=>q.id===paperId);
    const question=quiz?.questions[pos];
    const source=courses.find(c=>c.id===courseId);
    const released=quiz?.status==='graded';
    const graded=quizzes.filter(q=>q.status==='graded');
    const wrong=graded.flatMap(q=>q.questions.filter(item=>!item.isCorrect).map((item):Card=>({
        key:q.id+':'+item.id,title:item.stem,caption:q.chapterTitle,
        content:'参考答案　'+showAnswer(item)+(item.explanation?'\n'+item.explanation:''),
        mastery:item.mastery,later:item.later,quiz:q,question:item
    })));
    const saved=notes.map((note):Card=>({...note,note,caption:sections[note.kind],key:note.id}));
    const cards=shelf==='wrong'?wrong:shelf==='later'?[...saved,...wrong].filter(item=>item.later):saved.filter(n=>n.note?.kind===shelf);
    const card=cards[pos];
    const labels={shelf:'练习册',setup:'出一份练习',paper:released?'试卷回顾':'答题中',review:sections[shelf],write:shelf==='word'?'记个生词':'记个知识点'};

    useEffect(()=>{
        alive.current=true;
        let ignore=false;
        void Promise.all([listStudyQuizzes(char.id),listStudyNotes(char.id),DB.getAllCourses()])
            .then(([all,items,list])=>{
                if(ignore)return;
                setQuizzes(all.own);setLegacy(all.legacy);setNotes(items);
                setCourses(list.filter(c=>c.charId===char.id && c.chapters.length)
                    .sort((a,b)=>(b.updatedAt||b.createdAt)-(a.updatedAt||a.createdAt)));
                setStarted(true);
            }).catch(e=>{if(!ignore)setError(message(e));});
        return ()=>{ignore=true;alive.current=false;active.current?.abort();};
    },[char.id]);
    useEffect(()=>{
        if(!course || !started)return;
        if(course.charId===char.id)setup(course);
        consumed();
    },[course,started]);
    useEffect(()=>{nestedRef.current?.(panel!=='shelf');},[panel]);
    useEffect(()=>()=>nestedRef.current?.(false),[]);
    useLayoutEffect(()=>{
        const parent=region.current?.closest('.ot-main');
        if(parent)parent.scrollTop=0;
    },[panel,pos,shelf]);
    function open(next:Panel,index=0){
        setPanel(next);setPos(index);setError('');setConfirm('');setFollow('');setFlip(false);
    }
    function close(){
        if(active.current){active.current.abort();return true;}
        if(confirm){setConfirm('');return true;}
        if(panel==='shelf')return false;
        open('shelf');return true;
    }
    useLocalBackHandler(close,35,panel!=='shelf' || !!confirm || !!busy);
    function choose(next:Shelf){
        setShelf(next);setLimit(16);open('shelf');
    }
    function setup(next:StudyCourse){
        setCourseId(next.id);setChapter(next.currentChapterIndex);open('setup');
    }
    function openQuiz(q:StudyQuiz,index=0){
        setPaperId(q.id);setShelf('paper');open('paper',index);
    }
    function update(q:StudyQuiz){
        if(!alive.current)return;
        setQuizzes(list=>list.map(item=>item.id===q.id?q:item));
    }
    async function job(label:string,work:(signal:AbortSignal)=>Promise<void>){
        if(active.current)return;
        const ctl=new AbortController();
        active.current=ctl;setBusy(label);setError('');
        try{await work(ctl.signal);}
        catch(e){if(alive.current&&!ctl.signal.aborted)setError(message(e));}
        finally{active.current=undefined;if(alive.current)setBusy('');}
    }
    async function generate(signal:AbortSignal){
        if(!source || !ready('tutor')){settings();return;}
        const actual={...source,currentChapterIndex:chapter};
        const input=quizInput(actual,char.id,types,count);
        trackEvent('开始刷题',{types:[...types].sort().join('+')});
        const result=await request({char,kind:'tutor',...input,maxTokens:Math.min(8000,900+count*450),signal});
        if(signal.aborted)return;
        const item=newQuiz(result,actual,char.id,types,count);
        await DB.saveQuiz(item);
        if(alive.current){setQuizzes(list=>[item,...list]);openQuiz(item);changed();}
    }
    function answer(value:string){
        if(!quiz || !question || released || active.current)return;
        const apply=(q:StudyQuiz):StudyQuiz=>{
            if(q.status==='graded')return q;
            return {...q,questions:q.questions.map(item=>item.id===question.id?{...item,userAnswer:value}:item)};
        };
        update(apply(quiz));
        answers.current=answers.current.then(async()=>{
            const current=await changeQuiz(char.id,quiz.id,apply);
            if(current?.status==='graded')update(current);
        }).catch(()=>{if(alive.current)setError('答案还没保存，请检查本机空间。');});
    }
    async function submit(signal:AbortSignal,review:boolean){
        if(!quiz)return;
        if(review&&!ready('tutor')){settings();return;}
        await answers.current;
        if(signal.aborted)return;
        const result=await changeQuiz(char.id,quiz.id,q=>{
            if(q.status==='graded')return q;
            // All local keystrokes have settled. Do not overwrite another tab's answers.
            if(q.questions.some((item,i)=>item.userAnswer!==quiz.questions[i]?.userAnswer)){
                throw new Error('答案和已存记录不同，请检查保存情况，重新打开这份试卷再交卷。');
            }
            return gradeQuiz(q);
        });
        if(!result || !alive.current)return;
        update(result);setConfirm('');setPos(0);changed();
        if(!review || signal.aborted)return;
        trackEvent('交卷让老师批改');
        const text=await request({char,kind:'tutor',signal,maxTokens:1600,
            prompt:'按自己的口吻给这份练习写一小段具体点评。分数已按原题算好，不改分。举一个例子讲清容易混淆的地方，给出下一步练习建议。只写正文。',
            data:JSON.stringify({章节:result.chapterTitle,得分:result.score,总题数:result.totalQuestions,
                答卷:result.questions.map(q=>({...questionFacts(q),判定:q.isCorrect?'正确':'错误'}))}).slice(0,12000)});
        if(signal.aborted)return;
        const saved=await changeQuiz(char.id,result.id,q=>({...q,aiReview:text}));
        if(saved)update(saved);
    }
    async function ask(signal:AbortSignal){
        if(!quiz || !question || !released || !follow.trim())return;
        if(!ready('tutor')){settings();return;}
        trackEvent('对错题追问');
        const reply=await request({char,kind:'tutor',signal,maxTokens:1800,
            prompt:'结合本题和对方的疑问，讲清原理并举一个贴近生活的例子。若参考答案有误请指出。只写答复。',
            data:JSON.stringify({...questionFacts(question),之前的问答:question.notes?.slice(-2),提问:follow.trim()})});
        if(signal.aborted)return;
        const note={question:follow.trim(),answer:reply,timestamp:Date.now()};
        const next=await changeQuiz(char.id,quiz.id,q=>({...q,questions:q.questions.map(item=>
            item.id===question.id?{...item,notes:[...(item.notes||[]),note]}:item)}));
        if(next)update(next);
        setFollow('');
    }
    async function remove(){
        if(!quiz)return;
        await answers.current;
        await changeQuiz(char.id,quiz.id,()=>null);
        trackEvent('删除一份试卷');
        setQuizzes(list=>list.filter(q=>q.id!==quiz.id));open('shelf');changed();
    }
    async function claim(item:StudyQuiz){
        const own=await changeQuiz(char.id,item.id,q=>q,true);
        if(!own)return;
        setLegacy(list=>list.filter(q=>q.id!==item.id));setQuizzes(list=>[own,...list]);
        openQuiz(own);changed();
    }
    async function addNote(){
        await saveStudyNote({charId:char.id,kind:shelf==='word'?'word':'point',title:front,content:back});
        setNotes(await listStudyNotes(char.id));open('shelf');changed();
    }
    async function progress(item:Card,patch:Progress|null,advance=false){
        if(item.note)setNotes(await editStudyNote(char.id,item.note.id,patch));
        else if(item.quiz && patch){
            const next=await changeQuiz(char.id,item.quiz.id,q=>({...q,questions:q.questions.map(it=>
                it.id===item.question?.id?{...it,...patch}:it)}));
            if(next)update(next);
        }
        if(!patch || (shelf==='later' && patch.later===false))open('shelf');
        else if(advance)open(pos+1<cards.length?'review':'shelf',pos+1<cards.length?pos+1:0);
        changed();
    }
    function pager(length:number){
        const unit=panel==='review'?'张':'题';
        return <div className="ot-row sp-pager">
            <button type="button" disabled={!pos||!!busy} onClick={()=>open(panel,pos-1)}><ArrowLeft size={17}/>上一{unit}</button>
            <small>{pos+1} / {length}</small>
            <button type="button" disabled={pos+1>=length||!!busy} onClick={()=>open(panel,pos+1)}>下一{unit}<ArrowRight size={17}/></button>
        </div>;
    }
    function laterButton(item:Card){
        return <button type="button" className="ot-soft" disabled={!!busy} aria-pressed={!!item.later}
            onClick={()=>job('收好卡片',()=>progress(item,{later:!item.later}))}>
            <Clock size={16} weight={item.later?'fill':'regular'}/>{item.later?'移出稍后复习':'稍后复习'}</button>;
    }
    function deletion(fn:()=>Promise<void>){
        return confirm==='remove'?<div className="ot-card ot-stack">
            <b>{panel==='paper'?'删掉整份试卷和关联错题？':'从收藏中删除这张卡片？'}</b>
            <div className="ot-row"><button type="button" className="ot-soft" onClick={()=>setConfirm('')}>先留着</button>
                <button type="button" className="ot-soft sp-danger" onClick={()=>job('删除中',fn)}>确认删除</button></div>
        </div>:<button type="button" className="sp-link sp-danger" onClick={()=>setConfirm('remove')}>
            <Trash size={15}/>{panel==='paper'?'删除试卷':'移除收藏'}</button>;
    }

    const counts:Record<Shelf,number>={paper:quizzes.length,wrong:wrong.length,
        word:notes.filter(n=>n.kind==='word').length,point:notes.filter(n=>n.kind==='point').length,
        later:wrong.filter(n=>n.later).length+notes.filter(n=>n.later).length};
    const completed=quiz?.questions.filter(q=>q.userAnswer?.trim()).length||0;
    const scoredCards=cards.filter(item=>item.mastery===2).length;
    return <div className="sp-book ot-stack" ref={region}>
        {panel!=='shelf'&&<div className="ot-row">
            <button type="button" className="sp-back" onClick={close}><ArrowLeft size={17}/>练习册</button>
            <strong className="ot-grow">{labels[panel]}</strong>
        </div>}
        {busy&&<div className="ot-row sp-status" role="status">
            <span className="ot-grow">{busy}…</span>
            {['正在出题','正在点评','正在回答'].includes(busy)&&<button type="button" className="sp-link" onClick={()=>active.current?.abort()}>取消</button>}
        </div>}
        {error&&<div className="sp-status sp-danger" role="alert">{error}</div>}
        <fieldset className="ot-stack" disabled={!!busy}>
            {panel==='shelf'&&started&&<>
                <div className="ot-row">
                    <h2 className="ot-heading ot-grow">我的练习册</h2>
                    {(shelf==='point'||shelf==='word')&&<button type="button" className="ot-soft" onClick={()=>{setFront('');setBack('');open('write');}}>
                        <Plus size={16}/>{shelf==='word'?'记个生词':'记个知识点'}</button>}
                    {shelf==='paper'&&courses.length>0&&<button type="button" className="ot-soft" onClick={()=>setup(courses[0])}><PencilSimple size={16}/>刷题</button>}
                </div>
                <div className="sp-tabs">
                    {(Object.keys(sections) as Shelf[]).map(k=><button type="button" key={k}
                        onClick={()=>choose(k)} aria-pressed={shelf===k}>{sections[k]} <small>{counts[k]}</small></button>)}
                </div>
                {shelf==='paper'?<>
                    {!quizzes.length&&<section className="ot-card sp-empty">
                        <BookOpen size={34}/><b>留一页，做几道小练习</b>
                        <p>{courses.length?'点右上角「刷题」，挑一节学过的课吧。':'去私人课堂学一小节，再来这里刷题吧。'}</p>
                    </section>}
                    {quizzes.slice(0,limit).map(q=><button key={q.id} type="button" className="ot-card ot-row sp-item" onClick={()=>openQuiz(q)}>
                        <FileText size={24}/>
                        <span className="ot-grow"><b>{q.chapterTitle}</b><small>{q.courseTitle} · {date(q.createdAt)}</small></span>
                        <strong>{q.status==='graded'?q.score+' / '+q.totalQuestions:'继续答题'}</strong><CaretRight size={15}/>
                    </button>)}
                    {!!legacy.length&&<details className="ot-card sp-legacy">
                        <summary>以前的试卷 · {legacy.length}</summary>
                        <small>旧卷还没绑定角色。认领后只放在你和{char.name}的练习册里。</small>
                        {legacy.map(q=><div className="ot-row" key={q.id}>
                            <span className="ot-grow">{q.chapterTitle}<small>{q.courseTitle} · {date(q.createdAt)}</small></span>
                            {confirm===q.id?<><button type="button" className="sp-link" onClick={()=>setConfirm('')}>取消</button>
                                <button type="button" className="ot-soft" onClick={()=>job('收进练习册',()=>claim(q))}>确认收下</button></>:
                                <button type="button" className="ot-soft" onClick={()=>setConfirm(q.id)}>收下这份</button>}
                        </div>)}
                    </details>}
                </>:<>
                    {!cards.length?<section className="ot-card sp-empty">
                        <BookmarkSimple size={32}/>
                        <b>{shelf==='wrong'?'还没有错题':shelf==='later'?'稍后复习的卡片会留在这里':'还没有收藏'}</b>
                        <p>{shelf==='wrong'?'交卷后会自动整理答错的题目。':shelf==='later'?'翻到一张卡，点「稍后复习」就能收进来。':'可以在课堂上收藏，也可以自己记一张。'}</p>
                    </section>:<>
                        <div className="ot-row">
                            <small className="ot-grow">已掌握 {scoredCards} / {cards.length}</small>
                            <button type="button" className="ot-soft" onClick={()=>open('review',Math.max(0,cards.findIndex(item=>item.mastery!==2)))}>开始复习<ArrowRight size={15}/></button>
                        </div>
                        {cards.slice(0,limit).map((item,i)=><button type="button" key={item.key} className="ot-card ot-row sp-item" onClick={()=>open('review',i)}>
                            <span className="ot-grow"><b>{item.title}</b><small>{item.caption}</small></span>
                            {item.later&&<Clock size={16} weight="fill"/>}
                            <small>{item.mastery===undefined?'待复习':levels[item.mastery]}</small>
                            <CaretRight size={15}/>
                        </button>)}
                    </>}
                </>}
                {counts[shelf]>limit&&<button type="button" className="ot-soft" onClick={()=>setLimit(limit+16)}>往前翻</button>}
            </>}
            {panel==='write'&&<>
                <section className="ot-card ot-stack">
                    <label>{shelf==='word'?'单词或短句':'知识点'}<input maxLength={160} placeholder={shelf==='word'?'例えば、木漏れ日':'想记住的内容'}
                        value={front} onChange={e=>setFront(e.target.value)}/></label>
                    <label>{shelf==='word'?'读音和意思':'我的笔记'}<textarea rows={5} maxLength={8000} value={back} onChange={e=>setBack(e.target.value)}
                        placeholder={shelf==='word'?'こもれび · 从树叶间洒下来的阳光':'可以记下解释、用法或例子'}/></label>
                </section>
                <button type="button" className="ot-action" disabled={!front.trim()||!back.trim()} onClick={()=>job('保存中',addNote)}>收进{sections[shelf]}</button>
            </>}
            {panel==='review'&&card&&<>
                <div className="ot-card sp-flash">
                    <small>{card.caption} · {pos+1} / {cards.length}</small>
                    <h3>{card.title}</h3>
                    {card.question?.type==='choice'&&optionsOf(card.question).map(op=><p key={op.value}>{op.label}</p>)}
                    {flip&&<div className="sp-explain">
                        {card.question&&<small>你的答案　{showAnswer(card.question,card.question.userAnswer||'')}</small>}
                        <p>{card.content}</p>
                    </div>}
                    <button type="button" className="ot-soft" onClick={()=>setFlip(!flip)}>{flip?'收起答案':'翻开看看'}</button>
                </div>
                {flip&&<div className="sp-responses">
                    {levels.map((label,i)=><button type="button" key={label} aria-pressed={i===card.mastery}
                        onClick={()=>job('记录中',()=>progress(card,{mastery:i as 0|1|2},true))}>{label}</button>)}
                </div>}
                <div className="ot-row sp-wrap">
                    {laterButton(card)}
                    {card.quiz&&<button type="button" className="sp-link" onClick={()=>openQuiz(card.quiz!,card.quiz!.questions.findIndex(q=>q.id===card.question?.id))}>回原题追问</button>}
                </div>
                {pager(cards.length)}
                {card.note&&deletion(()=>progress(card,null))}
            </>}
            {panel==='setup'&&<>
                <div className="ot-card ot-stack">
                    <label>课程<select value={courseId} onChange={e=>{
                        const course=courses.find(c=>c.id===e.target.value);
                        if(course)setup(course);
                    }}>{courses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
                    <label>章节<select value={chapter} onChange={e=>setChapter(Number(e.target.value))}>
                        {source?.chapters.map((ch,i)=><option key={ch.id} value={i}>{ch.title}</option>)}
                    </select></label>
                    <div><b>题型</b>
                        <div className="sp-responses">{kinds.map(k=><button type="button" key={k} aria-pressed={types.includes(k)}
                            onClick={()=>setTypes(types.includes(k)?types.filter(t=>t!==k):[...types,k])}>
                            {types.includes(k)&&<Check size={14}/>}{questionTypes[k]}</button>)}</div>
                    </div>
                    <label>题目数量 · {count} 道<input type="range" min={3} max={15} value={count} onChange={e=>setCount(Number(e.target.value))}/></label>
                </div>
                <button type="button" className="ot-action" disabled={!types.length||!source}
                    onClick={()=>job('正在出题',generate)}>{ready('tutor')?'开始出题':'选择教学方案'}</button>
            </>}
            {panel==='paper'&&quiz&&question&&<>
                {released&&<section className="ot-card ot-stack sp-summary">
                    <div className="ot-row">
                        <span className="ot-grow"><small>{quiz.courseTitle} · {date(quiz.createdAt)}</small><b>{quiz.chapterTitle}</b></span>
                        <strong>{quiz.score}<small> / {quiz.totalQuestions}</small></strong>
                    </div>
                    {quiz.aiReview&&<div className="sp-explain ot-class"><small>{char.name} 的点评</small><StudyText text={quiz.aiReview}/></div>}
                    <div className="ot-row sp-wrap">
                        {!quiz.aiReview&&<button type="button" className="ot-soft" onClick={()=>job('正在点评',s=>submit(s,true))}>请 TA 点评</button>}
                        <button type="button" className="ot-soft" disabled={shared===quiz.id} onClick={()=>job('发送中',async()=>{
                            await shareStudyScore(char.id,quiz.id);setShared(quiz.id);addToast('已分享给'+char.name,'success');
                        })}>{shared===quiz.id?'成绩已分享':'分享成绩到私聊'}</button>
                    </div>
                </section>}
                {!released&&<div><b>{quiz.chapterTitle}</b><small>　已答 {completed} / {quiz.totalQuestions} · 自动保存</small></div>}
                <div className="sp-dots">
                    {quiz.questions.map((q,i)=><button key={q.id} type="button" aria-label={'第 '+(i+1)+' 题'}
                        aria-pressed={i===pos} onClick={()=>open('paper',i)}>
                        {released?(q.isCorrect?<CheckCircle weight="fill" size={14}/>:<XCircle className="sp-danger" weight="fill" size={14}/>):q.userAnswer?.trim()?<Check size={14}/>:null}
                        {i+1}
                    </button>)}
                </div>
                <article className="ot-card ot-stack">
                    <div className="ot-row">
                        <small className="ot-grow">第 {pos+1} 题 · {questionTypes[question.type]}</small>
                        {released&&<button type="button" className="sp-link" onClick={()=>job('收藏中',async()=>{
                            await saveStudyNote({charId:char.id,kind:'point',title:question.stem.slice(0,160),courseId:quiz.courseId,
                                content:[question.stem,'参考答案　'+showAnswer(question),question.explanation].filter(Boolean).join('\n')});
                            setNotes(await listStudyNotes(char.id));changed();addToast('已收进知识点','success');
                        })}><Star size={16}/>收藏知识点</button>}
                    </div>
                    <b className="sp-stem">{question.stem}</b>
                    {question.type==='fill_blank'?(!released&&<input aria-label="填空答案" value={question.userAnswer||''}
                        maxLength={500} placeholder="在这里写下答案" onChange={e=>answer(e.target.value)}/>):(
                        <div className="sp-answers">
                            {optionsOf(question).map(op=><button key={op.value} type="button" disabled={released}
                                aria-pressed={op.value===question.userAnswer} onClick={()=>answer(op.value)}>{op.label}</button>)}
                        </div>)}
                    {released&&<>
                        <div className="sp-explain">
                            <b className={question.isCorrect?'':'sp-danger'}>{question.isCorrect?'答对了':'再想想'}　{showAnswer(question,question.userAnswer||'')}</b>
                            {!question.isCorrect&&<p>参考答案　{showAnswer(question)}</p>}
                            {question.explanation&&<p>{question.explanation}</p>}
                        </div>
                        {!question.isCorrect&&laterButton(wrong.find(item=>item.quiz?.id===quiz.id&&item.question?.id===question.id)!)}
                        {question.notes?.map((n,i)=><div className="sp-explain ot-class" key={i}><b>{n.question}</b><StudyText text={n.answer}/></div>)}
                        <label>再问一句<textarea value={follow} rows={2} maxLength={600} onChange={e=>setFollow(e.target.value)}
                            placeholder="换个例子讲讲？"/></label>
                        <button type="button" className="ot-soft" disabled={!follow.trim()} onClick={()=>job('正在回答',ask)}>追问{char.name}</button>
                    </>}
                </article>
                {pager(quiz.questions.length)}
                {!released&&<div className="ot-stack">
                    {!!(quiz.totalQuestions-completed)&&<small>还剩 {quiz.totalQuestions-completed} 道题，交卷时会把未答题记入错题本。</small>}
                    {confirm==='submit'?<div className="ot-stack">
                        <button type="button" className="ot-action" onClick={()=>job('正在点评',s=>submit(s,true))}>
                            {ready('tutor')?'交卷并请 TA 点评':'选择教学方案'}</button>
                        <button type="button" className="ot-soft" onClick={()=>job('批改中',s=>submit(s,false))}>交卷，只看分数</button>
                    </div>:<button type="button" className="ot-action" onClick={()=>setConfirm('submit')}>交卷</button>}
                </div>}
                {deletion(remove)}
            </>}
        </fieldset>
    </div>;
}
