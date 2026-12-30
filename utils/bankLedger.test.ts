import { describe, it, expect, afterEach } from 'vitest';
import { DB } from './db';
import { buildLifeRecordInjection, executeLifeDirectives, lifeToday } from './lifeRecords';
import { attachReview, changeBankEntry, looksLikeSameEntry, savedPoints, spentOn, visibleExpenses, wantsReview } from './bankLedger';
import type {BankTransaction, CharacterProfile} from '../types';

const today = lifeToday();
const a = {id:'alice', name:'阿黎',lifeRecordEnabled:true} as CharacterProfile;
const b = {...a,id:'bob',name:'时雨'};
const normal:BankTransaction = {id:'1',category:'general',note:'水果捞',amount:18,timestamp:Date.now(),dateStr:today};
const secret:BankTransaction = {...normal,id:'2',note:'限量徽章',amount:63,hiddenFrom:['alice']};
const income:BankTransaction = {...normal,id:'3',note:'稿费',kind:'income',amount:400};
const rows = [normal,secret,income];
const reply = {charId:'alice',text:'看起来很好吃！'};
afterEach(async()=>{for(const t of await DB.getAllTransactions())await DB.deleteTransaction(t.id)});

describe('喵喵账本',()=>{
  it('保留老支出，隐藏只改变搭子看到的部分，收入不影响 AP',()=>{
    expect(spentOn(rows,today)).toBe(81);
    expect(savedPoints(rows,today,100)).toBe(19);
    expect(savedPoints([income],today,100)).toBe(0);
    expect(visibleExpenses(rows,a.id)).toEqual([normal]);
    expect(visibleExpenses(rows,b.id)).toEqual([normal,secret]);
    expect(looksLikeSameEntry(normal,{...normal,id:'4'})).toBe(true);
    expect(looksLikeSameEntry(normal,{...normal,id:'5',kind:'income'})).toBe(false);
  });
  it('没有搭子、安静、已评或隐藏的都不自动评价，偶尔聊聊只计算可见的支出',()=>{
    expect(wantsReview('always','',normal,rows,100)).toBe(false);
    expect(wantsReview('always',a.id,secret,rows,100)).toBe(false);
    expect(wantsReview('always',b.id,secret,rows,100)).toBe(true);
    expect(wantsReview('quiet',b.id,secret,rows,100)).toBe(false);
    expect(wantsReview('always',a.id,{...normal,review:reply},rows,100)).toBe(false);
    expect(wantsReview('sometimes',a.id,normal,rows,70)).toBe(false);
    expect(wantsReview('sometimes',b.id,normal,rows,70)).toBe(true);
    expect(wantsReview('sometimes',a.id,{...normal,id:'4'},rows,100)).toBe(true);
    expect(wantsReview('sometimes',a.id,{...normal,id:'4'},[{...normal,review:reply}],100)).toBe(false);
  });
  it('私聊与主动消息先过滤再合计，重复代记不会泄漏或新增',async()=>{
    for (const t of rows) await DB.saveTransaction(t);
    for(const forFirePack of [false,true]){
      const visible=await buildLifeRecordInjection(b,'小桃',{forFirePack});
      expect(visible).toContain('限量徽章');
      expect(visible).toContain('合计 81');
      const personal=await buildLifeRecordInjection(a,'小桃',{forFirePack});
      expect(personal).toContain('合计 18');
      expect(personal).not.toMatch(/限量徽章|稿费|合计 81/);
    }
    await executeLifeDirectives('[[LIFE:EXPENSE|63|限量徽章]]',a,()=>{});
    expect(await DB.getAllTransactions()).toHaveLength(3);
    expect(await DB.getMessagesByCharId(a.id,true)).toHaveLength(0);
  });
  it('迟到的点评不能恢复删除的、已隐藏或改价的账',async()=>{
    await DB.saveTransaction(normal);
    await changeBankEntry(normal.id,t=>({...t,hiddenFrom:[a.id]}));
    expect(await attachReview(normal,reply)).toBeNull();
    await changeBankEntry(normal.id,t=>({...t,hiddenFrom:[],amount:33}));
    expect(await attachReview(normal,reply)).toBeNull();
    expect((await DB.getAllTransactions())[0].amount).toBe(33);
    await DB.deleteTransaction(normal.id);
    expect(await attachReview(normal,reply)).toBeNull();
    expect(await DB.getAllTransactions()).toHaveLength(0);
  });
});
