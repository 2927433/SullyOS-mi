import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB } from './db';
import { ledgerKey, type LinkChoice } from './bankLinks';
import { deleteMeal, findMeal, loadMeals, MEAL_BOOK_KEY, saveMyMeal, setMealFavorite } from './meals';
import { applyMealCleanup, previewMealCleanup } from './mealStorage';
import {
    deletePurchaseApproval, loadPurchaseApproval, PURCHASE_APPROVAL_STORAGE_KEY,
    savePurchaseApproval, updatePurchaseApproval, type PurchaseApproval,
} from './purchaseApproval';

const now = new Date(2026, 11, 31, 16, 45);
const tea = { food: '茉莉', kind: '饮品' as const, milkTea: true, time: '15:13', date: '2026-12-31' };
const ticket: PurchaseApproval = {
    id: 'copy', characterId: 'ch', status: 'rejected', item: '新外套', price: 699, reason: '旅行',
    createdAt: new Date(2026, 11, 25).getTime(), updatedAt: now.getTime(),
};
const choice = (amount = 23, options: Partial<LinkChoice> = {}): LinkChoice => ({
    amount, hiddenFrom: ['a'], expected: '', ...options,
});
const hand = {
    amount: 23, note: '下午茶', hiddenFrom: ['b'], timestamp: now.getTime(), dateStr: tea.date, category: '饮品', id: 'pig-1',
};
const buy = (patch: Partial<PurchaseApproval>, link?: LinkChoice) =>
    updatePurchaseApproval(ticket.id, current => ({ ...current!, ...patch }), link);

