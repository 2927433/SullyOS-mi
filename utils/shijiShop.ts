import type { Message } from '../types';
import { openDB, transactionDone } from './db';
import { isChatPreviewMessage } from './chatMessageVisibility';
import { shijiCartKey, type ShijiItem, type ShijiLine, type ShijiMode, type ShijiOrder } from './shijiTypes';

type Favorite = {item: ShijiItem; reason: string};
type Idea = {id: number; text: string; createdAt: number};
export interface ShijiShelf {
    catalogs: Record<ShijiMode, ShijiItem[]>;
    bags: Record<ShijiMode, ShijiLine[]>;
    favorites: Favorite[];
    ideas: Idea[];
}
export const SHIJI_SHOP_CHANGED = 'shiji-shop-changed';
export const SHIJI_API_KEY = 'shiji_api_v1';
const shelfKey = (owner: string) => 'shiji_shelf_v2:' + owner;

const sample = (mode: ShijiMode, rows: [string, string, string, number, string][]): ShijiItem[] =>
    rows.map(([name, shop, category, price, description], i) => ({
        name, shop, category, priceCents: price * 100, description,
        id: 'shiji-' + mode + '-' + i, mode, emoji: mode === 'goods' ? '🎁' : '🍱',
    }));

// Ready to browse offline, even before choosing a text model.
export const windowGoods = {
    goods: sample('goods', [
        ['磁吸零件盘', '巷口工具行', '日用', 26, '底下藏了块小磁铁，拧下来的螺丝可以随手往里一放。'],
        ['栗子红围巾', '暖冬织物社', '穿搭', 68, '细密的针脚，柔软的小流苏，围两圈刚好盖住耳朵。'],
        ['釉蓝小碟', '泥土陶社', '餐具', 32, '手捏的小碟子，盛一块点心，也能收好摘下来的戒指。'],
        ['焦糖小熊抱枕', '软绵杂货', '家居', 55, '短绒的圆耳朵，抱着它在沙发上打个盹。'],
        ['海盐手帐本', '纸间书房', '文具', 28, '宽格、空白页各一半，扉页有个可以装票根的小口袋。'],
        ['云朵耳机', '星期天音像', '数码', 179, '雾蓝色头戴耳机，轻软耳罩，可以折起来带走。'],
    ]),
    food: sample('food', [
        ['荠菜小馄饨', '弄堂小灶', '热食', 19, '一碗鲜汤，薄皮小馄饨，撒一小把蛋皮丝。'],
        ['芒果酸奶水果捞', '果园来信', '水果', 22, '新鲜芒果和西瓜切成小块，酸奶另装。'],
        ['桂花乌龙奶茶', '茶与树', '饮品', 16, '带桂花香的乌龙茶底，三分糖，温热。'],
        ['鸡腿便当', '车站食堂', '便当', 29, '照烧鸡腿、溏心蛋和西兰花，配一份米饭。'],
        ['草莓蛋糕', '柔软烘焙', '甜品', 23, '一人份的鲜奶油蛋糕，里面夹了两层草莓。'],
        ['番茄牛肉面', '巷口面馆', '面食', 27, '慢炖番茄浓汤配牛腩，面和汤分开装。'],
    ]),
};

const emptyShelf = (): ShijiShelf => ({
    catalogs: {goods: [], food: []}, bags: {goods: [], food: []}, favorites: [], ideas: [],
});

// Never attribute an unscoped old bag or a legacy search to a particular character.
// The original keys stay intact. An empty v2 bag is authoritative after checkout.
async function accessShelf(owner: string, change?: (s: ShijiShelf) => void): Promise<ShijiShelf> {
    const db = await openDB();
    const tx = db.transaction('assets', change || !owner ? 'readwrite' : 'readonly');
    const done = transactionDone(tx, '拾集小店');
    const store = tx.objectStore('assets');
    const id = shelfKey(owner);
    const saved = store.get(id);
    const goods = store.get(shijiCartKey(owner, 'goods'));
    const food = store.get(shijiCartKey(owner, 'food'));
    const legacy = !owner ? store.get('shiji_cart_v1') : undefined;
    const catalog = !owner ? store.get('shiji_catalog_v1') : undefined;
    let result!: ShijiShelf;
    let failure: unknown;
    const last = catalog || food;
    last.onsuccess = () => {
        try {
            const shelf = saved.result?.data;
            const catalogs = shelf?.catalogs ?? catalog?.result?.data ?? emptyShelf().catalogs;
            const previous = legacy?.result?.data ?? [];
            const bag = (key: ShijiMode, request: IDBRequest) =>
                request.result?.data ?? previous.filter((line: ShijiLine) => line.item.mode === key);
            result = {catalogs, favorites: shelf?.favorites ?? [], ideas: shelf?.ideas ?? [],
                bags: {goods: bag('goods', goods), food: bag('food', food)}};
            if (![catalogs.goods, catalogs.food, result.bags.goods, result.bags.food, result.favorites, result.ideas].every(Array.isArray))
                throw new Error('小店资料异常，已保留原记录');
            if (change || (!owner && !saved.result && (catalog?.result || legacy?.result))) {
                change?.(result);
                const {bags, ...rest} = result;
                store.put({id, data: rest});
                for (const mode of ['goods', 'food'] as const)
                    store.put({id: shijiCartKey(owner, mode), data: bags[mode]});
            }
        } catch (error) { failure = error; tx.abort(); }
    };
    try { await done; } catch (error) { throw failure || error; }
    return result;
}

