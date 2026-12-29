import type { CharacterProfile, UserProfile } from '../types';
import { DB, openDB, transactionDone } from './db';
import { parseLocalDateKey } from './localDate';
import { nowInTimeZone, resolveCharTimeZone } from './timezone';

export type Meal = {
    id: string; charId?: string; date: string; time: string;
    kind: '早餐' | '午餐' | '晚餐' | '夜宵' | '零食' | '饮品';
    food: string; note?: string; photo?: string;
    milkTea?: boolean; sugar?: string; ice?: string; size?: string; cups?: number;
};
export type MealPreferences = {
    mode: 'A' | 'B' | 'C'; visible: boolean; share: boolean; care: boolean; images: boolean;
    shareLimit: number; careLimit: number; imageLimit: number;
    quietStart: string; quietEnd: string; provider: 'nai' | 'gpt';
};
export type MealProposal = {
    meals: Array<Pick<Meal, 'time' | 'kind' | 'food' | 'note'> & { shareText?: string; imagePrompt?: string }>;
    careText?: string;
};
export type MealInput = {
    char: CharacterProfile; user: UserProfile; date: string; time: string;
    previous: Meal[]; userSummary: string; prefs: MealPreferences;
};

export const MEAL_EVENT = 'sully:meals-changed';
export const MEAL_SETTINGS = 'sully:meal-settings';
export const MEAL_HOURS = [6, 11, 15, 18, 22];
const PREF = 'sully:meals:prefs:';
const PRESET = 'sully:meals:preset';
const STORE = 'meal_book_v1';
const PHOTO = 'meal_photo:';
const defaults: MealPreferences = {
    mode: 'A', visible: true, share: false, care: false, images: false,
    shareLimit: 2, careLimit: 1, imageLimit: 1, quietStart: '22:00', quietEnd: '08:00', provider: 'nai',
};

export function getMealPreferences(charId: string): MealPreferences {
    try {
        return { ...defaults, ...JSON.parse(localStorage.getItem(PREF + charId) || '{}') };
    } catch { return { ...defaults }; }
}
export function setMealPreferences(charId: string, prefs: MealPreferences) {
    localStorage.setItem(PREF + charId, JSON.stringify(prefs));
    window.dispatchEvent(new Event(MEAL_SETTINGS));
}
export const getMealPresetId = () => localStorage.getItem(PRESET) || '';
export function setMealPresetId(id: string) {
    localStorage.setItem(PRESET, id);
    window.dispatchEvent(new Event(MEAL_SETTINGS));
}

const two = (value: number) => String(value).padStart(2, '0');
export function mealClock(char?: CharacterProfile, now = new Date()) {
    const when = nowInTimeZone(resolveCharTimeZone(char), now);
    return {
        date: [when.getFullYear(), two(when.getMonth() + 1), two(when.getDate())].join('-'),
        time: two(when.getHours()) + ':' + two(when.getMinutes()),
    };
}
export function mealSlotKey(char: CharacterProfile, now = new Date()) {
    const { date, time } = mealClock(char, now);
    return date + '@' + two(MEAL_HOURS.filter(h => h <= Number(time.slice(0, 2))).pop() || 0);
}
export function teaStats(meals: Meal[], day: string) {
    const monday = new Date(day + 'T12:00:00');
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const start = mealClock(undefined, monday).date;
    let week = 0, month = 0;
    const counts = new Map<string, number>();
    for (const m of meals) {
        if (!m.milkTea || m.date > day) continue;
        const n = m.cups || 1;
        if (m.date >= start) week += n;
        if (m.date.slice(0, 7) === day.slice(0, 7)) {
            month += n;
            counts.set(m.food, (counts.get(m.food) || 0) + n);
        }
    }
    return { week, month, favorite: [...counts].sort((a,b) => b[1] - a[1])[0]?.[0] || '' };
}

export type MealBook = {
    entries: Meal[];
    slots: Record<string, { at: number; state: 'pending' | 'done' | 'failed' }>;
    contacts: { charId: string; at: number; kind: 'care' | 'share'; image: boolean }[];
};
const emptyBook = (): MealBook => ({ entries: [], slots: {}, contacts: [] });
export async function readMealBook(): Promise<MealBook> {
    return (await DB.getAssetRaw(STORE)) || emptyBook();
}