beforeEach(async () => {
    vi.stubGlobal('window', new EventTarget());
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    vi.stubGlobal('fetch', vi.fn(() => { throw new Error('No API for ledger sync'); }));
    await DB.deleteAsset(MEAL_BOOK_KEY);
    await DB.deleteAsset(PURCHASE_APPROVAL_STORAGE_KEY);
    for (const row of await DB.getAllTransactions()) await DB.deleteTransaction(row.id);
});
afterEach(() => {
    expect(fetch).not.toHaveBeenCalled();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('存钱罐 · 本机同步', () => {
    it('个人餐点可选入账，价格和隐藏名单不进入吃咩；改价、补记、跨月和删除更新同一笔', async () => {
        await saveMyMeal(tea);
        const [meal] = await loadMeals();
        expect(await DB.getAllTransactions()).toHaveLength(0);
        await saveMyMeal(meal, choice());
        const [row] = await DB.getAllTransactions();
        expect(row).toMatchObject({ source: 'meal', sourceId: meal.id, amount: 23, hiddenFrom: ['a'],
            timestamp: new Date(2026, 11, 31, 15, 13).getTime(), mealTea: true, category: '饮品' });
        expect(await findMeal(meal.id)).toEqual(meal);
        await saveMyMeal({ ...meal, date: '2026-09-15' }, choice(13, { expected: ledgerKey(row) }));
        expect(await DB.getAllTransactions()).toMatchObject([{ id: row.id, amount: 13, dateStr: '2026-09-15', hiddenFrom: ['a'] }]);
        await setMealFavorite(meal.id, true);
        await expect(deleteMeal(meal.id)).rejects.toThrow('收藏');
        expect(await DB.getAllTransactions()).toHaveLength(1);
        await setMealFavorite(meal.id, false);
        await deleteMeal(meal.id);
        expect(await DB.getAllTransactions()).toHaveLength(0);
    });

    it('并发同步时只记一笔，过期表单不能覆盖隐藏名单，提交失败不留下孤立餐点', async () => {
        const saves = await Promise.allSettled([saveMyMeal(tea, choice()), saveMyMeal(tea, choice())]);
        expect(saves.filter(s => s.status === 'fulfilled')).toHaveLength(1);
        const entries = await loadMeals();
        expect(entries).toHaveLength(1);
        const [row] = await DB.getAllTransactions();
        await DB.saveTransaction({ ...row, hiddenFrom: ['b'] });
        await expect(saveMyMeal({ ...entries[0], food: '新名字' }, choice(28, { expected: ledgerKey(row) }))).rejects.toThrow('变化');
        expect((await loadMeals())[0].food).toBe(tea.food);
        expect(await DB.getAllTransactions()).toMatchObject([{ amount: 23, hiddenFrom: ['b'] }]);
    });

    it('同日同价先核对，关联已有手记合并隐藏名单，取消时保留原账；也可以另记同价的第二杯', async () => {
        await DB.saveTransaction(hand);
        await expect(saveMyMeal(tea, choice())).rejects.toThrow('同金额');
        await saveMyMeal(tea, choice(23, { duplicate: hand.id }));
        const [meal] = await loadMeals();
        const [row] = await DB.getAllTransactions();
        expect(row).toMatchObject({ id: hand.id, linkedExisting: true, sourceId: meal.id, hiddenFrom: ['b', 'a'] });
        await saveMyMeal(meal, choice(23, { cancel: true, expected: ledgerKey(row) }));
        expect(await DB.getAllTransactions()).toMatchObject([{ ...hand, hiddenFrom: ['b', 'a'] }]);
        expect((await DB.getAllTransactions())[0].source).toBeUndefined();
        await saveMyMeal(tea, choice(23, { duplicate: 'new' }));
        expect(await DB.getAllTransactions()).toHaveLength(2);
    });

    it('原有代记卡不被改写，个人餐桌批量清理仅解除同步，保留账本、金额和保密选项', async () => {
        const life = { ...hand, id: 'tx-life-123' };
        await DB.saveTransaction(life);
        await saveMyMeal(tea, choice(23, { duplicate: life.id }));
        await saveMyMeal(tea, choice(15));
        expect(await DB.getAllTransactions()).toHaveLength(2);
        await applyMealCleanup(await previewMealCleanup({ owner: '' }, 'records'));
        expect(await loadMeals()).toHaveLength(0);
        const rows = await DB.getAllTransactions();
        expect(rows.every(row => !row.source)).toBe(true);
        expect(rows.find(row => row.id === life.id)).toMatchObject({ ...life, hiddenFrom: ['b', 'a'] });
        expect(rows.find(row => row.amount === 15)?.hiddenFrom).toEqual(['a']);
    });

    it('审批和标记购买都不会自动入账；明确确认后按实付和购买日入账、改价清除旧点评、取消购买撤销', async () => {
        await savePurchaseApproval(ticket);
        await expect(buy({}, choice(699))).rejects.toThrow('买了');
        await buy({ outcome: 'bought', paidPrice: 459 });
        expect(await DB.getAllTransactions()).toHaveLength(0);
        vi.setSystemTime(new Date(2027, 0, 1));
        await buy({}, choice(459));
        const [row] = await DB.getAllTransactions();
        expect(row).toMatchObject({ source: 'purchase', sourceId: ticket.id, timestamp: now.getTime(), amount: 459, hiddenFrom: ['a'] });
        await DB.saveTransaction({ ...row, review: { charId: 'ch', text: '太棒啦' } });
        await buy({ paidPrice: 319 });
        const changed = await DB.getAllTransactions();
        expect(changed).toMatchObject([{ id: row.id, amount: 319, hiddenFrom: ['a'] }]);
        expect(changed[0].review).toBeUndefined();
        await buy({ outcome: 'thinking' });
        expect(await DB.getAllTransactions()).toHaveLength(0);
        await buy({ outcome: 'bought' }, choice(319));
        await deletePurchaseApproval(ticket.id);
        expect(await DB.getAllTransactions()).toHaveLength(0);
    });

    it('跨入口沿用已有餐单，无额外流水。无效关联回滚实付修改，不泄露角色设定', async () => {
        await saveMyMeal(tea, choice());
        const [row] = await DB.getAllTransactions();
        await savePurchaseApproval({ ...ticket, outcome: 'bought', paidPrice: 23 });
        await expect(buy({ paidPrice: 41 }, choice(41, { duplicate: 'gone' }))).rejects.toThrow('变化');
        expect((await loadPurchaseApproval(ticket.id))?.paidPrice).toBe(23);
        await buy({}, choice(23, { duplicate: row.id, hiddenFrom: ['b'] }));
        expect(await DB.getAllTransactions()).toMatchObject([{ ...row, hiddenFrom: ['a', 'b'] }]);
        expect(await loadPurchaseApproval(ticket.id)).not.toHaveProperty('hiddenFrom');
    });
});
