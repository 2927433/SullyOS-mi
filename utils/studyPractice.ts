import type { QuizQuestion, QuizSession, StudyCourse } from '../types';
import { DB, openDB, transactionDone } from './db';
import { extractJson } from './safeApi';

export type QuestionType = QuizQuestion['type'];
export const questionTypes = {choice:'选择题', true_false:'判断题', fill_blank:'填空题'};
export const levels = ['再练练','有印象','已掌握'] as const;
export type Progress = { mastery?: 0|1|2; later?: boolean };
type NoteInput = {kind:'word'|'point'; charId:string; title:string; content:string; courseId?:string};
export type StudyNote = NoteInput & Progress & {id:string; createdAt:number};
export type StudyQuestion = QuizQuestion & Progress;
export type StudyQuiz = Omit<QuizSession,'questions'> & {questions:StudyQuestion[]};

const noteKey = (charId:string) => 'study:notes:' + charId;
function readNotes(raw:string|null):StudyNote[] {
    if (raw===null) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) throw new Error('暂时无法读取收藏，请稍后再试。');
    return list;
}

export async function listStudyNotes(charId:string):Promise<StudyNote[]> {
    if (!charId) return [];
    return readNotes(await DB.getAsset(noteKey(charId))).filter(n=>n.charId===charId);
}

export async function saveStudyNote(input:NoteInput):Promise<void> {
    const title=input.title.trim(), content=input.content.trim();
    if (!input.charId || !title || !content) throw new Error('请写下正面和背面的内容。');
    if (title.length>160 || content.length>8000) throw new Error('标题最多 160 字，内容最多 8000 字。');
    const note:StudyNote={...input,title,content,id:crypto.randomUUID(),createdAt:Date.now()};
    await DB.mutateAsset(noteKey(note.charId),raw=>{
        const notes=readNotes(raw);
        const duplicate=notes.some(n=>n.charId===note.charId && n.kind===note.kind && n.title===title && n.content===content);
        if (!duplicate) notes.unshift(note);
        return JSON.stringify(notes);
    });
}

export async function editStudyNote(charId:string,id:string,patch:Progress|null) {
    const result=await DB.mutateAsset(noteKey(charId),raw=>{
        const notes=readNotes(raw);
        const i=notes.findIndex(n=>n.id===id && n.charId===charId);
        if(i<0)throw new Error('这张卡片已移除。');
        if(patch)notes[i]={...notes[i],...patch};
        else notes.splice(i,1);
        return JSON.stringify(notes);
    });
    return readNotes(result).filter(n=>n.charId===charId);
}

const normalize=(v:string)=>v.normalize('NFKC').trim().toLowerCase();
const stripOption=(text:string)=>text.replace(/^[A-DＡ-Ｄ][.．、:：)）]\s*/i,'').trim();
const letters='ABCD';
const optionText=(q:QuizQuestion)=>q.options?.map(stripOption) || [];

function canonical(q:QuizQuestion,text:string) {
    const value=normalize(text);
    if(q.type==='true_false') {
        if(['true','正确','对','是','√','✓'].includes(value))return 'true';
        if(['false','错误','错','否','×','✗'].includes(value))return 'false';
    }
    if(q.type==='choice') {
        const label=value.match(/^([a-d])(?:$|[.、:)])/i);
        if(label)return label[1].toUpperCase();
        const index=optionText(q).findIndex(s=>normalize(s)===value);
        if(index!==-1)return letters[index];
    }
    return value;
}

export function showAnswer(q:QuizQuestion, value=q.answer) {
    if(!value?.trim())return '未作答';
    const token=canonical(q,value);
    if(q.type==='true_false')return token==='true'?'正确':token==='false'?'错误':value;
    if(q.type==='choice' && /^[A-D]$/.test(token)){
        const text=optionText(q)[letters.indexOf(token)];
        if(text)return token+' · '+text;
    }
    return value;
}

export function optionsOf(q:QuizQuestion) {
    if(q.type==='true_false')return [{value:'true',label:'正确'},{value:'false',label:'错误'}];
    return optionText(q).map((text,i)=>({value:letters[i],label:letters[i]+' · '+text}));
}

export function quizInput(course:StudyCourse,charId:string,types:QuestionType[],count:number) {
    const chapter=course.chapters[course.currentChapterIndex];
    if(!charId || course.charId!==charId || !chapter)throw new Error('请先选择当前角色的一节课。');
    if(!types.length || !Number.isInteger(count) || count<3 || count>15)throw new Error('请选择题型和题量。');
    const range=chapter.rawContentRange;
    const excerpt=range?course.rawText.slice(range.start,range.end):'';
    const text=chapter.content?.trim() || excerpt.trim();
    if(!text)throw new Error('这一课还没有讲义，先去课堂学习吧。');
    const prompt='围绕本章已讲内容出 '+count+' 道不同的题，只使用并尽量均分 '+types.join('、')+
        '。返回 JSON {"questions":[{"type":"题型","stem":"题干","answer":"答案","explanation":"简短解析"}]}。'+
        'choice 增加 options 数组，四个不带序号的选项，答案为 A/B/C/D。true_false 答案为 true/false。fill_blank 只留一处 ___，用简短且唯一的答案。';
    return {prompt,data:JSON.stringify({课程:course.title,章节:chapter.title,讲义:text.slice(0,10000)})};
}

