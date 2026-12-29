import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, Message } from '../types';
import { DB } from './db';
import { MEAL_BOOK_KEY, type Meal } from './meals';
import { commitShijiOrder, loadShijiOrders, makeShijiOrder, shijiMealReference } from './shiji';
import { applyShijiChatAction, setShijiGiftingEnabled } from './shijiActions';
import {
    addToBag, canSaveShijiIdea, claimLegacyFood, filterShijiOrders,
    readShijiShelf, saveShijiIdea, updateShijiShelf, windowGoods,
} from './shijiShop';
import { SHIJI_ORDERS, shijiCartKey, type ShijiLine } from './shijiTypes';

const a = { id: 'shop-a', name: '阿舟', customTimezoneEnabled: true, customTimezone: 'America/New_York' } as CharacterProfile;
const b = { id: 'shop-b', name: 'May' } as CharacterProfile;
const gift = { item: windowGoods.goods[0], quantity: 2 };
const food = { item: windowGoods.food[0], quantity: 1 };
const add = (owner: string, ...lines: ShijiLine[]) => updateShijiShelf(owner, s => addToBag(s, lines));
const shares = async (id: string) =>
    (await DB.getMessagesByCharId(a.id)).filter(m => m.metadata?.shijiOrder?.id === id);

beforeEach(async () => {
    localStorage.clear();
    for (const key of [
        SHIJI_ORDERS, MEAL_BOOK_KEY, 'shiji_cart_v1', 'shiji_catalog_v1',
        ...['', a.id, b.id].flatMap(id => ['shiji_shelf_v2:' + id, shijiCartKey(id, 'goods'), shijiCartKey(id, 'food')]),
    ]) await DB.deleteAsset(key);
    await DB.saveCharacter(a);
    await DB.saveCharacter(b);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('拾集旧版购物袋', () => {
    it('旧货架、礼袋、餐袋只对自己可见，旧礼袋可直接结算，重开不会从 v1 重新装入', async () => {
        await DB.saveAssetRaw('shiji_cart_v1', [gift, food]);
        const catalog = { goods: [gift.item], food: [food.item] };
        await DB.saveAssetRaw('shiji_catalog_v1', catalog);
        const mine = await readShijiShelf('');
        expect(mine.catalogs).toEqual(catalog);
        expect(mine.bags).toEqual({ goods: [gift], food: [food] });
        expect(await readShijiShelf(a.id)).toMatchObject({
            catalogs: { goods: [], food: [] }, bags: { goods: [], food: [] },
        });
        const order = makeShijiOrder(mine.bags.goods, 'goods', undefined);
        await commitShijiOrder(order, false, true);
        expect((await readShijiShelf('')).bags).toEqual({ goods: [], food: [food] });
        expect(await DB.getAssetRaw('shiji_cart_v1')).toEqual([gift, food]);
        expect(await loadShijiOrders()).toEqual([order]);
    });

    it('明确选择收餐人后才合并旧餐袋，并发转入不会重复，结算保留双方的礼袋', async () => {
        await DB.saveAssetRaw('shiji_cart_v1', [gift, food]);
        await add(a.id, gift, food);
        await expect(claimLegacyFood('')).rejects.toThrow();
        await Promise.all([claimLegacyFood(a.id), claimLegacyFood(a.id)]);
        const merged = await readShijiShelf(a.id);
        expect(merged.bags).toEqual({ goods: [gift], food: [{ ...food, quantity: 2 }] });
        expect((await readShijiShelf('')).bags).toEqual({ goods: [gift], food: [] });
        await commitShijiOrder(makeShijiOrder(merged.bags.food, 'food', a), true, true);
        expect((await readShijiShelf(a.id)).bags).toEqual({ goods: [gift], food: [] });
        expect((await readShijiShelf('')).bags).toEqual({ goods: [gift], food: [] });
        expect((await readShijiShelf(b.id)).bags.food).toEqual([]);
        expect(await DB.getAssetRaw('shiji_cart_v1')).toEqual([gift, food]);
    });

    it('转入超量时完整回滚，两份旧菜品和原袋的数量都不改变', async () => {
        const first = { item: windowGoods.food[1], quantity: 1 };
        await DB.saveAssetRaw('shiji_cart_v1', [first, food]);
        await add(a.id, { ...food, quantity: 99 });
        await expect(claimLegacyFood(a.id)).rejects.toThrow('99');
        expect((await readShijiShelf('')).bags.food).toEqual([first, food]);
        expect((await readShijiShelf(a.id)).bags.food).toEqual([{ ...food, quantity: 99 }]);
    });
});

describe('拾集分角色下单', () => {
    it('同款并发加入不丢失，给某人买礼物只清该人的礼袋，保留餐袋和其他购物空间', async () => {
        await Promise.all([add(a.id, gift), add(a.id, gift), add(a.id, food), add(b.id, gift), add('', gift)]);
        const current = await readShijiShelf(a.id);
        expect(current.bags.goods).toEqual([{ ...gift, quantity: 4 }]);
        const order = makeShijiOrder(current.bags.goods, 'goods', a);
        const [one, two] = await Promise.all([commitShijiOrder(order, true, true), commitShijiOrder(order, true, true)]);
        expect(one.sharedMessageId).toBe(two.sharedMessageId);
        expect(await shares(order.id)).toHaveLength(1);
        expect(await loadShijiOrders()).toHaveLength(1);
        expect((await readShijiShelf(a.id)).bags).toEqual({ goods: [], food: [food] });
        expect((await readShijiShelf(b.id)).bags.goods).toEqual([gift]);
        expect((await readShijiShelf('')).bags.goods).toEqual([gift]);
    });

    it('结算前数量被另一窗口修改，订单、聊天卡片都不写入，保留最新购物袋', async () => {
        const { bags } = await add(a.id, food);
        const order = makeShijiOrder(bags.food, 'food', a);
        await add(a.id, food);
        await expect(commitShijiOrder(order, true, true)).rejects.toThrow();
        expect(await loadShijiOrders()).toEqual([]);
        expect(await shares(order.id)).toEqual([]);
        expect((await readShijiShelf(a.id)).bags.food).toEqual([{ ...food, quantity: 2 }]);
    });

    it('两个独立确认操作争用同一份购物袋，只允许一笔订单和一次分享成功', async () => {
        const { bags } = await add(a.id, gift);
        const jobs = [1, 2].map(() => commitShijiOrder(makeShijiOrder(bags.goods, 'goods', a), true, true));
        const results = await Promise.allSettled(jobs);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const orders = await loadShijiOrders();
        expect(orders).toHaveLength(1);
        expect(await shares(orders[0].id)).toHaveLength(1);
        expect((await readShijiShelf(a.id)).bags.goods).toEqual([]);
    });

    it('再来一单只放入购物袋。旧订单的重试、后续分享都不再清空新放入的同款商品', async () => {
        const { bags } = await add(a.id, gift);
        const order = await commitShijiOrder(makeShijiOrder(bags.goods, 'goods', a), false, true);
        await add(a.id, ...order.lines);
        expect(await loadShijiOrders()).toEqual([order]);
        expect(await shares(order.id)).toEqual([]);
        await commitShijiOrder(order, false, true);
        await commitShijiOrder(order, true);
        expect((await readShijiShelf(a.id)).bags.goods).toEqual([gift]);
        expect(await shares(order.id)).toHaveLength(1);
        expect(await loadShijiOrders()).toHaveLength(1);
    });

    it('已收到的礼物不能代发，即便伪装为同 ID 用户订单，也不得覆盖原订单或清空自己的袋子', async () => {
        setShijiGiftingEnabled(a.id, true);
        const incoming = (await applyShijiChatAction(a.id, { action: 'gift', mode: 'goods', name: '信纸', price: 5 }))!;
        expect(incoming.senderId).toBe(a.id);
        await expect(commitShijiOrder(incoming, true)).rejects.toThrow('不能');
        const { bags } = await add(a.id, gift);
        const spoof = { ...makeShijiOrder(bags.goods, 'goods', a), id: incoming.id };
        await expect(commitShijiOrder(spoof, true, true)).rejects.toThrow();
        expect((await readShijiShelf(a.id)).bags.goods).toEqual([gift]);
        expect(await loadShijiOrders()).toEqual([incoming]);
        const messages = await shares(incoming.id);
        expect(messages).toHaveLength(1);
        expect(messages[0].role).toBe('assistant');
    });
});

describe('拾集愿望、小票和用餐偏好', () => {
    it('长按和收藏理由只写本人指定的角色货架，同一条私聊并发保存只收一次，分享留言不带出私密文字', async () => {
        const fetcher = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('不应调用网络'));
        const msg: Message = {
            id: 853, charId: a.id, role: 'assistant', type: 'text', timestamp: 1,
            content: 'Lost a screw again.%%BILINGUAL%%又弄丢一颗螺丝。',
        };
        const results = await Promise.all([saveShijiIdea(a.id, msg), saveShijiIdea(a.id, msg)]);
        expect(results.sort()).toEqual([false, true]);
        const shelf = await updateShijiShelf(a.id, s => {
            s.favorites.push({ item: gift.item, reason: '等生日再送' });
            s.catalogs.goods = [gift.item];
            addToBag(s, [gift]);
        });
        expect(shelf.ideas).toEqual([expect.objectContaining({ id: 853, text: 'Lost a screw again.\n又弄丢一颗螺丝。' })]);
        expect(await readShijiShelf(b.id)).toMatchObject({ catalogs: { goods: [] }, favorites: [], ideas: [] });
        expect(await readShijiShelf('')).toMatchObject({ favorites: [], ideas: [] });
        expect(await loadShijiOrders()).toHaveLength(0);
        const order = await commitShijiOrder(makeShijiOrder(shelf.bags.goods, 'goods', a, '拿好啦'), true, true);
        const message = await DB.getMessageById(order.sharedMessageId!);
        expect(message?.content).toContain('拿好啦');
        expect(JSON.stringify([order, message])).not.toMatch(/弄丢|Lost|等生日/);
        expect((await readShijiShelf(a.id)).favorites[0].reason).toBe('等生日再送');
        expect(fetcher).not.toHaveBeenCalled();
    });

    it('其他角色、群聊、系统、回放及订单卡片不能误收藏成愿望', async () => {
        const msg: Message = { id: 42, charId: a.id, role: 'user', type: 'text', timestamp: 1, content: '我记下了' };
        expect(canSaveShijiIdea(msg, a.id)).toBe(true);
        await expect(saveShijiIdea(b.id, msg)).rejects.toThrow();
        for (const extra of [{ groupId: 'group' }, { role: 'system' }, { metadata: { source: 'date' } },
            { metadata: { hidden: true } }, { metadata: { shijiOrder: { id: 'xxx' } } }, { content: '  ' }]) {
            expect(canSaveShijiIdea({ ...msg, ...extra } as Message, a.id)).toBe(false);
        }
        expect((await readShijiShelf(b.id)).ideas).toEqual([]);
    });

    it('超过一百张小票仍按收发人、品类、店铺、留言和代付人查找', () => {
        const sent = makeShijiOrder([food], 'food', b, '辛苦了');
        const pay = { ...makeShijiOrder([gift], 'goods', undefined), paymentRequest: { payerName: b.name, payerId: b.id } };
        const incoming = { ...makeShijiOrder([gift], 'goods', undefined), senderId: a.id, senderName: a.name };
        const history = Array.from({ length: 105 }, () => makeShijiOrder([gift], 'goods', b)).concat([sent, pay, incoming]);
        expect(filterShijiOrders(history, b.id, 'food', '弄堂')).toEqual([sent]);
        expect(filterShijiOrders(history, b.id, 'all', '辛苦')).toEqual([sent]);
        expect(filterShijiOrders(history, a.id, 'received', a.name)).toEqual([incoming]);
        expect(filterShijiOrders(history, '', 'payment', '  mAy ')).toEqual([pay]);
        expect(filterShijiOrders(history, null, 'goods', '零件盘')).toHaveLength(107);
        expect(filterShijiOrders(history, '', 'received', '')).toEqual([]);
    });

    it('餐食推荐只看收餐人当地今天已吃的最近六条，不带其他人、未来餐点、备注或照片', async () => {
        const now = new Date('2026-01-10T03:25:00Z'); // 纽约仍是 1 月 9 日 22:25。
        const base: Meal = {
            id: 'test', charId: a.id, date: '2026-01-09', time: '22:25', kind: '轻食', food: '玉米',
            note: '不应泄露的备注', photo: 'private-image',
        };
        const entries = [
            { ...base, food: '未来午餐', date: '2026-01-10' }, { ...base, food: '前一天', date: '2026-01-08' },
            { ...base, food: '稍晚的夜宵', time: '22:26' }, { ...base, food: '其他人的面', charId: b.id },
            { ...base, food: '我的奶茶', charId: undefined },
            ...Array.from({ length: 7 }, (_, i) => ({ ...base, time: '22:' + (25 - i), food: '玉米' + i })),
        ].map((row, i) => ({ ...row, id: 'meal-' + i }));
        await DB.saveAssetRaw(MEAL_BOOK_KEY, { entries, slots: {}, contacts: [] });
        const reference = await shijiMealReference(a, now);
        expect(reference).toContain('玉米5、玉米4、玉米3、玉米2、玉米1、玉米0');
        expect(reference).not.toMatch(/玉米6|备注|private-image|奶茶|其他人|未来|前一天|夜宵/);
        expect(await shijiMealReference(a, new Date('2026-01-10T03:18:00Z'))).toBe('');
    });
});
