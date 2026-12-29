import type { CharacterProfile, Message } from '../types';
import { loadCharacterContextMessages } from './chatContextRange';
import { clearStaleMemoryMirror, openDB, transactionDone } from './db';
import { isTea } from './mealMonthly';
import { MEAL_BOOK_KEY, MEAL_LIBRARY_EVENT, mealClock, storeMeal, type Meal, type MealBook } from './meals';
import { parseShijiAction } from './shijiDirective';
import { formatShijiOrderForContext } from './shijiOrderContext';
import { SHIJI_ORDERS, type ShijiChatAction, type ShijiOrder } from './shijiTypes';

const giftKey = (charId: string) => 'sully:shiji:gifting:' + charId;

export function isShijiGiftingEnabled(charId: string): boolean {
    try { return !!charId && localStorage.getItem(giftKey(charId)) === '1'; }
    catch { return false; }
}

export function setShijiGiftingEnabled(charId: string, enabled: boolean): void {
    if (!charId) return;
    if (enabled) localStorage.setItem(giftKey(charId), '1');
    else localStorage.removeItem(giftKey(charId));
}

// A payment request only goes to the payer. Never give that person the
// recipient's right to sign for an order or record it on their table.
function permitted(order: ShijiOrder, charId: string): ShijiChatAction['action'][] {
    if (order.senderId) return [];
    const pay = order.paymentRequest;
    if (pay && pay.payerId !== charId) return [];
    if (pay && !pay.decision) return ['accept', 'decline'];
    if (pay?.decision === 'decline' || order.recipientId !== charId || order.eatenAt) return [];
    const actions: ShijiChatAction['action'][] = order.receivedAt ? [] : ['receive'];
    if (order.mode === 'food') actions.push('eat');
    return actions;
}

type ContextCard = Pick<Message, 'charId' | 'role' | 'groupId' | 'metadata'>;

export async function buildShijiChatPrompt(charId: string, visibleMessages?: readonly ContextCard[]): Promise<string> {
    if (!charId) return '';
    const messages = visibleMessages ?? await loadCharacterContextMessages(charId);
    const lines: string[] = [];
    const cards: string[] = [];
    // Old unresolved receipts should not keep prompting the character every turn.
    for (let i = messages.length - 1; i >= Math.max(0, messages.length - 30) && cards.length < 3; --i) {
        const msg = messages[i];
        const order: ShijiOrder | undefined = msg.metadata?.shijiOrder;
        if (msg.charId !== charId || msg.groupId || msg.role !== 'user' || msg.metadata?.hidden
            || !order || !/^[\w-]{1,100}$/.test(order.id)) continue;
        const actions = permitted(order, charId);
        if (!actions.length) continue;
        const item = String(order.lines?.[0]?.item?.name || '').replace(/[\r\n[\]<>]/g, '').slice(0, 25);
        cards.push(order.id + ' ' + JSON.stringify(item) + ' ' + actions.join('/'));
    }
    if (cards.length) {
        lines.push('仅本轮明确答应/婉拒代付用 accept/decline、签收用 receive、已吃过这份外卖才用 eat。想吃、配送、收到都不算吃过。'
            + '[[SHIJI:{"action":"动作","orderId":"对应编号"}]] 可操作订单（新到旧）：' + cards.join('；'));
    }
    if (isShijiGiftingEnabled(charId)) {
        lines.push('极少数场合，你按人设、关系和近况确实决定现在送对方礼物或点外卖时，才可附'
            + '[[SHIJI:{"action":"gift","mode":"goods","name":"具体品名","price":29.9,"note":"简短留言"}]]。外卖用 food，价格填实际元数。'
            + '不为送而送，不把提及、计划当下单，刚送过避免连送。');
    }
    if (!lines.length) return '';
    return ['【拾集】平时省略。仅在需要时于正常回复末尾另起一行追加一条，内部用单行 JSON，字段值不用方括号。', ...lines].join('\n');
}

type Delivery = {
    timestamp?: number;
    inheritMeta?: Record<string, unknown>;
    deliveryId?: string;
    signal?: AbortSignal;
};

function makeGift(char: CharacterProfile, action: ShijiChatAction, at: number, deliveryId?: string): ShijiOrder | null {
    const { mode, price } = action;
    const name = typeof action.name === 'string' ? action.name.trim() : '';
    if (!name || name === '具体品名' || !mode || !price) return null;
    const priceCents = Math.round(price * 100);
    const food = mode === 'food';
    return {
        id: crypto.randomUUID(), createdAt: at, mode, senderId: char.id, senderName: char.name,
        recipientId: '', recipientName: '我自己', totalCents: priceCents, deliveryId,
        note: typeof action.note === 'string' ? action.note.trim().slice(0, 500) : '',
        lines: [{ item: {
            id: crypto.randomUUID(), name, mode, priceCents, shop: '拾集小店',
            category: food ? '餐食' : '礼物', emoji: food ? '🍱' : '🎁', description: '',
        }, quantity: 1 }],
    };
}

function mealKind(food: string, category: string, time: string): Meal['kind'] {
    if (/果捞/.test(food)) return '水果';
    if (/布丁|蛋糕|冰淇淋|甜品|双皮奶|冰粉|班戟/.test(food)) return '甜品';
    if (/奶茶|咖啡|饮[品料]|果汁|气泡水|柠檬茶|可乐|拿铁|美式|果茶|冰茶|汽水/.test(food + category)) return '饮品';
    if (/沙拉|轻食/.test(food + category)) return '轻食';
    if (/水果|果切|鲜果|西瓜|草莓|葡萄|芒果|樱桃/.test(food + category)) return '水果';
    if (/甜品|甜点/.test(category)) return '甜品';
    if (/零食/.test(category)) return '零食';
    return time < '06:00' || time >= '22:00' ? '夜宵'
        : time < '11:00' ? '早餐' : time < '15:00' ? '午餐' : time < '17:00' ? '零食' : '晚餐';
}