// The slot check and its write share one IndexedDB transaction, including across tabs.
export async function updateMealBook<T>(change: (book: MealBook, store: IDBObjectStore) => T): Promise<T> {
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const done = transactionDone(tx, '保存吃咩');
    const store = tx.objectStore('assets');
    const read = store.get(STORE);
    let result!: T;
    let error: unknown;
    read.onsuccess = () => {
        try {
            const book: MealBook = read.result?.data || emptyBook();
            result = change(book, store);
            store.put({ id: STORE, data: book });
        } catch (e) { error = e; tx.abort(); }
    };
    await done.catch(e => { throw error || e; });
    return result;
}

export const newMealId = () => 'meal-' + Date.now() + '-' + Math.random().toString(36).slice(2);
export function storeMeal(book: MealBook, store: IDBObjectStore, meal: Meal) {
    const { photo, ...rest } = meal;
    const key = PHOTO + meal.id;
    if (photo && photo !== key) store.put({ id: key, data: photo });
    if (!photo && book.entries.some(m => m.id === meal.id && m.photo)) store.delete(key);
    book.entries = [{ ...rest, photo: photo ? key : undefined }, ...book.entries.filter(m => m.id !== meal.id)];
}
export async function loadMealPhoto(key: string): Promise<string | undefined> {
    return key.startsWith(PHOTO) ? await DB.getAssetRaw(key) || undefined : key;
}
export async function loadMeals(resolvePhotos = true): Promise<Meal[]> {
    const { entries } = await readMealBook();
    if (!resolvePhotos) return entries;
    return Promise.all(entries.map(async m => m.photo?.startsWith(PHOTO)
        ? { ...m, photo: await DB.getAssetRaw(m.photo) || undefined } : m));
}
export async function saveMyMeal(input: Omit<Meal, 'id'> & { id?: string }) {
    const { date, time } = mealClock();
    if (!parseLocalDateKey(input.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new Error('请填好日期和时间');
    if (!input.food.trim()) throw new Error('填一下吃了什么吧');
    if (input.date > date || (input.date === date && input.time > time)) throw new Error('还没到这个时间哦');
    await updateMealBook((book, store) => {
        if (input.charId || (input.id && !book.entries.some(m => m.id === input.id && !m.charId))) throw new Error('只能修改自己的记录');
        storeMeal(book, store, { ...input, food: input.food.trim(), id: input.id || newMealId() });
    });
    window.dispatchEvent(new Event(MEAL_EVENT));
}
export async function deleteMeal(id: string) {
    await updateMealBook((book, store) => {
        book.entries = book.entries.filter(m => m.id !== id);
        store.delete(PHOTO + id);
    });
    window.dispatchEvent(new Event(MEAL_EVENT));
}

export async function removeCharacterMeals(charId: string) {
    localStorage.removeItem(PREF + charId);
    await updateMealBook((book, store) => {
        for (const m of book.entries) if (m.charId === charId) store.delete(PHOTO + m.id);
        book.entries = book.entries.filter(m => m.charId !== charId);
        book.contacts = book.contacts.filter(c => c.charId !== charId);
        for (const key of Object.keys(book.slots)) {
            if (key.slice(0, key.lastIndexOf('/')) === charId) delete book.slots[key];
        }
    });
    window.dispatchEvent(new Event(MEAL_EVENT));
}

export function mealLabel(m: Meal) {
    return [m.time, m.kind, m.food, ...(m.milkTea ? [m.size, m.sugar, m.ice, (m.cups || 1) + '杯'] : []), m.note]
        .filter(Boolean).join(' ').slice(0, 140);
}
export function myMealSummary(entries: Meal[], now = new Date()) {
    const { date, time } = mealClock(undefined, now);
    const mine = entries.filter(m => !m.charId && (m.date < date || (m.date === date && m.time <= time)));
    const today = mine.filter(m => m.date === date).sort((a,b) => a.time.localeCompare(b.time));
    const cups = teaStats(mine, date).week;
    if (!today.length && !cups) return '';
    return '对方当地 ' + date + ' ' + time + ' 饮食记录：' + today.slice(-10).map(mealLabel).join('；')
        + (cups ? '（本周奶茶 ' + cups + ' 杯）' : '');
}
export function mealChatContext(entries: Meal[], char: CharacterProfile, now = new Date()) {
    const { date, time } = mealClock(char, now);
    const mine = entries.filter(m => m.charId === char.id && m.date === date && m.time <= time)
        .sort((a,b) => a.time.localeCompare(b.time)).slice(-8).map(mealLabel);
    const other = getMealPreferences(char.id).visible ? myMealSummary(entries, now) : '';
    return !mine.length && !other ? '' : [
        '【今日饮食】只作生活背景，没记录不代表没吃。话题合适再聊，不必提醒、复述或评价。',
        mine.length ? '你自己吃过：' + mine.join('；') : '', other,
    ].filter(Boolean).join('\n');
}
