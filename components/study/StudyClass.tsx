import React,{useEffect,useRef,useState} from 'react';
import {ArrowsClockwise, BookmarkSimple, BookOpen, CaretRight, Check, CheckCircle, ChatsCircle, FilePdf, GraduationCap, ListBullets, NotePencil, PaperPlaneTilt, Plus, Sparkle, Trash, Users} from '@phosphor-icons/react';
import type {CharacterProfile, StudyCourse, StudyTutorPreset} from '../../types';
import {useLocalBackHandler} from '../../hooks/useLocalBackHandler';
import {DB} from '../../utils/db';
import {trackEvent} from '../../utils/analytics';
import {rememberLesson} from '../../utils/studyJournal';
import {useStudyRequest} from '../../utils/studyApi';
import {saveStudyNote} from '../../utils/studyPractice';
import {addLesson,completeLesson,getTeachingStyles,lessonModes,lessonRequest,makeCourse,outlineRequest,pdfIndex,presetKey,writeCourse,type LessonDraft,type StudyMode} from '../../utils/studyCourses';
import TokenImg from '../os/TokenImg';
import StudyText from './StudyText';
import './studyClass.css';

type Props={
    char:CharacterProfile;
    openId?:string;
    together?:boolean;
    consumed:()=>void;
    practice:(course:StudyCourse)=>void;
    settings:()=>void;
    changed:()=>void;
    nested?:(open:boolean)=>void;
};
const modes = Object.keys(lessonModes) as StudyMode[];
const symbols={quick:Sparkle,system:GraduationCap,scene:ChatsCircle,qa:NotePencil,pdf:FilePdf};
const emptyStyle:StudyTutorPreset={id:'',name:'',prompt:''};
const fresh=(charId:string,mode:StudyMode,together=false):LessonDraft=>({title:'',rawText:'',preference:'',mode,charId,together});
const newest=(courses:StudyCourse[])=>courses.sort((a,b)=>(b.updatedAt||b.createdAt)-(a.updatedAt||a.createdAt));
type Note={kind:'point'|'word'; title:string; content:string};
type Panel='shelf'|'create'|'class';

