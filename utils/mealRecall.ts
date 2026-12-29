import type { CharacterProfile, Message } from '../types';
import { addLocalDays, parseLocalDateKey } from './localDate';
import { mealClock, type Meal } from './meals';
import { isTea } from './mealMonthly';

// Only the pending private turn can ask for a lookup. A continuation, quoted
// card or proactive message must not replay an old question.
export function mealQuestion(messages: Message[], charId: string, unanswered: boolean) {
    const parts: string[] = [];
    for (let i = messages.length - 1; i >= 0 && parts.length < 4; i--) {
        const m = messages[i];
        if (m.role === 'system') continue;
        if (m.role === 'assistant') {
            if (unanswered && !parts.length && m.metadata?.activeMsg2?.taskId != null) continue;
            break;
        }
        if (m.groupId || m.charId !== charId) break;
        if (m.type === 'text' || m.type === 'voice') parts.unshift(m.content.slice(-240));
    }
    return parts.join(' ');
}

type MealWindow = { from: string; to: string; owner: string; clock: ReturnType<typeof mealClock> };
type Lookup = { windows: MealWindow[]; filter: (row: Meal) => boolean };

const relative = /大前天|前天|前晚|昨天|昨晚|昨日|昨夜|昨早|昨儿|[1-9]\d?天前/;
const period = /前几天|这几天|最近一周|近一周|(?:这|近)[一二两三四五六七1-7]天|最近|近期|上周|上星期|这周|本周/;
const exact = /(?:(\d{4})[-/年])?(\d{1,2})[-/月](\d{1,2})(?:日|号)?/;
const diet = /吃|喝|饮食|早[饭餐点]|午[饭餐]|晚[饭餐]|夜宵|宵夜|早午餐|三餐|奶茶|咖啡|饮[料品]|水果|西瓜|甜[点品]|零食|轻食|沙拉|加餐|外卖/;
const question = /[?？]|吗|么|呢|啥|哪|多少|几[点杯顿次回]|有没有|是不是|记得|记不记|想想|回忆|告诉|说说|查一查|查看|查下|总[是吃喝]|老[是吃喝]|都[吃喝]|来着/;

// Month totals come from the diary, not the 16 most recent matches.
// Recognize these questions even with visibility off or no records, before mode B.
export function asksAboutMealHabits(input: string) {
    const text = input.replace(/\s/g, '');
    if (!diet.test(text)) return false;
    // Keep searches for particular dates and previous weeks on the history path.
    if (relative.test(text) || exact.test(text) || /上周|上星期|前几天|(?:近|这)[一二两三四五六1-6]天/.test(text)) return false;
    const habits = /饮食习惯|吃饭习惯|按时吃|(?:饮食|吃饭).{0,5}(?:规律|准时|太晚)|午[饭餐].{0,6}(?:晚|三点|15点)/.test(text);
    const month = /本月|这个?月|(?:一|1|每)个月|月度|每月/.test(text);
    const counts = /几[次杯回顿]|多少|最爱|最常|最多|偏爱|统计|频率/.test(text);
    if (habits || month) return counts || question.test(text) || /习惯/.test(text);
    if (period.test(text)) return false;
    return /奶茶|水果/.test(text) && (counts || /常[喝吃]|爱[喝吃]|喜欢[喝吃]/.test(text) && question.test(text));
}

function dateRange(text: string, today: string) {
    const one = (date: string) => ({ from: date, to: date });
    const match = text.match(exact);
    if (match) {
        const [, year, month, day] = match;
        const suffix = '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0');
        let date = (year || today.slice(0, 4)) + suffix;
        if (!year && date > today) date = (Number(today.slice(0, 4)) - 1) + suffix;
        return date < today && parseLocalDateKey(date) ? one(date) : null;
    }
    const day = text.match(relative)?.[0];
    if (day) {
        const ago = parseInt(day, 10) || (day === '大前天' ? 3 : day.startsWith('前') ? 2 : 1);
        return one(addLocalDays(today, -ago));
    }
    if (/上周|上星期|本周|这周/.test(text)) {
        const monday = addLocalDays(today, -((parseLocalDateKey(today)!.getDay() + 6) % 7));
        return /上周|上星期/.test(text)
            ? { from: addLocalDays(monday, -7), to: addLocalDays(monday, -1) }
            : { from: monday, to: today };
    }
    const days = text.match(/(?:近|这)([一二两三四五六七1-7])天/)?.[1].replace('两', '二');
    const count = days ? Number(days) || '一二三四五六七'.indexOf(days) + 1 : 7;
    const to = /前几天/.test(text) ? addLocalDays(today, -1) : today;
    return { from: addLocalDays(to, 1 - count), to };
}

