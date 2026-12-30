import type { BankTransaction, SavingsGoal } from '../types';
import { addLocalDays, getLocalDateKey, parseLocalDateKey } from './localDate';
import { formatMoney, roundMoney, sumMoney } from './format';
import { shiftMealMonth } from './mealMonthly';

export type Period = 'day' | 'week' | 'month';

// Ledger dates belong to the owner, even when a companion lives in another timezone.
export function ledgerPeriod(day: string, mode: Period) {
    const month = day.slice(0, 7);
    if (mode === 'month') return { start: month + '-01', end: shiftMealMonth(month, 1) + '-01',
        prev: shiftMealMonth(month, -1) + '-01', label: month.slice(0, 4) + ' 年 ' + Number(month.slice(-2)) + ' 月' };
    const start = mode === 'week' ? addLocalDays(day, -((parseLocalDateKey(day)!.getDay() + 6) % 7)) : day;
    const end = addLocalDays(start, mode === 'week' ? 7 : 1);
    const last = addLocalDays(end, -1);
    return { start, end, prev: addLocalDays(start, mode === 'week' ? -7 : -1),
        label: mode === 'day' ? start.replaceAll('-', '.') : start.replaceAll('-', '.') + ' – ' +
            (last.slice(0, 4) === start.slice(0, 4) ? last.slice(5) : last).replaceAll('-', '.') };
}

export function ledgerCategory(tx: BankTransaction) {
    if (tx.kind === 'income') return '收入';
    if (tx.category && tx.category !== 'general') return tx.category;
    const note = (tx.note || '').replace(/\s+/g, '');
    if (/奶茶|咖啡|饮料|果汁|茶饮/.test(note)) return '饮品';
    if (/饭|餐|吃|外卖|食|火锅|烧烤|面|水果|果捞/.test(note)) return '餐饮';
    if (/打车|地铁|公交|加油|停车|出租|车票/.test(note)) return '交通';
    if (/游戏|电影|娱乐|ktv|演唱会/i.test(note)) return '娱乐';
    if (/话费|水电|房租|网费|家具/.test(note)) return '居家';
    if (/医|药|健康|体检|看病/.test(note)) return '健康';
    if (/书|课程|学习|培训|教育/.test(note)) return '学习';
    if (/买|购|淘宝|京东|商场|超市|衣服/.test(note)) return '购物';
    return '其他';
}

export function summarizeLedger(rows: BankTransaction[]) {
    const expenses = rows.filter(tx => tx.kind !== 'income');
    const sum = (list: BankTransaction[]) => sumMoney(list.map(t => t.amount));
    const spent = sum(expenses), income = sum(rows.filter(tx => tx.kind === 'income'));
    const categories = new Map<string, number>();
    const items = new Map<string, { name: string; count: number }>();
    for (const tx of expenses) {
        const key = ledgerCategory(tx);
        categories.set(key, roundMoney((categories.get(key) || 0) + tx.amount));
        const name = (tx.note || '').trim();
        if (!name) continue;
        const id = name.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
        const freq = items.get(id) || { name, count: 0 };
        freq.count++;
        items.set(id, freq);
    }
    const groups = [...categories].sort((a,b) => b[1] - a[1]).map(([label, amount]) =>
        ({ label, amount, share: spent > 0 ? amount / spent : 0 }));
    const favorite = [...items.values()].filter(i => i.count > 1).sort((a,b) => b.count - a.count)[0];
    const tea = sum(expenses.filter(tx => tx.mealTea ?? /奶\s*茶|波霸奶绿/.test(tx.note)));
    const fruit = sum(expenses.filter(tx => /果\s*捞/.test(tx.note)));
    return { expenses, spent, income, net: roundMoney(income - spent), groups, favorite, tea, fruit };
}

type Ticket = { id: string; price: number; createdAt: number; outcome?: string };
export function dissuadedAmount<T extends Ticket>(tickets: T[], rejected: (t: T) => boolean) {
    const byMonth = new Map<string, number>(), seen = new Set<string>();
    for (const t of tickets) {
        if (seen.has(t.id) || t.outcome !== 'skipped' || !rejected(t)) continue;
        const month = getLocalDateKey(new Date(t.createdAt)).slice(0, 7);
        seen.add(t.id);
        byMonth.set(month, roundMoney((byMonth.get(month) || 0) + Math.max(0, t.price)));
    }
    return byMonth;
}

export function transactionClock(tx: BankTransaction) {
    return new Date(tx.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function ledgerCSV(transactions: BankTransaction[]) {
    const quote = (text: string) => '"' + (/^\s*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
    const rows = [...transactions].sort((a,b) => b.timestamp - a.timestamp).map(tx =>
        [tx.dateStr, transactionClock(tx), tx.kind === 'income' ? '收入' : '支出', formatMoney(tx.amount),
            quote(tx.note || ''), quote(ledgerCategory(tx))].join(','));
    return '\uFEFF日期,时间,收支,金额,备注,分类\r\n' + rows.join('\r\n');
}

export function wishProgress(goal: SavingsGoal) {
    const target = Math.round(goal.targetAmount * 100);
    const saved = Math.round(goal.currentAmount * 100);
    return target > 0 ? Math.min(100, Math.max(0, Math.floor(saved * 100 / target))) : 0;
}

export function wishAmount(input: string) {
    const value = input.trim();
    if (!/^\d{1,11}(\.\d{1,2})?$/.test(value) || +value <= 0) throw new Error('请输入大于 0 的金额，最多保留两位小数');
    return roundMoney(+value);
}

// Transfers between jars and the owner's unallocated savings never create ledger income or expenses.
export function moveSavings(goal: SavingsGoal, action: 'deposit' | 'withdraw', input: string): SavingsGoal {
    const amount = wishAmount(input);
    const currentAmount = roundMoney(goal.currentAmount + (action === 'deposit' ? amount : -amount));
    if (currentAmount < 0) throw new Error('取出的金额超过了罐子里的存款');
    if (action === 'deposit' && currentAmount > goal.targetAmount) throw new Error('存入的金额超过了目标，可以先调高目标金额');
    return { ...goal, currentAmount, isCompleted: currentAmount >= goal.targetAmount };
}