export default function StudyClass({char,openId,together,consumed,practice,settings,changed,nested}:Props){
    const {request,ready}=useStudyRequest();
    const [books,setBooks]=useState<StudyCourse[]>();
    const [page,setPage]=useState<Panel>('shelf');
    const [draft,setDraft]=useState(()=>fresh(char.id,'quick'));
    const [pdfInfo,setPdfInfo]=useState('');
    const [styles,setStyles]=useState(getTeachingStyles);
    const [style,setStyle]=useState<StudyTutorPreset>();
    const [activeId,setActiveId]=useState('');
    const [question,setQuestion]=useState('');
    const [note,setNote]=useState<Note>();
    const [status,setStatus]=useState('');
    const [error,setError]=useState('');
    const [notice,setNotice]=useState('');
    const [removing,setRemoving]=useState('');
    const [oldId,setOldId]=useState('');
    const [menu,setMenu]=useState(false);
    const [redo,setRedo]=useState(false);
    const container=useRef<HTMLDivElement>(null);
    const file=useRef<HTMLInputElement>(null);
    const questionBox=useRef<HTMLDivElement>(null);
    const running=useRef<AbortController>();
    const mounted=useRef(false);
    const readSeq=useRef(0);
    const course=books?.find(b=>b.charId===char.id && b.id===activeId);
    const idx=course?.currentChapterIndex??0;
    const chapter=course?.chapters[idx];
    const busy=!!status;
    const configured=ready('tutor');
    const nestedPage=page!=='shelf';

    function clear(){
        setNotice('');setError('');setRemoving('');setOldId('');setRedo(false);
    }
    function resetLesson(){
        clear();setNote(undefined);setQuestion('');setMenu(false);
    }
    function top(){
        const pane=container.current?.closest('.ot-main');
        if(pane)pane.scrollTop=0;
    }
    function bottom(){
        requestAnimationFrame(()=>questionBox.current?.scrollIntoView?.({block:'nearest'}));
    }
    async function reload(){
        const seq=++readSeq.current;
        try{
            const data=await DB.getAllCourses();
            if(mounted.current && seq===readSeq.current)setBooks(newest(data.filter(b=>!b.charId||b.charId===char.id)));
        }catch{
            if(mounted.current&&seq===readSeq.current)setError('书架没有打开，请重试。');
        }
    }
    useEffect(()=>{
        mounted.current=true;
        void reload();
        return ()=>{mounted.current=false;readSeq.current++;running.current?.abort();};
    },[char.id]);
    useEffect(()=>{nested?.(nestedPage);},[nestedPage,nested]);
    useEffect(()=>{top();},[page,idx,!!note,!!style]);
    function cancel(){
        running.current?.abort();
        running.current=undefined;
        setStatus('');
    }
    function back(){
        if(busy){cancel();return true;}
        if(removing||oldId||redo){clear();return true;}
        if(menu){setMenu(false);return true;}
        if(style){clear();setStyle(undefined);return true;}
        if(note){clear();setNote(undefined);return true;}
        if(page==='shelf')return false;
        resetLesson();setPage('shelf');setActiveId('');void reload();return true;
    }
    useLocalBackHandler(back,30,nestedPage||!!removing||!!oldId||busy);
    function startDraft(mode:StudyMode,pair=false){
        resetLesson();setStyle(undefined);setPdfInfo('');
        setDraft(fresh(char.id,mode,pair));setPage('create');
    }

    function display(c:StudyCourse){
        resetLesson();
        setActiveId(c.id);
        setPage('class');
        trackEvent('进入课程课堂');
    }
    useEffect(()=>{
        if(!openId&&!together)return;
        if(openId&&!books)return;
        if(openId){
            const c=books?.find(b=>b.id===openId&&b.charId===char.id);
            if(c)display(c);else setError('这门课不在当前角色的书架里。');
        }else startDraft('quick',true);
        consumed();
    },[openId,together,!!books]);

    async function perform(message:string,operation:(signal:AbortSignal)=>Promise<void>){
        if(running.current)return;
        clear();setStatus(message);
        const controller=new AbortController();
        running.current=controller;
        try{await operation(controller.signal);}
        catch(e){
            if(!controller.signal.aborted)setError(e instanceof Error?e.message:'这次没能保存，请重试。');
        }finally{
            if(mounted.current&&running.current===controller){running.current=undefined;setStatus('');}
        }
    }
    async function persist(before:StudyCourse|null,after:StudyCourse|null,signal:AbortSignal){
        if(signal.aborted)return false;
        await writeCourse(before,after,char.id);
        if(!mounted.current)return false;
        readSeq.current++;
        setBooks(list=>newest([...(after?[after]:[]),...(list||[]).filter(c=>c.id!==(before||after)?.id)]));
        changed();
        return !signal.aborted;
    }
    function resume(c:StudyCourse,legacy=false){
        if(!c.chapters?.length){setError('这门课没有可用的章节。');return;}
        const index=c.chapters[c.currentChapterIndex]?c.currentChapterIndex:0;
        const next={...c,charId:char.id,mode:c.mode||'pdf' as const,currentChapterIndex:index,updatedAt:Date.now()};
        void perform(legacy?'正在移入书架…':'翻开讲义…',async signal=>{
            if(await persist(c,next,signal))display(next);
        });
    }
    function pickPdf(item:File){
        void perform('翻开教材…',async signal=>{
            const {isPdfFile,extractPdfText}=await import('../../utils/pdfText');
            if(signal.aborted)return;
            if(!isPdfFile(item))throw Error('请选择 PDF 文件。');
            trackEvent('导入 PDF 教材');
            const data=await extractPdfText(await item.arrayBuffer(),{
                maxPages:50,onProgress:({page,totalPages})=>{
                    if(signal.aborted)throw new Error('已取消');
                    setStatus('正在读第 '+page+' / '+totalPages+' 页');
                },
            });
            if(signal.aborted)return;
            if(data.text.trim().length<30)throw Error('没有提取到足够文字。扫描版请先做文字识别。');
            setDraft(v=>({...v,title:item.name.replace(/\.pdf$/i,'').slice(0,200),rawText:data.text}));
            setPdfInfo((data.pageCount>data.extractedPages?'仅取前 ':'已读取 ')+data.extractedPages+' 页，共 '+data.pageCount+' 页');
        });
    }
    function create(){
        if(!configured){settings();return;}
        const multi=draft.mode==='pdf'||draft.mode==='system';
        void perform(multi?'整理课程目录…':'准备第一课…',async signal=>{
            if(!draft.title.trim())throw Error('请写下学习主题。');
            if(draft.mode==='pdf'&&!draft.rawText)throw Error('请先选择教材。');
            const params={kind:'tutor' as const,char,signal};
            let next:StudyCourse;
            if(multi){
                const index=draft.mode==='pdf'?pdfIndex(draft.rawText):[];
                const raw=await request({...params,...outlineRequest(draft,index),maxTokens:2600});
                next=makeCourse(draft,raw,index);
            }else{
                const first=makeCourse(draft);
                const raw=await request({...params,...lessonRequest(first,0)});
                next=addLesson(first,0,raw);
            }
            if(await persist(null,next,signal)){display(next);setDraft(fresh(char.id,'quick'));}
        });
    }
    function teach(c:StudyCourse,ask?:string){
        if(!configured){settings();return;}
        if(c.chapters[idx].content&&!ask)trackEvent('重新生成本章讲解');
        void perform(ask?'正在回答…':'整理这一课…',async signal=>{
            const raw=await request({kind:'tutor',char,signal,...lessonRequest(c,idx,ask)});
            const next=addLesson(c,idx,raw,ask);
            if(await persist(c,next,signal)){
                if(ask){setQuestion('');bottom();}
                else top();
            }
        });
    }
    function switchLesson(c:StudyCourse,index:number){
        if(!c.chapters[index])return;
        void perform('翻到这一课…',async signal=>{
            if(await persist(c,{...c,currentChapterIndex:index,updatedAt:Date.now()},signal)){
                resetLesson();top();
            }
        });
    }
    function finish(c:StudyCourse){
        const next=completeLesson(c,idx);
        if(next===c)return;
        void perform('记下进度…',async signal=>{
            if(!await persist(c,next,signal))return;
            trackEvent('学完本章进入下一章');
            resetLesson();top();
            const done=next.chapters[idx];
            setNotice(next.totalProgress===100?'这门课学完了，随时回来复习吧。':'上一课已学完，下一课准备好再开始。');
            try{await rememberLesson(next,done,c.together?done.plan:undefined);}
            catch{if(!signal.aborted)setError('进度已保存，手帐同步没有完成。');}
        });
    }
    function saveStyle(remove=false){
        if(!style)return;
        const name=style.name.trim(),prompt=style.prompt.trim();
        if(!remove&&(!name||!prompt)){setError('请填写名称和偏好。');return;}
        const others=styles.filter(s=>s.id!==style.id);
        const next=remove?others:[{id:style.id||crypto.randomUUID(),name,prompt},...others];
        try{localStorage.setItem(presetKey,JSON.stringify(next));}
        catch{setError('本机无法保存讲课偏好，请检查存储空间。');return;}
        if(!remove){
            setDraft({...draft,preference:prompt});
            trackEvent('保存讲课风格预设',{mode:style.id?'edit':'create'});
        }
        clear();setStyles(next);setStyle(undefined);
    }
    function saveNote(){
        if(!note||!course)return;
        void perform('把卡片收好…',async signal=>{
            await saveStudyNote({...note,charId:char.id,courseId:course.id});
            if(signal.aborted)return;
            setNote(undefined);setNotice('已收进练习册。');changed();
        });
    }

    const message=<>
        {error&&<p role="alert" className="oc-error">{error}</p>}
        {notice&&<p role="status" className="oc-tip">{notice}</p>}
        {busy&&<div className="ot-row oc-tip" role="status"><span className="ot-grow">{status}</span>
            <button onClick={cancel} className="oc-link">取消</button></div>}
    </>;
    const apiHint=!configured&&<button className="oc-tip ot-row" onClick={settings}>
        <span className="ot-grow">讲课和提问需要选择教学方案，旧讲义可以直接看。</span><CaretRight size={16}/>
    </button>;
    function bar(title:string){
        return <div className="ot-row oc-header">
            <h3 className="ot-heading ot-grow">{title}</h3>
            {page==='class'&&!note&&course&&course.chapters.length>1&&
                <button className="oc-link" onClick={()=>{trackEvent('打开章节目录');setMenu(!menu);}} aria-expanded={menu} disabled={busy}>
                    <ListBullets size={17}/>目录
                </button>}
        </div>;
    }
    function book(c:StudyCourse){
        const legacy=!c.charId;
        return <article key={c.id} className="ot-card oc-book">
            <div className="ot-row">
                <button className="ot-grow ot-row oc-book-open" disabled={busy} onClick={()=>{
                    if(legacy){clear();setOldId(c.id);}else resume(c);
                }}>
                    <span className="oc-spine" aria-hidden="true"><BookOpen size={20}/></span>
                    <span className="ot-grow"><strong>{c.title}</strong>
                        <small>{legacy?'旧版教材':(lessonModes[c.mode||'pdf']??lessonModes.pdf).label}
                            {c.together?' · 我 '+(c.totalProgress||0)+'% · '+char.name+' '+(c.partnerProgress||0)+'%':' · '+(c.totalProgress||0)+'%'}</small></span>
                    <CaretRight size={15}/>
                </button>
                <button className="oc-remove" aria-label={'删除课程 '+c.title} disabled={busy} onClick={()=>{clear();setRemoving(c.id);}}><Trash size={16}/></button>
            </div>
            {oldId===c.id&&<div className="oc-confirm">
                <p>保留原来的讲义和进度，移入 {char.name} 的书架？移入后只有这里能打开。</p>
                <div className="ot-row"><button className="ot-soft" onClick={clear}>取消</button>
                    <button className="ot-action" onClick={()=>resume(c,true)}>移入书架</button></div>
            </div>}
            {removing===c.id&&<div className="oc-confirm">
                <p>要删除这门课和课堂问答吗？练习册里的卡片会保留。</p>
                <div className="ot-row"><button className="ot-soft" onClick={clear}>先留着</button>
                    <button className="ot-action" onClick={()=>perform('整理书架…',async signal=>{
                        if(await persist(c,null,signal))trackEvent('删除一门课程');
                    })}>确认删除</button></div>
            </div>}
        </article>;
    }

    const mine=books?.filter(b=>b.charId===char.id);
    const legacy=books?.filter(b=>!b.charId);
    if(page==='shelf')return <div ref={container} className="ot-class ot-stack">
        <h3 className="ot-heading">今天想学点什么？</h3>
        <div className="oc-modes">
            {modes.map(mode=>{
                const Icon=symbols[mode];
                return <button key={mode} onClick={()=>startDraft(mode)} disabled={busy}>
                    <span><Icon size={21} weight="duotone"/></span>
                    <strong>{lessonModes[mode].label}</strong>
                    {mode==='pdf'&&<small>导入 PDF</small>}
                </button>;
            })}
        </div>
        {message}
        {apiHint}
        <h3 className="ot-heading">{char.name} 的书架</h3>
        {!books&&error&&<button className="ot-soft" onClick={()=>{clear();void reload();}}>再试一次</button>}
        {!books&&!error&&<p className="oc-muted">整理书架中…</p>}
        {mine?.map(book)}
        {mine&&!mine.length&&<p className="oc-tip">先上一堂小课吧，讲义和进度都会留在这里。</p>}
        {!!legacy?.length&&<details><summary className="oc-link">未分配的旧课程 · {legacy.length}</summary>
            <div className="ot-stack">{legacy.map(book)}</div></details>}
    </div>;
    if(page==='create'&&style)return <div ref={container} className="ot-class ot-stack">
        {bar(style.id?'编辑讲课风格':'保存讲课风格')}
        <label>名称<input placeholder="比如，日语小课堂" value={style.name} maxLength={50} onChange={e=>setStyle({...style,name:e.target.value})}/></label>
        <label>讲课偏好<textarea rows={5} value={style.prompt} maxLength={1800} onChange={e=>setStyle({...style,prompt:e.target.value})}/></label>
        {message}
        <button className="ot-action" onClick={()=>saveStyle()}>保存并使用</button>
        {style.id&&<button className="oc-link" onClick={()=>removing?saveStyle(true):setRemoving(style.id)}>{removing?'确认删除预设':'删除预设'}</button>}
    </div>;

    if(page==='create'){
        const pdf=draft.mode==='pdf';
        const chosen=styles.find(s=>s.prompt===draft.preference);
        return <div ref={container} className="ot-class ot-stack">
            {bar(draft.together?'和 '+char.name+' 一起学':'新的一课')}
            <fieldset disabled={busy} className="ot-stack">
                <div className="oc-types">
                    {modes.map(mode=><button key={mode} aria-pressed={mode===draft.mode} onClick={()=>{
                        if(mode===draft.mode)return;
                        clear();
                        setDraft({...draft,mode,title:mode==='pdf'||pdf?'':draft.title,rawText:''});setPdfInfo('');
                    }}>{lessonModes[mode].label}</button>)}
                </div>
                {pdf&&<div>
                    <input type="file" accept=".pdf,application/pdf" aria-label="选择教材" hidden ref={file} onChange={e=>{
                        const item=e.target.files?.[0];e.target.value='';if(item)pickPdf(item);
                    }}/>
                    <button className="ot-soft" onClick={()=>file.current?.click()}><FilePdf/>{pdfInfo?'重新选择教材':'导入 PDF'}</button>
                    <small>{pdfInfo||'支持带文字的 PDF，最多读取前 50 页。'}</small>
                </div>}
                <label>{pdf?'课程名称':draft.mode==='qa'?'想问的问题':'学习主题'}
                    <textarea rows={2} aria-label="学习主题" value={draft.title} maxLength={500}
                        placeholder={lessonModes[draft.mode].hint} onChange={e=>setDraft({...draft,title:e.target.value})}/>
                </label>
                <button className="oc-together ot-row" aria-pressed={draft.together} onClick={()=>setDraft({...draft,together:!draft.together})}>
                    <Users size={25} weight="duotone"/>
                    <span className="ot-grow"><strong>一起学</strong><small>让 {char.name} 也当同学，各自记进度。</small></span>
                    <i>{draft.together&&<Check size={15} weight="bold"/>}</i>
                </button>
                <div>
                    <div className="ot-row">
                        <strong className="ot-grow">讲课偏好</strong>
                        {chosen&&<button className="oc-link" onClick={()=>{clear();setStyle(chosen);}}>编辑</button>}
                        <button className="oc-link" onClick={()=>{clear();setStyle({...emptyStyle,prompt:draft.preference});}}>
                            <Plus size={14}/>存为预设
                        </button>
                    </div>
                    {!!styles.length&&<div className="oc-types">
                        {styles.map(s=><button key={s.id} aria-pressed={s.prompt===draft.preference}
                            onClick={()=>setDraft({...draft,preference:s.prompt===draft.preference?'':s.prompt})}>{s.name}</button>)}
                    </div>}
                    <textarea rows={3} aria-label="讲课偏好" value={draft.preference} maxLength={1800}
                        placeholder="我刚认识五十音。请给汉字标上假名，再举两个日常例子。"
                        onChange={e=>setDraft({...draft,preference:e.target.value})}/>
                </div>
                {apiHint}
                <button className="ot-action" onClick={create} disabled={configured&&(!draft.title.trim()||(pdf&&!draft.rawText))}>
                    {configured?pdf||draft.mode==='system'?'生成课程目录':draft.together?'开始一起学':'开始学习':'选择教学方案'}
                </button>
            </fieldset>
            {message}
        </div>;
    }

    if(!course||!chapter)return <div className="ot-class ot-stack">{bar('私人课堂')}这门课已不在书架中。</div>;
    if(note)return <div ref={container} className="ot-class ot-stack">
        {bar('摘一张卡片')}
        <fieldset className="ot-stack" disabled={busy}>
            <div className="oc-types">{(['word','point'] as const).map(kind=><button key={kind} aria-pressed={note.kind===kind}
                onClick={()=>setNote({...note,kind})}>{kind==='word'?'生词':'知识点'}</button>)}</div>
            <label>{note.kind==='word'?'单词或短句':'标题'}
                <input maxLength={160} value={note.title} onChange={e=>setNote({...note,title:e.target.value})}/>
            </label>
            <label>{note.kind==='word'?'读音、释义或例句':'内容'}
                <textarea rows={7} maxLength={8000} value={note.content} onChange={e=>setNote({...note,content:e.target.value})}/>
            </label>
            <button className="ot-action" onClick={saveNote} disabled={!note.title.trim()||!note.content.trim()}>收进练习册</button>
        </fieldset>
        {message}
    </div>;
    const scene=course.mode==='scene';
    const word=(kind:Note['kind'])=>{
        clear();
        const selection=window.getSelection();
        const fragment=selection?.anchorNode&&container.current?.contains(selection.anchorNode)?selection?.toString().trim():'';
        setNote(kind==='word'?{kind,title:fragment.slice(0,160),content:''}
            :{kind,title:chapter.title.slice(0,160),content:(fragment||chapter.content||'').slice(0,8000)});
    };
    return <div ref={container} className="ot-class ot-stack ot-lesson">
        {bar((lessonModes[course.mode||'pdf']??lessonModes.pdf).label)}
        {menu&&<section className="ot-card oc-menu">
            {course.chapters.map((item,i)=><button className="ot-row" key={item.id} disabled={busy}
                aria-pressed={i===idx} onClick={()=>switchLesson(course,i)}>
                {item.isCompleted?<CheckCircle size={17}/>:<span>{String(i+1).padStart(2,'0')}</span>}
                <span className="ot-grow">{item.title}</span>
            </button>)}
        </section>}
        <section className="ot-card oc-page">
            <div className="ot-row">
                {(char.sprites?.normal||char.avatar)&&<TokenImg className="oc-avatar" value={char.sprites?.normal||char.avatar} alt="" onError={e=>{e.currentTarget.hidden=true;}}/>}
                <div className="ot-grow">
                    <strong>{course.together?'和 '+char.name+' 一起学':char.name+' 的课堂'}</strong>
                    <small>{course.chapters.length>1?course.title+' · ':''}第 {idx+1} / {course.chapters.length} 课</small>
                </div>
            </div>
            <h3>{chapter.title}</h3>
            {chapter.summary&&chapter.summary!==chapter.title&&<small>{chapter.summary}</small>}
            <div className="oc-tracks">
                <div><span>我 · {course.totalProgress}%</span><progress aria-label="我的进度" value={course.totalProgress} max={100}/></div>
                {course.together&&<div><span>{char.name} · {course.partnerProgress||0}%</span>
                    <progress aria-label={char.name+' 的进度'} value={course.partnerProgress||0} max={100}/></div>}
            </div>
            {course.together&&chapter.partnerNote&&<p className="oc-post">{char.name} 的随记　{chapter.partnerNote}</p>}
        </section>
        {apiHint}
        {!chapter.content?<><button className="ot-action" disabled={busy} onClick={()=>teach(course)}>开始本课</button>{message}</>:<>
            <section className="ot-card oc-page">
                <StudyText text={chapter.content}/>
                <div className="oc-tools">
                    <button disabled={busy} onMouseDown={e=>e.preventDefault()} onClick={()=>word('word')}><Plus/>记生词</button>
                    <button disabled={busy} onMouseDown={e=>e.preventDefault()} onClick={()=>word('point')}><BookmarkSimple/>摘知识点</button>
                    <button disabled={busy} onClick={()=>setRedo(!redo)}><ArrowsClockwise/>重讲</button>
                </div>
                {redo&&<div className="oc-confirm">
                    <p>会用新讲义替换这一课的内容，保留原来的提问和进度。</p>
                    <div className="ot-row"><button className="ot-soft" onClick={clear}>保留原文</button>
                        <button className="ot-action" onClick={()=>teach(course)}>确认重讲</button></div>
                </div>}
            </section>
            {chapter.exchange?.map((m,i)=><section key={i} className={'oc-chat '+(m.role==='user'?'oc-own':'ot-card')}>
                <small>{m.role==='user'?'我':char.name}</small>
                <StudyText text={m.content}/>
            </section>)}
            {message}
            <div className="ot-row oc-question" ref={questionBox}>
                <textarea className="ot-grow" rows={2} aria-label="课堂提问" placeholder={scene?'轮到你接话啦…':'有点不明白，再问问…'} value={question}
                    disabled={busy} maxLength={1200} onChange={e=>setQuestion(e.target.value)}/>
                <button className="ot-action" aria-label="发送课堂提问" disabled={busy||!question.trim()} onClick={()=>teach(course,question.trim())}><PaperPlaneTilt size={18}/></button>
            </div>
            <div className="ot-row oc-end">
                <button className="ot-soft" disabled={busy} onClick={()=>practice(course)}><NotePencil/>刷题</button>
                {!chapter.isCompleted?<button className="ot-action ot-grow" disabled={busy} onClick={()=>finish(course)}>学完这一课</button>
                    :<button className="ot-action ot-grow" disabled={busy} onClick={()=>{
                        const i=course.chapters.findIndex(c=>!c.isCompleted);
                        if(i<0)back();else switchLesson(course,i);
                    }}>{course.totalProgress===100?'返回书架':'继续下一课'}</button>}
            </div>
        </>}
    </div>;
}
