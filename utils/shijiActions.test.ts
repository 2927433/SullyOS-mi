import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import { DB } from './db';
import { MEAL_BOOK_KEY, MEAL_EVENT, MEAL_LIBRARY_EVENT, readMealBook } from './meals';
import { monthlyTreats } from './mealMonthly';
import { commitShijiOrder, loadShijiOrders, makeShijiOrder, parseShijiCatalog } from './shiji';
import { applyShijiChatAction, buildShijiChatPrompt, isShijiGiftingEnabled, setShijiGiftingEnabled } from './shijiActions';
import { SHIJI_ORDERS, shijiOrderStatus, type ShijiChatAction } from './shijiTypes';

const a = { id: 'sender-a', name: '阿舟', customTimezoneEnabled: true, customTimezone: 'America/New_York' } as CharacterProfile;
const b = { id: 'sender-b', name: '小晚' } as CharacterProfile;
const gift: ShijiChatAction = { action: 'gift', mode: 'food', name: '红豆汤', price: 12.3, note: '记得趁热喝。' };
const food = () => makeShijiOrder([{ item: parseShijiCatalog('[{"name":"热汤面","price":8.8}]', 'food')[0], quantity: 1 }], 'food', a);
const card = async (id: number) => (await DB.getMessageById(id))!;
const at = Date.parse('2026-01-10T03:25:00Z');
const act = (action: ShijiChatAction['action'], orderId: string, charId = a.id) =>
    applyShijiChatAction(charId, { action, orderId }, { timestamp: at });