function mealFilter(text: string): Lookup['filter'] {
    const repeated = text.match(/(?:总是?|老是?|一直|天天|每天都?)(?:在)?(?:吃|喝)([\u4e00-\u9fff]{1,10}?)(?:[啊呀呢嘛吗了啦哦吧？。，？！?!]|$)/)?.[1];
    if (repeated && !/什么|啥|饭|东西|奶茶|水果|甜品|轻食|零食|早餐|午餐|晚餐/.test(repeated)) {
        return m => m.food.includes(repeated);
    }
    if (/奶茶/.test(text)) return isTea;
    if (/水果捞|果捞/.test(text)) return m => /水果捞|果捞/.test(m.food);
    if (/咖啡/.test(text)) return m => /咖啡|拿铁|美式|卡布奇诺/.test(m.food);
    if (/夜宵|宵夜/.test(text)) return m => m.kind === '夜宵';
    if (/饮品|饮料|喝/.test(text) && !/吃/.test(text)) return m => m.kind === '饮品';
    if (/水果/.test(text)) return m => m.kind === '水果';
    if (/甜品|甜点/.test(text)) return m => m.kind === '甜品';
    if (/轻食/.test(text)) return m => m.kind === '轻食';
    if (/零食/.test(text)) return m => m.kind === '零食';
    if (/早[饭餐点]|昨早|早上/.test(text)) return m => m.kind === '早餐';
    if (/午[餐饭]|中午/.test(text)) return m => m.kind === '午餐';
    if (/晚[餐饭]|昨晚|前晚|晚上/.test(text)) return m => m.kind === '晚餐';
    return () => true;
}

export function mealLookup(input: string, char: CharacterProfile, now: Date): Lookup | null {
    const text = input.replace(/\s/g, '');
    if (!diet.test(text) || !(relative.test(text) || period.test(text) || exact.test(text))) return null;
    if (!question.test(text) && !/(?:早饭|早餐|午饭|午餐|晚饭|晚餐|夜宵|饮食)$/.test(text)) return null;
    // The last subject before the meal wins in “你还记得我昨天…” and “我想问你…”。
    const subject = text.split(diet, 1)[0].replace(/告诉我|跟我说|给我讲|帮我查/g, '');
    const both = /我们|咱们|我俩|咱俩|你我|我和你|你和我/.test(subject);
    const owners = both ? [char.id, ''] : [subject.lastIndexOf('我') > subject.lastIndexOf('你') ? '' : char.id];
    const windows: MealWindow[] = [];
    for (const owner of owners) {
        const clock = mealClock(owner ? char : undefined, now);
        const range = dateRange(text, clock.date);
        if (range) windows.push({ ...range, owner, clock });
    }
    return windows.length ? { windows, filter: mealFilter(text) } : null;
}

export function mealRecallContext(entries: Meal[], lookup: Lookup, visible: boolean) {
    const lines = lookup.windows.filter(w => w.owner || visible).map(({ from, to, owner, clock }) => {
        const rows = entries.filter(m => (m.charId || '') === owner && from <= m.date && m.date <= to
            && (m.date < clock.date || m.time <= clock.time) && lookup.filter(m))
            .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
        const label = (owner ? '你自己' : '对方') + '当地 ' + from + (from === to ? '' : ' 至 ' + to);
        // Prefer foods over free-form notes. Never attach photos or a whole archive.
        const details = rows.slice(0, 16).map(m => [
            from === to ? '' : m.date.slice(5), m.time, m.kind, m.food.slice(0, 32),
            m.cups ? m.cups + '杯' : '',
        ].filter(Boolean).join(' ')).join('；');
        return label + (rows.length > 16 ? '（仅列最近16条）' : '') + '：' + (details || '没有对应记录');
    });
    return lines.length ? ['【饮食回忆】仅用于回答这次提问。没记录不等于没吃，不确定就坦白说，不编造。', ...lines].join('\n') : '';
}
