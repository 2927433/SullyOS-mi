// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB } from './db';
import { dailyFor, editEntry, loadBook, UnsavedReading, writeReading } from './stellarBook';
import { getStellarSigns, readBirth, writeBirth } from './stellarSigns';

const oldHistory = 'sullyos_mi_nuomi_star_history';
const oldSelf = 'sullyos_mi_nuomi_star_birthdate';
const oldOthers = 'sullyos_mi_nuomi_char_birthdates';
const key = 'stellar_book_v1';
const owners = [{id:'first',name:'青禾'}, {id:'second',name:'青禾'}, {id:'third',name:'晚星'}];
const daily = {kind:'daily',date:'2026-12-30',title:'今日星笺'} as const;
const quiz = {kind:'quiz',date:daily.date,title:'你最想去哪儿？'} as const;
const legacy = [
    {id:'a',kind:'daily',createdAt:'2026/12/30 14:05:10',title:'今日',text:'旧星笺',charName:'青禾',userBirthDate:'1998-01-02'},
    {id:'a',kind:'synastry',createdAt:'2025年3月2日 10:00',title:'旧合盘',text:'有两个青禾',charName:'青禾'},
    {id:'c',kind:'synastry',createdAt:'2024-02-29 11:30',title:'小故事',text:'那年的月亮',charName:'晚星'},
];

// Keep the project's real DB.mutateAsset path. Each call has its own IDB
// transaction, including concurrent tabs entering before the first migration.
beforeEach(async()=>{
    localStorage.clear();
    await DB.deleteAsset(key);
});
afterEach(()=>vi.restoreAllMocks());

describe('星测 · 星光收藏册和生日档案',()=>{
    it('回读旧生日，按角色 ID 覆盖资料，主动清空后不再读回旧值',()=>{
        localStorage.setItem(oldSelf,'2004-04-22');
        localStorage.setItem(oldOthers,JSON.stringify({first:'1990-01-11',second:'07-10',third:'2001-02-29'}));
        expect(readBirth()).toEqual({date:'2004-04-22'});
        expect(readBirth('first')).toEqual({date:'1990-01-11'});
        expect(readBirth('second')).toEqual({date:'07-10'});
        expect(readBirth('third')).toEqual({date:''});
        expect(getStellarSigns('first')).toBe('你是摩羯座，对方是金牛座');
        writeBirth('first',{date:'03-21'},'白羊座');
        expect(getStellarSigns('first')).toBe('你是白羊座，对方是金牛座');
        expect(getStellarSigns('second')).toBe('你是巨蟹座，对方是金牛座');
        writeBirth('first',{date:''});
        expect(readBirth('first').date).toBe('');
        expect(getStellarSigns('first')).toBe('');
        writeBirth(undefined,{date:''});
        expect(readBirth().date).toBe('');
        expect(getStellarSigns('second')).toBe('');
        expect(localStorage.getItem(oldSelf)).toBe('2004-04-22');
    });

    it('首次同时打开只迁移一份，重名历史不强配角色，删除后不再回填旧记录',async()=>{
        localStorage.setItem(oldSelf,'2004-04-22');
        localStorage.setItem(oldHistory,JSON.stringify(legacy));
        const [rows,other] = await Promise.all([loadBook(owners),loadBook(owners)]);
        expect(rows).toEqual(other);
        expect(rows).toHaveLength(3);
        expect(new Set(rows.map(e=>e.id)).size).toBe(3);
        expect(rows[0]).toMatchObject({date:daily.date,legacy:true,text:'旧星笺'});
        expect(rows[0].charName).toBeUndefined();
        expect(rows[1]).toMatchObject({charName:'青禾',date:'2025-03-02'});
        expect(rows[1].charId).toBeUndefined();
        expect(rows[2]).toMatchObject({charName:'晚星',charId:'third',date:'2024-02-29'});
        const generate = vi.fn(async()=>'无需生成');
        expect(await writeReading(daily,generate)).toEqual(rows[0]);
        expect(generate).not.toHaveBeenCalled();
        await editEntry(rows[2].id,'keep');
        await editEntry(rows[0].id,'remove');
        const fresh = await loadBook(owners.slice(1));
        expect(fresh).toHaveLength(2);
        expect(fresh[0].charId).toBeUndefined();
        expect(fresh[1].kept).toBe(true);
        for (const row of fresh) await editEntry(row.id,'remove');
        expect(await loadBook(owners)).toEqual([]);
        expect(localStorage.getItem(oldHistory)).toBe(JSON.stringify(legacy));
        expect(readBirth().date).toBe('2004-04-22');
    });

    it('历史解析失败时保留原文，再次打开仍可完成迁移',async()=>{
        localStorage.setItem(oldHistory,'[{"kind":"synastry"}]');
        await expect(loadBook(owners)).rejects.toThrow();
        expect(await DB.getAsset(key)).toBeNull();
        expect(localStorage.getItem(oldHistory)).toBe('[{"kind":"synastry"}]');
        localStorage.setItem(oldHistory,JSON.stringify(legacy));
        expect(await loadBook(owners)).toHaveLength(3);
    });

    it('不限三条，同名角色分别保存；并发加星、移除、写入互不覆盖',async()=>{
        await loadBook(owners);
        const notes = await Promise.all(Array.from({length:6},(_,i)=>{
            const person=owners[i%2];
            return writeReading({...quiz,charId:person.id,charName:person.name},async()=>'第'+i+'则');
        }));
        await Promise.all([editEntry(notes[0].id,'keep'),editEntry(notes[1].id,'remove'),
            writeReading(daily,async()=>'云隙')]);
        const rows = await loadBook(owners);
        expect(rows).toHaveLength(6);
        expect(rows.find(r=>r.id===notes[0].id)?.kept).toBe(true);
        expect(rows.filter(r=>r.charId==='first')).toHaveLength(3);
        expect(rows.filter(r=>r.charId==='second')).toHaveLength(2);
        expect(rows.some(r=>r.id===notes[1].id)).toBe(false);
        expect(dailyFor(rows,daily.date)?.text).toBe('云隙');
        expect((await editEntry(notes[0].id,'keep')).find(e=>e.id===notes[0].id)?.kept).toBe(false);
    });
});