beforeEach(async () => {
    localStorage.clear();
    await DB.deleteAsset(SHIJI_ORDERS);
    await DB.deleteAsset(MEAL_BOOK_KEY);
    await DB.saveCharacter(a);
    await DB.saveCharacter(b);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('拾集双向送礼', () => {
    it('默认关闭，只为单独开启的角色提供本轮可选动作，关闭时丢弃在途的主动赠礼', async () => {
        expect(isShijiGiftingEnabled(a.id)).toBe(false);
        expect(await buildShijiChatPrompt(a.id, [])).toBe('');
        setShijiGiftingEnabled(a.id, true);
        expect(await buildShijiChatPrompt(a.id, [])).toContain('不为送而送');
        expect(await buildShijiChatPrompt(b.id, [])).toBe('');
        expect(await applyShijiChatAction(b.id, gift)).toBeNull();
        setShijiGiftingEnabled(a.id, false);
        expect(await applyShijiChatAction(a.id, gift)).toBeNull();
        expect(await loadShijiOrders()).toHaveLength(0);
    });

    it('并发、同轮不同商品、稍后重放和短时间重复商品都只产生一张助手卡片，隔离角色，不触发额外调用', async () => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'));
        const events = new EventTarget();
        vi.stubGlobal('window', events);
        const changed = vi.fn();
        events.addEventListener('shiji-orders-changed', changed);
        setShijiGiftingEnabled(a.id, true);
        const options = { deliveryId: 'inst:123', inheritMeta: { source: 'instant' }, timestamp: at };
        const results = await Promise.all([0, 1].map(() => applyShijiChatAction(a.id, gift, options)));
        expect(results.filter(Boolean)).toHaveLength(1);
        const order = results.find(Boolean)!;
        expect(order).toMatchObject({ mode: 'food', senderId: a.id, senderName: a.name, recipientId: '', totalCents: 1230 });
        expect(await applyShijiChatAction(a.id, { ...gift, name: '热汤面' }, { ...options, timestamp: at + 86400000 })).toBeNull();
        expect(await applyShijiChatAction(a.id, gift, { timestamp: at + 1000 })).toBeNull();
        expect(await loadShijiOrders()).toHaveLength(1);
        expect((await readMealBook()).entries).toHaveLength(0);
        expect(changed).toHaveBeenCalledOnce();
        expect(changed.mock.calls[0][0].detail).toEqual(order);
        const msg = await card(order.sharedMessageId!);
        expect(msg).toMatchObject({ role: 'assistant', timestamp: at, charId: a.id, metadata: { source: 'instant', shijiOrder: { id: order.id } } });
        expect(msg.content).toContain('你送给对方');
        expect(msg.content).toContain(gift.note);
        expect(await act('eat', order.id)).toBeNull();
        expect(await act('receive', order.id, b.id)).toBeNull();
        setShijiGiftingEnabled(b.id, true);
        expect(await applyShijiChatAction(b.id, gift, options)).toMatchObject({ senderId: b.id });
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('拒绝不存在的角色、取消的请求、格式异常的礼物和价格', async () => {
        setShijiGiftingEnabled('deleted', true);
        expect(await applyShijiChatAction('deleted', gift)).toBeNull();
        setShijiGiftingEnabled(a.id, true);
        const signal = AbortSignal.abort();
        expect(await applyShijiChatAction(a.id, gift, { signal })).toBeNull();
        for (const bad of [{ mode: 'bad' }, { name: ' ' }, { price: -1 }, { price: 0.001 }, { price: NaN }, { price: Infinity }]) {
            expect(await applyShijiChatAction(a.id, { ...gift, ...bad } as ShijiChatAction)).toBeNull();
        }
        expect(await loadShijiOrders()).toHaveLength(0);
    });
});

describe('拾集已分享订单', () => {
    it('开关关闭仍可回应已分享的用户订单。过滤其他角色、隐藏卡片与上下文外订单', async () => {
        const order = await commitShijiOrder(food(), true);
        const msg = await card(order.sharedMessageId!);
        const prompt = await buildShijiChatPrompt(a.id, [msg]);
        expect(shijiOrderStatus(msg.metadata.shijiOrder)).toBe(shijiOrderStatus(order));
        expect(prompt).toContain(order.id);
        expect(prompt).not.toContain('"gift"');
        expect(await buildShijiChatPrompt(a.id, [])).toBe('');
        expect(await buildShijiChatPrompt(b.id, [msg])).toBe('');
        expect(await buildShijiChatPrompt(a.id, [{ ...msg, metadata: { ...msg.metadata, hidden: true } }])).toBe('');
        expect(await buildShijiChatPrompt(a.id, [{ ...msg, groupId: 'group' }])).toBe('');
        expect(await act('eat', order.id, b.id)).toBeNull();
        expect(await act('accept', order.id)).toBeNull();
        const unshared = await commitShijiOrder(food(), false);
        expect(await act('eat', unshared.id)).toBeNull();
    });

    it('明确吃过才入角色餐桌，按角色时区，更新已有卡片，重复并发不重复记账，也不唤醒生成 API', async () => {
        const events = new EventTarget();
        vi.stubGlobal('window', events);
        const refresh = vi.fn(), wake = vi.fn();
        events.addEventListener(MEAL_LIBRARY_EVENT, refresh);
        events.addEventListener(MEAL_EVENT, wake);
        const order = await commitShijiOrder({ ...food(), wrapping: '牛皮纸袋' }, true);
        expect((await card(order.sharedMessageId!)).content).toContain('牛皮纸袋');
        const receipt = await act('receive', order.id);
        expect(shijiOrderStatus(receipt!)).toBe('已签收');
        expect(await act('receive', order.id)).toBeNull();
        expect((await readMealBook()).entries).toHaveLength(0);
        const both = await Promise.all([act('eat', order.id), act('eat', order.id)]);
        expect(both.filter(Boolean)).toHaveLength(1);
        const [updated] = await loadShijiOrders();
        expect(updated).toMatchObject({ eatenAt: at, receivedAt: at });
        const original = await card(order.sharedMessageId!);
        expect(original.metadata.shijiOrder).toEqual(updated);
        expect(original.content).toContain('已吃过');
        expect(await buildShijiChatPrompt(a.id, [original])).toBe('');
        expect((await readMealBook()).entries).toEqual([expect.objectContaining({
            charId: a.id, food: '热汤面', kind: '夜宵', date: '2026-01-09', time: '22:25',
        })]);
        expect(refresh).toHaveBeenCalledOnce();
        expect(wake).not.toHaveBeenCalled();
    });

    it('混合订单分开记餐，水果捞进入水果篮，奶茶按杯数计，甜点和轻食单独分类', async () => {
        const items = parseShijiCatalog(JSON.stringify(['芒果水果捞', '西瓜', '茉莉奶茶', '橙汁', '草莓蛋糕', '牛肉沙拉']
            .map(name => ({ name, price: 12, category: name === '橙汁' ? '饮品' : '餐食' }))), 'food');
        const order = await commitShijiOrder(makeShijiOrder(items.map(item => ({
            item, quantity: item.name.includes('奶茶') ? 2 : 1,
        })), 'food', a), true);
        await act('eat', order.id);
        const { entries } = await readMealBook();
        expect(entries).toHaveLength(6);
        expect(Object.fromEntries(entries.map(m => [m.food, m.kind]))).toEqual({
            芒果水果捞: '水果', 西瓜: '水果', 茉莉奶茶: '饮品', 橙汁: '饮品', 草莓蛋糕: '甜品', 牛肉沙拉: '轻食',
        });
        expect(monthlyTreats(entries)).toMatchObject({ fruitCount: 2, teaCount: 1, cups: 2 });
    });

    it.each(['accept','decline'] as const)('代付人仅有代付决定权，%s 后不重复处理', async decision => {
        const order = await commitShijiOrder({ ...food(), paymentRequest: { payerId: b.id, payerName: b.name } }, true);
        expect(await act('receive', order.id, b.id)).toBeNull();
        expect(await act('eat', order.id)).toBeNull();
        expect(await act('accept', order.id)).toBeNull();
        const saved = await act(decision, order.id, b.id);
        expect(saved?.paymentRequest?.decision).toBe(decision);
        expect(await act('accept', order.id, b.id)).toBeNull();
        expect(await act('decline', order.id, b.id)).toBeNull();
        expect(await act('eat', order.id, b.id)).toBeNull();
        const msg = await card(order.sharedMessageId!);
        expect(msg.metadata.shijiOrder).toEqual(saved);
        expect(msg.content).toContain(decision === 'accept' ? '已同意代付' : '已婉拒代付');
        expect(await buildShijiChatPrompt(b.id, [msg])).toBe('');
    });

    it('可以送普通礼物，未收到时不假定已经签收，也不会记入吃咩', async () => {
        setShijiGiftingEnabled(a.id, true);
        const saved = await applyShijiChatAction(a.id, { ...gift, mode: 'goods', name: '小熊摆件' });
        expect(saved).toMatchObject({ mode: 'goods', senderId: a.id });
        expect(shijiOrderStatus(saved!)).toBe('已寄出');
        const order = await commitShijiOrder(makeShijiOrder([{
            item: parseShijiCatalog('[{"name":"围巾","price":30}]', 'goods')[0], quantity: 1,
        }], 'goods', a), true);
        expect(await act('eat', order.id)).toBeNull();
        expect(await act('receive', order.id)).toMatchObject({ receivedAt: at });
        expect(await act('eat', order.id)).toBeNull();
        expect((await readMealBook()).entries).toHaveLength(0);
    });

    it('餐桌存储异常时订单和原卡片一起回滚', async () => {
        const order = await commitShijiOrder(food(), true);
        await DB.saveAssetRaw(MEAL_BOOK_KEY, 'bad data');
        await expect(act('eat', order.id)).rejects.toThrow();
        expect((await loadShijiOrders())[0].eatenAt).toBeUndefined();
        expect((await card(order.sharedMessageId!)).metadata.shijiOrder.eatenAt).toBeUndefined();
        expect(await DB.getAssetRaw(MEAL_BOOK_KEY)).toBe('bad data');
    });
});
