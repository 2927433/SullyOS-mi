import { DB } from './db';
import { getLocalDateKey } from './localDate';
import type { StellarShare } from './stellarChat';

export const stellarKey = 'stellar:api:v1';
export const bookEvent = 'stellar-book-changed';
const bookKey = 'stellar_book_v1';
const oldKey = 'sullyos_mi_nuomi_star_history';

export interface Entry extends StellarShare {
    id: string;
    charId?: string;
    charName?: string;
    kept?: boolean;
    legacy?: boolean;
}
type Book = { entries: Entry[]; pending?: Record<string,{until:number; id:string}> };
type Owner = {id:string; name:string};

function legacyEntries(owners: Owner[]):Entry[] {
    const data = JSON.parse(localStorage.getItem(oldKey) || '[]');
    if (!Array.isArray(data)) throw new Error('旧星测记录格式有误，已保留原文');
    return data.map((s,i) => {
        if (!s || typeof s.text!=='string' || !['daily','synastry'].includes(s.kind)) {
            throw new Error('旧星测记录暂时无法读取，原文已保留');
        }
        // Original StarReading stored a locale-formatted date and only the display name.
        const date = String(s.createdAt || '').match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
        const name = s.kind==='synastry' && typeof s.charName==='string' ? s.charName : undefined;
        const matches = name ? owners.filter(c=>c.name===name) : [];
        return {
            id:'legacy-'+i+'-'+String(s.id || ''), date:date ? date[1]+'-'+date[2].padStart(2,'0')+'-'+date[3].padStart(2,'0') : '',
            kind:s.kind, title:String(s.title || '旧星笺'), text:s.text, charName:name,
            charId:matches.length===1 ? matches[0].id : undefined, legacy:true,
        };
    });
}

function parseBook(raw:string):Book {
    const book=JSON.parse(raw);
    if (!Array.isArray(book?.entries)) throw new Error('暂时无法打开星光收藏册');
    return book;
}
export async function loadBook(owners:Owner[]) {
    const raw=await DB.getAsset(bookKey);
    if (raw) return parseBook(raw).entries;
    const entries=legacyEntries(owners);
    // One-way copy. Preserve the original data and do not reimport deleted entries.
    return parseBook(await DB.mutateAsset(bookKey,old=>old || JSON.stringify({entries}))).entries;
}
async function update(change:(book:Book)=>void) {
    const result=await DB.mutateAsset(bookKey,raw=>{
        if (!raw) throw new Error('请重新打开星光收藏册');
        const book=parseBook(raw);
        change(book);
        return JSON.stringify(book);
    });
    window.dispatchEvent(new Event(bookEvent));
    return parseBook(result).entries;
}

export const dailyFor=(entries:Entry[],date=getLocalDateKey())=>entries.find(e=>e.date===date && e.kind==='daily');
export const editEntry=(id:string,mode:'keep'|'remove')=>update(book=>{
    const target=book.entries.find(e=>e.id===id);
    if (!target) return;
    if (mode==='remove') book.entries=book.entries.filter(e=>e!==target);
    else target.kept=!target.kept;
});

// This lease also covers a second tab or a quick close and reopen during a request.
export async function writeReading(draft:Omit<Entry,'id'|'text'>, generate:()=>Promise<string>):Promise<Entry> {
    const id=crypto.randomUUID();
    const daily=draft.kind==='daily';
    if (daily) {
        const current=await update(book=>{
            if (dailyFor(book.entries,draft.date)) return;
            const pending=book.pending ??= {};
            const now=Date.now();
            for (const key of Object.keys(pending)) if (pending[key].until<=now) delete pending[key];
            if (pending[draft.date]) throw new Error('今日星笺正在书写，请稍候再打开');
            pending[draft.date]={until:now+240000,id};
        });
        const saved=dailyFor(current,draft.date);
        if (saved) return saved;
    }
    try {
        const text=(await generate()).trim();
        if (!text) throw new Error('没有收到解读');
        const entry={...draft,text,id};
        try {
            const latest=await update(book=>{
                if (daily) {
                    if (book.pending?.[draft.date]?.id!==id) return;
                    delete book.pending[draft.date];
                }
                if (!daily || !dailyFor(book.entries,draft.date)) book.entries.unshift(entry);
            });
            if (!daily) return entry;
            const saved=dailyFor(latest,draft.date);
            if (!saved) throw new UnsavedReading(entry);
            return saved;
        } catch {
            throw new UnsavedReading(entry);
        }
    } finally {
        if (daily) {
            // Don't clobber a newer request when clearing a failed one.
            const raw=await DB.getAsset(bookKey).catch(()=>null);
            if (raw && parseBook(raw).pending?.[draft.date]?.id===id) {
                await update(book=>{if (book.pending?.[draft.date]?.id===id) delete book.pending[draft.date]}).catch(()=>{});
            }
        }
    }
}
export class UnsavedReading extends Error {
    constructor(public entry:Entry) {super('未能保存，请先复制星笺内容');}
}
