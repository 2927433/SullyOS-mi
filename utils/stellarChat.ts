import type { Message } from '../types';
import { DB } from './db';
import { isVisibleChatMessage } from './chatMessageVisibility';
import { getStellarSigns } from './stellarSigns';
import { pactRevision } from './timePactDirective';
import { parseStellarAction, type StellarAction, type StellarTurn } from './stellarDirective';

export type StellarSecret = StellarAction & { id:string; at:number };
type Notebook = { notes:StellarSecret[]; lastAt?:number; lastTurn?:number };
const enabledKey=(id:string)=>'sully:stellar:enabled:'+id;
const bookKey=(id:string)=>'sully:stellar:notes:'+id;
const changed=()=>window.dispatchEvent(new Event('stellar-secret-change'));
const interval=72*60*60*1000;

// A new opt-in gets a fresh generation. An old instant reply cannot write
// after this character has been switched off and back on.
function generation(id:string) {
    try { return id && localStorage.getItem(enabledKey(id)); }
    catch { return null; }
}
export function getStellarEnabled(charId:string):boolean {
    return !!generation(charId);
}
export function setStellarEnabled(charId:string,on:boolean):void {
    if (!charId || on===getStellarEnabled(charId)) return;
    if (on) localStorage.setItem(enabledKey(charId),crypto.randomUUID());
    else localStorage.removeItem(enabledKey(charId));
    changed();
}

function notebook(id:string):Notebook {
    const value = JSON.parse(localStorage.getItem(bookKey(id)) || '{"notes":[]}');
    if (!Array.isArray(value?.notes)) throw new Error('星测手记暂时无法读取');
    return value;
}
export function getStellarSecrets(charId:string):StellarSecret[] {
    try { return notebook(charId).notes; }
    catch { return []; }
}
export function deleteStellarSecret(charId:string,id:string):void {
    const book=notebook(charId);
    // Retain the cooldown and turn id, never the deleted text.
    book.notes=book.notes.filter(n=>n.id!==id);
    localStorage.setItem(bookKey(charId),JSON.stringify(book));
    changed();
}

function eligible(charId:string,m:Message) {
    return m.charId===charId && isVisibleChatMessage(m) && !m.metadata?.hidden && !m.metadata?.shijiOrder
        && !m.metadata?.agreement && m.metadata?.source!=='story_theater'
        && m.role==='user' && m.type==='text' && Number.isSafeInteger(m.id) && !!m.content?.trim()
        && !/\[\[\s*STELLAR\b/i.test(m.content);
}
function due(book:Notebook,id:number,now:number) {
    return (!book.lastAt || now-book.lastAt>=interval) && (book.lastTurn==null || id>book.lastTurn);
}

export function stellarOpportunity(charId:string,m:Message) {
    const optIn=generation(charId);
    if (!optIn || !eligible(charId,m)) return;
    if (m.id%9 && !/星座|星盘|合盘|吃醋|约会|想你|想我|喜欢|在意|合适|默契|和好|冷战|吵架|暧昧|恋爱|心动|jealous|miss you|crush|love you/i.test(m.content)) return;
    try {
        if (!due(notebook(charId),m.id,Date.now())) return;
        const signs=getStellarSigns(charId);
        const turn:StellarTurn={id:m.id,revision:pactRevision(m),optIn};
        const prompt='只有你因这次相处真想偷偷测一测彼此的关系时，才在正常回复末尾、翻译外独占一行附'
            + ' [[STELLAR:{"question":"你的疑问","answer":"一句有趣的解读"}]]。'
            + (signs ? signs+'。' : '只做关系小测试。')
            + '不猜生日或星位，不当预言。想不想提起随你，平时省略标记。';
        return {turn,prompt};
    } catch { return; }
}

export async function rememberStellarSecret(charId:string,turn:StellarTurn,input:unknown,signal?:AbortSignal) {
    const note=parseStellarAction(input);
    if (!note || !Number.isSafeInteger(turn?.id) || !turn.optIn || generation(charId)!==turn.optIn) return;
    const original=await DB.getMessageById(turn.id);
    if (signal?.aborted || !original || !eligible(charId,original) || pactRevision(original)!==turn.revision
        || generation(charId)!==turn.optIn) return;
    const book=notebook(charId);
    const at=Date.now();
    if (!due(book,turn.id,at)) return;
    book.notes.unshift({...note,id:String(turn.id),at});
    book.lastAt=at;
    book.lastTurn=turn.id;
    localStorage.setItem(bookKey(charId),JSON.stringify(book));
    changed();
}

export interface StellarShare {
    charId?:string;
    title:string;
    text:string;
    kind:'daily'|'synastry'|'quiz';
    date:string;
}
export async function shareStellar(charId:string,{title,text,kind,date,charId:owner}:StellarShare):Promise<void> {
    if (owner && owner!==charId) throw new Error('这篇星笺只能分享给对应角色');
    if (!charId || !(await DB.getCharacter(charId))) throw new Error('请先选择一位聊天对象');
    if (!text.trim()) throw new Error('没有可以分享的解读');
    await DB.saveMessage({
        charId,role:'user',type:'score_card',content:'[星测] '+title,
        metadata:{scoreCard:{type:'stellar_reading_card',title,text,kind,date}},
    });
}
