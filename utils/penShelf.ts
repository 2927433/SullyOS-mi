import type {NovelBook} from '../types';
import {openDB,transactionDone} from './db';

export type PenComment={id:string;charId:string;text:string;at:number};
export type PenMemoryLink={charId:string;date:string;revision:string;nodeIds:string[]};
export type PenWork={
    id:string;mode:'request'|'parallel'|'anonymous'|'theater'|'auto'|'book';
    title:string;body:string;createdAt:number;updatedAt:number;authorId?:string;castId?:string;
    anonymous?:boolean;revealed?:boolean;candidates?:string[];instruction?:string;
    context?:string;words?:number;truncated?:boolean;comments:PenComment[];
    memoryLinks?:PenMemoryLink[];
};
export type PenMode=Exclude<PenWork['mode'],'book'|'auto'>;
type Submission=Omit<PenWork,'id'|'createdAt'|'updatedAt'|'comments'|'revealed'|'mode'|'memoryLinks'> & {mode:Exclude<PenWork['mode'],'book'>};
export const PEN_CHANGED='pen:shelf-changed';
const prefix='pen:work:';
export const penWorkKey=(id:string)=>prefix+id;
const bookKey=(id:string)=>'pen:book:'+id;
export const penNames={theater:'小剧场',request:'写给我看',parallel:'平行世界',anonymous:'匿名投稿',auto:'自由来稿',book:'共创手稿'};
export const sealed=(w:PenWork)=>!!w.anonymous&&!w.revealed;
export const penLength=(s:string)=>s.replace(/\s/g,'').length;
const conflict=()=>new Error('稿件已变动，请重新打开后再试。');
function notify(){window.dispatchEvent(new Event(PEN_CHANGED));}

// Keep each story separate. Comments on co-written books never change their text or segments.
export async function listPenWorks(books:NovelBook[]):Promise<PenWork[]>{
    const db=await openDB();
    const tx=db.transaction('assets','readonly'),store=tx.objectStore('assets');
    const complete=transactionDone(tx,'读取笔友会书架');
    const items=store.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'));
    const reviews=books.map(b=>store.get(bookKey(b.id)));
    await complete;
    const rows:PenWork[]=items.result.map(r=>r.data);
    for(const [i,b] of books.entries()){
        const comments:PenComment[]=reviews[i].result?.data||[];
        rows.push({id:b.id,mode:'book',title:b.title,
            body:b.segments.filter(s=>s.type==='story'&&s.focus!=='chapter_summary'&&s.focus!=='instruction')
                .map(s=>s.content.trim()).filter(Boolean).join('\n\n'),
            createdAt:b.createdAt,updatedAt:b.lastActiveAt||b.createdAt,comments});
    }
    return rows.sort((a,b)=>b.createdAt-a.createdAt);
}

export async function createPenWork(input:Submission,guard?:()=>boolean):Promise<PenWork>{
    if(!input.title.trim()||!input.body.trim())throw Error('没有可以保存的正文');
    if(input.mode!=='theater'&&!input.authorId)throw Error('没有找到作者');
    const now=Date.now();
    const work:PenWork={...input,id:'pen-'+crypto.randomUUID(),title:input.title.trim(),body:input.body.trim(),
        createdAt:now,updatedAt:now,comments:[],anonymous:input.mode==='anonymous'||!!input.anonymous,
        authorId:input.mode==='theater'?undefined:input.authorId};
    const db=await openDB();
    const tx=db.transaction(input.mode==='auto'?['assets','characters']:'assets','readwrite'),store=tx.objectStore('assets');
    const done=transactionDone(tx,'保存笔友会稿件');
    // Acquire the write lock before the final consent check.
    const key=penWorkKey(work.id);
    const author=input.mode==='auto'?tx.objectStore('characters').get(input.authorId!):undefined;
    let error:unknown;
    store.get(key).onsuccess=()=>{
        try{
            if((author&&!author.result)||(guard&&!guard()))throw Error('设置已变更，本次未收稿');
            store.add({id:key,data:work});
        }catch(e){error=e;tx.abort();}
    };
    try{await done;}catch(e){throw error||e;}
    notify();
    return work;
}

async function changeEntry(work:PenWork,patch:Partial<PenWork>|null):Promise<PenWork>{
    const book=work.mode==='book';
    if(book&&(!patch||Object.keys(patch).some(k=>k!=='comments')))throw Error('请在共创手稿中编辑这本书');
    const db=await openDB();
    const tx=db.transaction(book?['assets','novels']:'assets','readwrite'),store=tx.objectStore('assets');
    const done=transactionDone(tx,'更新笔友会稿件');
    const key=book?bookKey(work.id):penWorkKey(work.id);
    let result:PenWork|undefined,problem:unknown;
    const parent=book?tx.objectStore('novels').get(work.id):null;
    const read=store.get(key);
    read.onsuccess=()=>{
        try{
            if(parent&&(!parent.result||parent.result.title!==work.title||(parent.result.lastActiveAt||parent.result.createdAt)!==work.updatedAt))throw conflict();
            const live:PenWork|undefined=book?{...work,comments:read.result?.data||[]}:read.result?.data;
            if(!live||live.id!==work.id||live.mode!==work.mode)throw conflict();
            if(!patch){
                if(live.memoryLinks?.length)throw Error('请先在「管理回忆」撤回这篇故事的记忆，再删除作品。');
                if(live.updatedAt!==work.updatedAt)throw conflict();
                store.delete(key);result=live;return;
            }
            if(live.body!==work.body||live.title!==work.title)throw conflict();
            const next={...live};
            if(patch.revealed)next.revealed=true;
            if(patch.comments){
                if(sealed(live))throw Error('请先揭晓作者');
                const ids=new Set(live.comments.map(c=>c.id));
                const added=patch.comments.filter(c=>!ids.has(c.id)&&c.text.trim());
                next.comments=[...live.comments,...added];
            }
            if(patch.title!==undefined||patch.body!==undefined){
                if(sealed(live))throw Error('请先揭晓作者');
                next.title=(patch.title??live.title).trim();
                next.body=(patch.body??live.body).trim();
                if(!next.title||!next.body)throw Error('请写下标题和正文');
                next.truncated=patch.truncated??false;
            }
            if(!book)next.updatedAt=Math.max(Date.now(),live.updatedAt+1);
            store.put({id:key,data:book?next.comments:next});
            result=next;
        }catch(e){problem=e;tx.abort();}
    };
    try{await done;}catch(e){throw problem||e;}
    notify();
    return result!;
}
export const updatePenWork=(work:PenWork,patch:Partial<PenWork>)=>changeEntry(work,patch);
export const removePenWork=(work:PenWork)=>changeEntry(work,null);

export function pickAuthor(pool:string[],random=Math.random){
    const ids=[...new Set(pool.filter(Boolean))];
    if(!ids.length)throw Error('请至少选择一位投稿人');
    return ids[Math.floor(random()*ids.length)];
}