function recordMeal(assets: IDBObjectStore, char: CharacterProfile, order: ShijiOrder, at: number) {
    const { date, time } = mealClock(char, new Date(at));
    const read = assets.get(MEAL_BOOK_KEY);
    read.onsuccess = () => {
        const book: MealBook = read.result?.data ?? { entries: [], slots: {}, contacts: [] };
        if (!Array.isArray(book.entries)) { assets.transaction.abort(); return; }
        // Split mixed orders so drinks do not turn the entire meal into milk tea.
        order.lines.forEach(({ item, quantity }, index) => {
            const id = 'shiji-meal-' + order.id + '-' + index;
            const food = item.name;
            if (book.entries.some(m => m.id === id || (!m.id.startsWith('shiji-meal-')
                && m.charId === char.id && m.date === date && m.food === food
                && m.time.slice(0, 2) === time.slice(0, 2)))) return;
            const meal: Meal = { id, charId: char.id, date, time, kind: mealKind(food, item.category, time), food };
            if (isTea(meal)) meal.cups = quantity;
            storeMeal(book, assets, meal);
        });
        assets.put({ id: MEAL_BOOK_KEY, data: book });
    };
}

/** The only writer for a character's in-chat actions. Check ownership, delivery
 * deduplication and card identity under the same lock as the order and meal. */
export async function applyShijiChatAction(
    charId: string, input: ShijiChatAction, options: Delivery = {},
): Promise<ShijiOrder | null> {
    const action = parseShijiAction(input);
    if (!charId || !action || options.signal?.aborted) return null;
    if (action.action === 'gift' ? !isShijiGiftingEnabled(charId) : !action.orderId) return null;
    const db = await openDB();
    const tx = db.transaction(['assets', 'messages', 'characters'], 'readwrite');
    const done = transactionDone(tx, '更新拾集订单');
    const assets = tx.objectStore('assets');
    const messages = tx.objectStore('messages');
    const profile = tx.objectStore('characters').get(charId);
    const read = assets.get(SHIJI_ORDERS);
    const at = options.timestamp && Number.isFinite(options.timestamp) ? options.timestamp : Date.now();
    let result: ShijiOrder | null = null;
    const save = (order: ShijiOrder, orders: ShijiOrder[]) => {
        assets.put({ id: SHIJI_ORDERS, data: [order, ...orders.filter(o => o.id !== order.id)] });
        result = order;
    };

    read.onsuccess = () => {
        const char: CharacterProfile | undefined = profile.result;
        if (!char || options.signal?.aborted) return;
        const orders: ShijiOrder[] = read.result === undefined ? [] : read.result.data;
        if (!Array.isArray(orders)) { tx.abort(); return; }
        if (action.action === 'gift') {
            if (!isShijiGiftingEnabled(charId)) return;
            const gift = makeGift(char, action, at, options.deliveryId);
            if (!gift || orders.some(o => o.senderId === charId && (
                (options.deliveryId && o.deliveryId === options.deliveryId)
                || (Math.abs(at - o.createdAt) < 5 * 60_000 && o.mode === gift.mode
                    && o.lines[0]?.item.name === gift.lines[0].item.name)
            ))) return;
            const insert = messages.add({
                charId, type: 'text', role: 'assistant', timestamp: at,
                content: formatShijiOrderForContext(gift, charId),
                metadata: { ...options.inheritMeta, shijiOrder: gift },
            });
            insert.onsuccess = () => {
                gift.sharedMessageId = Number(insert.result);
                clearStaleMemoryMirror(tx, charId, gift.sharedMessageId);
                save(gift, orders);
            };
            return;
        }

        const order = orders.find(o => o.id === action.orderId);
        if (!order?.sharedMessageId || !permitted(order, charId).includes(action.action)) return;
        const message = messages.get(order.sharedMessageId);
        message.onsuccess = () => {
            const card: Message | undefined = message.result;
            if (!card || card.role !== 'user' || card.charId !== charId || card.groupId || card.metadata?.hidden
                || card.metadata?.shijiOrder?.id !== order.id || options.signal?.aborted) return;
            switch (action.action) {
                case 'accept': case 'decline':
                    order.paymentRequest!.decision = action.action;
                    break;
                case 'eat':
                    order.eatenAt = at;
                    order.receivedAt ??= at;
                    recordMeal(assets, char, order, at);
                    break;
                case 'receive':
                    order.receivedAt = at;
                    break;
                default: return;
            }
            messages.put({ ...card, content: formatShijiOrderForContext(order, charId),
                metadata: { ...card.metadata, shijiOrder: order } });
            save(order, orders);
        };
    };
    await done;
    const saved = result as ShijiOrder | null;
    if (!saved) return null;
    if (saved.senderId && saved.sharedMessageId) {
        try {
            const key = 'mp_lastMsgId_' + charId;
            if (Number(localStorage.getItem(key)) >= saved.sharedMessageId) localStorage.removeItem(key);
        } catch { /* The IndexedDB mirror was handled inside the transaction. */ }
    }
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shiji-orders-changed', { detail: saved }));
        // Notify the library only. MEAL_EVENT would also wake the meal generator.
        if (saved.eatenAt) window.dispatchEvent(new Event(MEAL_LIBRARY_EVENT));
    }
    return saved;
}
