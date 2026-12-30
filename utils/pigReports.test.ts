import { describe, expect, it } from 'vitest';
import type { BankTransaction, SavingsGoal } from '../types';
import { dissuadedAmount, ledgerCSV, ledgerPeriod, moveSavings, summarizeLedger, wishAmount, wishProgress } from './pigReports';

const row = (note: string, amount: number, changes: Partial<BankTransaction> = {}): BankTransaction =>
  ({ id: note, note, amount, category: 'general', timestamp: 0, dateStr: '2026-12-31', ...changes });
const goal: SavingsGoal = {
  id: 'g', name: '机票', targetAmount: 0.3, currentAmount: 0.1, icon: '🎁', isCompleted: false,
};

describe('存钱罐账本', () => {
  it('按本地日历日、周一和每月第一天界定范围，跨年与闰日不漏账', () => {
    expect(ledgerPeriod('2024-02-29', 'day')).toMatchObject({ start:'2024-02-29', end:'2024-03-01' });
    expect(ledgerPeriod('2024-03-31', 'month')).toMatchObject({ prev:'2024-02-01', start:'2024-03-01', end:'2024-04-01' });
    expect(ledgerPeriod('2027-01-03', 'week')).toMatchObject({ start:'2026-12-28', end:'2027-01-04' });
    expect(ledgerPeriod('2027-01-04', 'week')).toMatchObject({ start:'2027-01-04', end:'2027-01-11' });
  });
  it('真实账本保留隐藏支出，收入不混入消费，分类优先使用吃咩的奶茶标记', () => {
    const info = summarizeLedger([
      row('水果捞', 0.1), row('水果 捞', 0.2, { hiddenFrom: ['a'] }),
      row('奶茶味饼干', 4, { mealTea: false, category:'餐饮' }), row('芒芒甘露', 5.77, { mealTea: true, category:'饮品' }),
      row('奶茶店工资', 101, { kind:'income' }),
    ]);
    expect(info).toMatchObject({ spent:10.07, income:101, net:90.93, tea:5.77,
      favorite:{ name:'水果捞', count:2 } });
    expect(info.fruit).toBe(0.3);
    expect(info.groups.map(x => x.label)).toEqual(['饮品','餐饮']);
    expect(info.groups.reduce((sum,g) => sum+g.share,0)).toBeCloseTo(1);
  });
  it('按申请月份汇总劝退价格，一张小票只算一次', () => {
    const t = { id:'1', outcome:'skipped', price:49.98, reject:true, createdAt:new Date(2026,11,31,23,59).getTime() };
    const totals = dissuadedAmount([t, t, { ...t, id:'2', outcome:'bought' }, { ...t, id:'3', reject:false },
        { ...t,id:'4',createdAt:new Date(2027,0,1).getTime() }], item => item.reject);
    expect([...totals]).toEqual([['2026-12',49.98],['2027-01',49.98]]);
  });
  it('导出保留原顺序，正确引用表格字符，不写入角色信息', () => {
    const items = [row('=SUM(1,2)',8,{hiddenFrom:['秘密角色']}), row('一本"书"',3,{kind:'income',timestamp:1})];
    const csv = ledgerCSV(Object.freeze(items) as BankTransaction[]);
    expect(csv).toContain('"\'=SUM(1,2)"');
    expect(csv).toContain('收入,3,"一本""书"""');
    expect(csv).not.toContain('秘密角色');
  });
});

describe('心愿罐', () => {
  it('按分存入与取出，达成后也能取出，百分比不提前四舍五入', () => {
    const done = moveSavings(goal, 'deposit','0.20');
    expect(done).toMatchObject({ currentAmount:0.3, isCompleted:true });
    expect(wishProgress(done)).toBe(100);
    expect(moveSavings(done,'withdraw','0.30')).toMatchObject({ currentAmount:0,isCompleted:false });
    expect(wishProgress({ ...goal,targetAmount:100,currentAmount:99.99 })).toBe(99);
    expect(wishProgress({ ...goal,targetAmount:100,currentAmount:24.99 })).toBe(24);
  });
  it('拒绝无效金额、过存和超额取出，保留原余额', () => {
    for (const text of ['-1','0','1e2','1.000','', 'NaN', '123456789012']) expect(() => wishAmount(text)).toThrow();
    expect(() => moveSavings(goal,'withdraw','0.11')).toThrow(/取出/);
    expect(() => moveSavings(goal,'deposit','0.21')).toThrow(/存入/);
    expect(goal.currentAmount).toBe(0.1);
  });
});
