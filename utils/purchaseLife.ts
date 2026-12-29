import type { CharacterProfile, Message } from '../types';
import { loadCharacterContextMessageIds } from './chatContextRange';
import { readableContextMemories } from './contextMemories';
import { addLocalDays } from './localDate';
import { isTea } from './mealMonthly';
import { getMealPreferences, mealClock, readMealWindows, type Meal } from './meals';
import { bm25Search, tokenize } from './memoryPalace/bm25';
import { MemoryNodeDB } from './memoryPalace/db';

const compact = (s: string, limit: number) => s.replace(/\s+/g, ' ').trim().slice(0, limit);
const spending = /消费观|预算|存钱|攒钱|省钱|开销|月薪|工资|收入|负债|买过|买了|购物|打折|花钱|节俭|大手大脚/;

// Monthly summaries are always readable. Only open months can contribute daily logs.
export function purchaseMemories(char: CharacterProfile, item: string) {
    const { monthly, daily } = readableContextMemories(char);
    const keywords = tokenize(item.slice(0, 60)).filter(word => word.length > 1 && !/^\d+$/.test(word));
    const related: string[] = [];
    const budget: string[] = [];
    for (const { date, summary } of [...monthly, ...daily.flatMap(month => month.entries)]) {
        for (const line of (summary || '').match(/[^。！？\n]+[。！？]?/g) || []) {
            const text = line.toLowerCase();
            const target = keywords.some(word => text.includes(word)) ? related : spending.test(line) ? budget : null;
            target?.push(date + ' ' + compact(line, 140));
        }
    }
    return [...new Set([...budget, ...related])].slice(-3).join('\n');
}

async function palaceHint(char: CharacterProfile, item: string) {
    if (!char.memoryPalaceEnabled || !item.trim()) return '';
    // This is a local, read-only lookup. The normal chat recall pipeline embeds
    // the query, updates access counts and can reuse a prior chat's cache.
    const nodes = (await MemoryNodeDB.getByCharId(char.id)).filter(node =>
        node.charId === char.id && node.embedded && !node.groupId && !node.archived && node.content);
    return bm25Search(item.slice(0, 60), nodes, 2)
        .map(({ node }) => compact(node.content, 180)).join('\n');
}

function matchFood(item: string): ((row: Meal) => boolean) | undefined {
    // Match the product ending, never its description or reason. For example,
    // 奶茶色耳机 and 咖啡机 must not grant access to the food diary.
    const product = item.normalize('NFKC').replace(/[\s(),。！!、]+/g, '')
        .replace(/(?:[一二两三四五六七八九\d]+(?:分糖|杯|份|盒|袋|碗)|[全半少微无去]糖|[去少微加多]冰|常温|[大中小]杯|套餐)+$/, '');
    if (/(奶茶|珍珠奶绿|芋泥波波)$/.test(product)) return isTea;
    if (/果捞$/.test(product)) return row => /果捞/.test(row.food);
    if (/(咖啡|拿铁|美式|卡布奇诺)$/.test(product)) return row => /咖啡|拿铁|美式|卡布奇诺/.test(row.food);
    const food = product.match(/(果茶|杨枝甘露|西瓜|草莓|芒果|葡萄|车厘子|蛋糕|布丁|冰淇淋|冰激凌|巧克力|薯片|饼干|酸奶|可乐|果汁|面包|沙拉|披萨|汉堡|炸鸡|火锅|烤肉|寿司|拉面|泡面|麻辣烫)$/)?.[0];
    if (food) return row => row.food.includes(food);
    const kind = product.match(/(水果|甜品|轻食|零食|饮品|饮料|早饭|午饭|晚饭|早餐|午餐|晚餐|夜宵)$/)?.[0]
        .replace('饭', '餐').replace('饮料', '饮品');
    if (kind) return row => row.kind === kind;
}

async function mealHint(charId: string, item: string, now: Date) {
    const match = matchFood(item);
    if (!match || getMealPreferences(charId).visible !== true) return '';
    const { date, time } = mealClock(undefined, now);
    const from = addLocalDays(date, -6);
    const rows = await readMealWindows([{ from, to: date }]);
    return rows.filter(row => !row.charId && row.date >= from && row.date <= date
        && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.time) && (row.date < date || row.time <= time) && match(row))
        .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
        .slice(0, 3).map(row => row.date.slice(5) + ' ' + row.time + ' ' + compact(row.food, 30)).join('；');
}

async function chatHint(char: CharacterProfile, messages: Message[], now: Date) {
    const candidates = messages.filter(m => m.charId === char.id && !m.groupId && !m.metadata?.hidden
        && m.role !== 'system' && (m.type === 'text' || m.type === 'voice') && m.timestamp <= now.getTime());
    if (!candidates.length) return '';
    const allowed = await loadCharacterContextMessageIds(char, candidates);
    return candidates.filter(m => allowed.has(m.id)).slice(-4)
        .map(m => (m.role === 'user' ? '对方' : char.name) + '：' + compact(m.content, 150)).join('\n');
}

export async function purchaseLife(char: CharacterProfile, item: string, messages: Message[], now = new Date()) {
    // A missing local store must not prevent a vote or trigger a second API call.
    const [palace, meals, chat] = await Promise.all([
        palaceHint(char, item).catch(() => ''),
        mealHint(char.id, item, now).catch(() => ''),
        chatHint(char, messages, now).catch(() => ''),
    ]);
    return { palace, meals, chat };
}
