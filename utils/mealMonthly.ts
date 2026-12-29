import type { Meal } from './meals';
import { getLocalDateKey, parseLocalDateKey } from './localDate';

type Clock = Pick<Meal, 'date' | 'time'>;
type FavoriteFood = { sample: Meal; count: number };
export type MealMatch = { mine: Meal; theirs: Meal };

export function shiftMealMonth(month: string, by: number) {
    const first = parseLocalDateKey(month + '-01');
    if (!first) return month;
    first.setMonth(first.getMonth() + by);
    return getLocalDateKey(first).slice(0, 7);
}

const normalizedFood = (m: Meal) => m.food.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
export const isTea = (m: Meal) => m.milkTea ?? (m.kind === '饮品' && normalizedFood(m).includes('奶茶'));
const isMeal = (m: Meal) => ['早餐', '午餐', '晚餐', '夜宵', '轻食'].includes(m.kind);
const newest = (a: Meal, b: Meal) => (b.date + b.time).localeCompare(a.date + a.time);

// 已存日期就是这张餐桌的当地日历日，不再转时区。只比较双方都已有的记录。
export function monthlyRows(entries: Meal[], month: string, owner: string, through: Clock) {
    return entries.filter(m => (m.charId || '') === owner && m.date.startsWith(month + '-')
        && (m.date < through.date || (m.date === through.date && m.time <= through.time)))
        .sort(newest);
}

function foodCounts(rows: Meal[], weight: (m: Meal) => number) {
    const counts = new Map<string, FavoriteFood>();
    for (const row of rows) {
        const key = normalizedFood(row);
        if (!key) continue;
        const item = counts.get(key) || { sample: row, count: 0 };
        item.count += weight(row);
        counts.set(key, item);
    }
    return counts.values();
}

const mostFirst = (a: FavoriteFood, b: FavoriteFood) => b.count - a.count;
function favorites(rows: Meal[], weight: (m: Meal) => number): FavoriteFood | undefined {
    // 同次数时沿用最近一次的记录，图文详情也指向这一餐。
    return [...foodCounts(rows, weight)].sort(mostFirst)[0];
}

const cups = (meal: Meal) => meal.cups || 1;
// 过了午夜的夜宵比晚饭更迟，仍保留原来的日期和月份。
const mealTime = (m: Meal) => m.kind === '夜宵' && m.time < '06:00' ? '1' + m.time : '0' + m.time;

const once = () => 1;

function treats(rows: Meal[]) {
    const tea = rows.filter(isTea);
    const fruit = rows.filter(m => m.kind === '水果');
    return { tea, fruit, totalCups: tea.reduce((sum, m) => sum + cups(m), 0) };
}

export function monthlyTreats(rows: Meal[]) {
    const { tea, fruit, totalCups } = treats(rows);
    return {
        cups: totalCups,
        teaCount: tea.length,
        favoriteTea: favorites(tea, cups),
        fruitCount: fruit.length,
        favoriteFruit: favorites(fruit, once),
    };
}

// 私聊只留一个明确的偏好，按记录次数比较，一次买多杯也只算一次。
export function monthlyHabit(rows: Meal[]) {
    const { tea, fruit, totalCups } = treats(rows);
    const isBowl = (m: Meal) => normalizedFood(m).includes('果捞');
    const otherBowls = rows.filter(m => (m.kind === '甜品' || m.kind === '零食') && isBowl(m));
    // 不同口味合计，旧分类只参与偏好比较，不改变水果篮总数。
    const choices = [...fruit, ...otherBowls].map(m => isBowl(m) ? { ...m, food: '水果捞' } : m);
    const [first, second] = [...foodCounts(choices, once), ...foodCounts(tea, once)].sort(mostFirst);
    const pick = first?.count > 1 && first.count !== second?.count ? first : undefined;
    return {
        cups: totalCups, teaCount: tea.length, fruitCount: fruit.length, pick,
        acrossCategories: otherBowls.length > 0 && pick?.sample.food === '水果捞' && !isTea(pick.sample),
    };
}

export function summarizeMealMonth(rows: Meal[]) {
    const meals = rows.filter(isMeal);
    const { cups, favoriteTea, fruitCount, favoriteFruit } = monthlyTreats(rows);
    const latest = meals.reduce<Meal | undefined>((last, m) =>
        !last || mealTime(m) > mealTime(last) ? m : last, undefined);
    return {
        total: rows.length,
        days: new Set(rows.map(m => m.date)).size,
        cups, favoriteTea, fruitCount, favoriteFruit,
        favoriteMeal: favorites(meals, once),
        latest,
    };
}

// 每天每种食物最多记一次巧合，双方重复记录时不做笛卡尔积。
export function matchMealDays(mine: Meal[], theirs: Meal[]): MealMatch[] {
    const key = (m: Meal) => m.date + '/' + normalizedFood(m);
    const other = new Map<string, Meal>();
    for (const m of theirs) if (!other.has(key(m))) other.set(key(m), m);
    const matches: MealMatch[] = [];
    for (const m of mine) {
        const k = key(m);
        const peer = other.get(k);
        if (!peer || !normalizedFood(m)) continue;
        matches.push({ mine: m, theirs: peer });
        other.delete(k);
    }
    return matches;
}