describe('星测 · 同日一次，失败可重试',()=>{
    it('请求中重新打开可阻止重复扣费，次日仍可生成，旧日返回后仍按原日期存档',async()=>{
        await loadBook(owners);
        let finish!: (value:string)=>void;
        const first = writeReading(daily,()=>new Promise(resolve=>{finish=resolve;}));
        await vi.waitFor(()=>expect(finish).toBeTypeOf('function'));
        expect(await loadBook(owners)).toEqual([]);
        const second = vi.fn(async()=>'次日');
        await expect(writeReading(daily,second)).rejects.toThrow('正在书写');
        expect(second).not.toHaveBeenCalled();
        const next = {...daily,date:'2026-12-31'};
        await writeReading(next,second);
        finish(' 昨日 ');
        expect((await first).text).toBe('昨日');
        const rows = await loadBook(owners);
        expect(dailyFor(rows,next.date)?.text).toBe('次日');
        expect((await writeReading(daily,second)).text).toBe('昨日');
        expect(second).toHaveBeenCalledTimes(1);
    });

    it('已过期的同日响应不能复活另一个窗口删除的星笺',async()=>{
        await loadBook(owners);
        let finish!:(v:string)=>void;
        const first=writeReading(daily,()=>new Promise(resolve=>{finish=resolve}));
        await vi.waitFor(()=>expect(finish).toBeTypeOf('function'));
        vi.spyOn(Date,'now').mockReturnValue(Date.now()+241000);
        const latest=await writeReading(daily,async()=>'新笺');
        await editEntry(latest.id,'remove');
        finish('已过期的回答');
        await expect(first).rejects.toBeInstanceOf(UnsavedReading);
        expect(await loadBook(owners)).toEqual([]);
    });

    it('连接失败或正文为空时释放占用，仅手动重试再次调用',async()=>{
        await loadBook(owners);
        const generate = vi.fn(async()=>'终于等到星星').mockRejectedValueOnce(new Error('连接失败')).mockResolvedValueOnce(' ');
        await expect(writeReading(daily,generate)).rejects.toThrow('连接失败');
        expect(generate).toHaveBeenCalledTimes(1);
        await expect(writeReading(daily,generate)).rejects.toThrow('没有收到解读');
        expect(await loadBook(owners)).toEqual([]);
        expect((await writeReading(daily,generate)).text).toBe('终于等到星星');
        expect(generate).toHaveBeenCalledTimes(3);
    });

    it('上次未正常退出且占用已过期可重试，落盘失败仍能取回原文',async()=>{
        await DB.saveAsset(key,JSON.stringify({entries:[],pending:{[daily.date]:{id:'stale',until:Date.now()-1}}}));
        const read=vi.fn(async()=>{
            vi.spyOn(DB,'mutateAsset').mockRejectedValueOnce(new Error('quota'));
            return '尚未收藏的星笺';
        });
        const error=await writeReading(daily,read).catch(e=>e);
        expect(error).toBeInstanceOf(UnsavedReading);
        expect(error.entry).toMatchObject({...daily,text:'尚未收藏的星笺'});
        expect(read).toHaveBeenCalledTimes(1);
        expect(await loadBook(owners)).toHaveLength(0);
        expect((await writeReading(daily,async()=>'重试')).text).toBe('重试');
    });
});