export const readShijiShelf = (owner: string) => accessShelf(owner);
export async function updateShijiShelf(owner: string, change: (s: ShijiShelf) => void) {
    const next = await accessShelf(owner, change);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SHIJI_SHOP_CHANGED, {detail: {owner, next}}));
    return next;
}

// Only an explicit pick can assign the old, unaddressed food bag to someone.
export async function claimLegacyFood(owner: string) {
    if (!owner) throw new Error('请选择收餐人');
    await updateShijiShelf('', () => {});
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const done = transactionDone(tx, '转入旧餐袋');
    const store = tx.objectStore('assets');
    const source = store.get(shijiCartKey('', 'food'));
    const target = store.get(shijiCartKey(owner, 'food'));
    let failure: unknown;
    target.onsuccess = () => {
        try {
            const shelf = emptyShelf();
            shelf.bags.food = target.result?.data ?? [];
            addToBag(shelf, source.result.data);
            store.put({id: shijiCartKey(owner, 'food'), data: shelf.bags.food});
            store.put({id: shijiCartKey('', 'food'), data: []});
        } catch (error) { failure = error; tx.abort(); }
    };
    try { await done; } catch (error) { throw failure || error; }
}

export function addToBag(shelf: ShijiShelf, lines: ShijiLine[]) {
    for (const {item, quantity} of lines) {
        const bag = shelf.bags[item.mode];
        const old = bag.find(l => l.item.id === item.id);
        if (!Number.isInteger(quantity) || quantity <= 0 || (old?.quantity || 0) + quantity > 99)
            throw new Error('同一件商品最多选 99 份');
        if (old) old.quantity += quantity;
        else {
            if (bag.length >= 20) throw new Error('一个袋子最多装 20 种商品');
            bag.push({item, quantity});
        }
    }
}

export function canSaveShijiIdea(message: Message | null, owner: string): message is Message {
    return !!message && !!owner && message.charId === owner && message.type === 'text'
        && !message.metadata?.hidden && !message.metadata?.shijiOrder && isChatPreviewMessage(message)
        && !!message.content.trim();
}

export async function saveShijiIdea(owner: string, message: Message) {
    if (!canSaveShijiIdea(message, owner)) throw new Error('这条消息无法收进拾集');
    const text = message.content.replace(/%%BILINGUAL%%/gi, '\n').trim().slice(0, 600);
    let added = false;
    await updateShijiShelf(owner, shelf => {
        if (shelf.ideas.some(i => i.id === message.id)) return;
        shelf.ideas.unshift({id: message.id, text, createdAt: Date.now()});
        added = true;
    });
    return added;
}

export type ShijiFilter = 'all' | 'goods' | 'food' | 'received' | 'payment';
export function filterShijiOrders(orders: ShijiOrder[], owner: string | null, filter: ShijiFilter, query: string) {
    const needle = query.trim().toLowerCase();
    return orders.filter(order => {
        if (owner !== null && (order.senderId || order.recipientId) !== owner) return false;
        if (filter === 'received' ? !order.senderId : filter === 'payment' ? !order.paymentRequest :
            filter !== 'all' && order.mode !== filter) return false;
        return !needle || [order.senderName, order.recipientName, order.paymentRequest?.payerName, order.note,
            ...order.lines.flatMap(l => [l.item.name, l.item.shop])].some(value => value?.toLowerCase().includes(needle));
    });
}