// Accept common answer variants, but never grade a malformed or truncated paper.
export function newQuiz(raw:string,course:StudyCourse,charId:string,types:QuestionType[],count:number):StudyQuiz {
    const chapter=course.chapters[course.currentChapterIndex];
    if(!charId || course.charId!==charId || !chapter)throw new Error('请重新选择课程。');
    const rows=extractJson(raw,{allowTruncated:false,silent:true})?.questions;
    if(!Array.isArray(rows) || rows.length!==count || count<3 || count>15)throw new Error('题目数量不符，未收进练习册。');
    const seen=new Set<string>();
    const questions:StudyQuestion[]=rows.map((row,i)=>{
        const invalid=()=>new Error('第 '+(i+1)+' 题不完整或重复，未收进练习册。');
        if(!row || !types.includes(row.type) || typeof row.stem!=='string' || !row.stem.trim() ||
            seen.has(normalize(row.stem)) || !['string','number','boolean'].includes(typeof row.answer))throw invalid();
        seen.add(normalize(row.stem));
        const question:StudyQuestion={id:'q-'+i,type:row.type,stem:row.stem.trim(),answer:String(row.answer).trim(),
            explanation:typeof row.explanation==='string'?row.explanation.trim():''};
        if(!question.answer)throw invalid();
        if (question.type==='choice') {
            if(!Array.isArray(row.options)||row.options.length!==4||row.options.some((o:unknown)=>typeof o!=='string'||!stripOption(o)))throw invalid();
            question.options=row.options;
            question.answer=canonical(question,question.answer);
            if(new Set(optionText(question).map(normalize)).size!==4 || !/^[A-D]$/.test(question.answer))throw invalid();
        }
        if (question.type==='true_false') {
            question.answer=canonical(question,question.answer);
            if(!['true','false'].includes(question.answer))throw invalid();
        }
        return question;
    });
    return {id:crypto.randomUUID(),charId,courseId:course.id,chapterId:chapter.id,
        chapterTitle:chapter.title,courseTitle:course.title,questions,score:0,totalQuestions:questions.length,
        aiReview:'',status:'in_progress',createdAt:Date.now()};
}

export function gradeQuiz(quiz:StudyQuiz):StudyQuiz {
    if(quiz.status==='graded')return quiz;
    const questions=quiz.questions.map(q=>({...q,
        isCorrect:!!q.userAnswer?.trim() && canonical(q,q.userAnswer)===canonical(q,q.answer)}));
    return {...quiz,questions,status:'graded',score:questions.filter(q=>q.isCorrect).length,
        totalQuestions:questions.length,gradedAt:Date.now()};
}

export function questionFacts(q:StudyQuestion) {
    return {题目:q.stem,选项:q.options,作答:showAnswer(q,q.userAnswer||''),参考:showAnswer(q),解析:q.explanation};
}

export async function listStudyQuizzes(charId:string) {
    const all:StudyQuiz[]=(await DB.getAllQuizzes()).sort((a,b)=>b.createdAt-a.createdAt);
    return {own:all.filter(q=>q.charId===charId && charId),legacy:all.filter(q=>!q.charId)};
}

// Every change checks ownership inside the transaction. Late replies or keystrokes
// must never revive a deleted quiz or undo a submission in a second tab.
export async function changeQuiz(charId:string,id:string,change:(current:StudyQuiz)=>StudyQuiz|null,claim=false) {
    const db=await openDB();
    const tx=db.transaction('quizzes','readwrite'), store=tx.objectStore('quizzes');
    const done=transactionDone(tx,'更新练习册');
    const read=store.get(id);
    let next:StudyQuiz|null=null;
    let failure:unknown;
    read.onsuccess=()=>{
        try {
            const stored:StudyQuiz|undefined=read.result;
            if(!stored || !charId || (claim ? !!stored.charId : stored.charId!==charId))throw new Error('这份试卷已变动，请重新打开练习册。');
            const result=change(stored);
            if(result){
                next={...result,id,charId};
                store.put(next);
            }else store.delete(id);
        }catch(e){failure=e;tx.abort();}
    };
    try{await done;}catch(e){throw failure || e;}
    return next as StudyQuiz|null;
}

export async function shareStudyScore(charId:string,id:string) {
    const db=await openDB();
    const quiz=await new Promise<StudyQuiz>((resolve,reject)=>{
        const read=db.transaction('quizzes').objectStore('quizzes').get(id);
        read.onsuccess=()=>resolve(read.result);
        read.onerror=()=>reject(read.error);
    });
    if(!charId || !quiz || quiz.charId!==charId || quiz.status!=='graded')throw new Error('请选择已交卷的练习。');
    const card={type:'quiz_card',courseTitle:quiz.courseTitle,chapterTitle:quiz.chapterTitle,score:quiz.score,
        total:quiz.totalQuestions,scorePercent:Math.round(quiz.score/Math.max(1,quiz.totalQuestions)*100),
        quizId:quiz.id,createdAt:quiz.createdAt};
    await DB.saveMessage({charId,role:'user',type:'score_card',content:JSON.stringify(card),metadata:{scoreCard:card}});
}
