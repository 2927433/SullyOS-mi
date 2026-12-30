import type { BankTransaction, CharacterProfile, UserProfile } from '../types';
import { DB, openDB, transactionDone } from './db';
import { BANK_TX_STORE, detachMeals, syncExpense, type LinkChoice } from './bankLinks';
import { addLocalDays, parseLocalDateKey } from './localDate';
import { isTea, monthlyHabit, monthlyRows, monthlyTreats } from './mealMonthly';
import { nowInTimeZone, resolveCharTimeZone } from './timezone';

export type Meal = {
    id: string; charId?: string; date: string; time: string;
    kind: '早餐' | '午餐' | '晚餐' | '夜宵' | '零食' | '饮品' | '水果' | '甜品' | '轻食';
    food: string; note?: string; photo?: string;
    favorite?: boolean; photoRevision?: string; photoCompressed?: boolean;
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
    historical?: boolean;
};

export const MEAL_EVENT = 'sully:meals-changed';
export const MEAL_LIBRARY_EVENT = 'sully:meal-library';
export const MEAL_SETTINGS = 'sully:meal-settings';
export const MEAL_HOURS = [6, 11, 15, 18, 22];
const PREF = 'sully:meals:prefs:';
const PRESET = 'sully:meals:preset';
const STORE = 'meal_book_v1';
export { STORE as MEAL_BOOK_KEY };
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
function weeklyCups(meals: Meal[], day: string) {
    const start = addLocalDays(day, -((parseLocalDateKey(day)!.getDay() + 6) % 7));
    return meals.reduce((sum, m) =>
        m.date >= start && m.date <= day && isTea(m) ? sum + (m.cups || 1) : sum, 0);
}
export function teaStats(meals: Meal[], day: string) {
    const rows = monthlyRows(meals, day.slice(0, 7), '', { date: day, time: '23:59' });
    const { cups, favoriteTea } = monthlyTreats(rows);
    return { week: weeklyCups(meals, day), month: cups, favorite: favoriteTea?.sample.food || '' };
}

export type MealBook = {
    entries: Meal[];
    archives?: Record<string, string[]>;
    favoriteMonths?: string[];
    slots: Record<string, { at: number; state: 'pending' | 'done' | 'failed' }>;
    contacts: { charId: string; at: number; kind: 'care' | 'share'; image: boolean }[];
};
const emptyBook = (): MealBook => ({ entries: [], slots: {}, contacts: [] });
export async function readMealBook(): Promise<MealBook> {
    return (await DB.getAssetRaw(STORE)) || emptyBook();
}

type Archives = Map<string, Meal[]>;
const ARCHIVE = 'meal_archive:';
const allMonths = (book: MealBook) => Object.keys(book.archives || {});
function monthsOf(book: MealBook, ids: Set<string>) {
    return allMonths(book).filter(month => book.archives![month].some(id => ids.has(id)));
}

// Resolve the directory and its month rows in one transaction. Never recreate a missing
// archive from an empty array. That would silently overwrite the old month's directory.
async function accessMeals<T>(mode: IDBTransactionMode, months: (book: MealBook) => string[],
    change: (book: MealBook, store: IDBObjectStore, bins: Archives) => T,
    ledger?: (store: IDBObjectStore, rows: BankTransaction[]) => void): Promise<T> {
    const db = await openDB();
    const tx = db.transaction(ledger ? ['assets', BANK_TX_STORE] : 'assets', mode);
    const done = transactionDone(tx, '读取或保存吃咩');
    const store = tx.objectStore('assets');
    const read = store.get(STORE);
    let result!: T;
    let error: unknown;
    const abort = (e: unknown) => { error = e; tx.abort(); };
    read.onsuccess = () => {
        const book: MealBook = read.result?.data || emptyBook();
        const bins: Archives = new Map();
        const finish = () => {
            result = change(book, store, bins);
            if (mode !== 'readwrite') return;
            for (const [month, rows] of bins) {
                const directory = book.archives ||= {};
                const starred = new Set(book.favoriteMonths);
                if (rows.some(m => m.favorite)) starred.add(month);
                else starred.delete(month);
                book.favoriteMonths = [...starred];
                if (rows.length) {
                    directory[month] = rows.map(m => m.id);
                    store.put({ id: ARCHIVE + month, data: rows });
                } else {
                    delete directory[month];
                    store.delete(ARCHIVE + month);
                }
            }
            store.put({ id: STORE, data: book });
            if (ledger) {
                const bank = tx.objectStore(BANK_TX_STORE);
                const entries = bank.getAll();
                entries.onsuccess = () => {
                    try { ledger(bank, entries.result); } catch (e) { abort(e); }
                };
            }
        };
        try {
            const needed = [...new Set(months(book))];
            let remaining = needed.length;
            if (!remaining) return finish();
            for (const month of needed) {
                const request = store.get(ARCHIVE + month);
                request.onsuccess = () => {
                    try {
                        const rows = request.result?.data;
                        if (rows === undefined && !book.archives?.[month]) bins.set(month, []);
                        else if (Array.isArray(rows)) bins.set(month, rows);
                        else throw new Error(month + ' 的食记暂时无法读取');
                        if (!--remaining) finish();
                    } catch (e) { abort(e); }
                };
            }
        } catch (e) { abort(e); }
    };
    await done.catch(e => { throw error || e; });
    return result;
}

// Regular writes and background generation only need the recent book.
export function updateMealBook<T>(change: (book: MealBook, store: IDBObjectStore) => T): Promise<T> {
    return accessMeals('readwrite', () => [], change);
}

// A past day may straddle the recent book and its archive during migration.
// Read both and insert into the right place under the same write lock.
export function updateMealDay<T>(date: string, today: string,
    change: (book: MealBook, rows: Meal[], insert: (meal: Meal) => void) => T): Promise<T> {
    const month = date.slice(0, 7);
    const archived = date <= addLocalDays(today, -30);
    return accessMeals('readwrite', book => archived || (date < today && book.archives?.[month]) ? [month] : [],
        (book, store, bins) => {
            const rows = book.entries.filter(m => m.date === date);
            const bin = bins.get(month);
            if (bin) rows.push(...bin.filter(m => m.date === date));
            return change(book, rows, meal => {
                if (meal.date !== date) throw new Error('餐点日期不一致');
                if (archived) bin!.unshift(prepareMeal(store, meal));
                else storeMeal(book, store, meal);
                rows.push(meal);
            });
        });
}

export const newMealId = () => 'meal-' + Date.now() + '-' + Math.random().toString(36).slice(2);

function prepareMeal(store: IDBObjectStore, meal: Meal, previous?: Meal): Meal {
    const key = PHOTO + meal.id;
    const next = { ...meal };
    if (meal.photo && meal.photo !== key) {
        store.put({ id: key, data: meal.photo });
        next.photo = key;
        next.photoRevision = newMealId();
    } else if (!meal.photo) {
        if (previous?.photo) store.delete(key);
        delete next.photoCompressed;
        delete next.photoRevision;
    }
    return next;
}
export function storeMeal(book: MealBook, store: IDBObjectStore, meal: Meal) {
    const old = book.entries.find(m => m.id === meal.id);
    const next = prepareMeal(store, old ? { ...meal, favorite: old.favorite } : meal, old);
    book.entries = [next, ...book.entries.filter(m => m.id !== meal.id)];
}
export async function loadMealPhoto(key: string): Promise<string | undefined> {
    return key.startsWith(PHOTO) ? await DB.getAssetRaw(key) || undefined : key;
}

// Read recent entries plus only the months needed for habits or a specific question.
export function readMealWindows(windows: { from: string; to: string }[]) {
    return accessMeals('readonly', book => allMonths(book).filter(month =>
        windows.some(w => w.from.slice(0, 7) <= month && month <= w.to.slice(0, 7))),
        (book, _, bins) => [...book.entries, ...[...bins.values()].flat()]);
}

export async function loadMeals(resolvePhotos = true, month?: string, includeWeekFrom?: string): Promise<Meal[]> {
    const entries = await accessMeals('readonly', book => allMonths(book).filter(k => !month || k === month),
        (book, _, bins) => [...book.entries.filter(m => !month || m.date.startsWith(month + '-')
            || (includeWeekFrom && m.date >= includeWeekFrom && m.date < month + '-01')), ...[...bins.values()].flat()]);
    if (!resolvePhotos) return entries;
    return Promise.all(entries.map(async m => m.photo?.startsWith(PHOTO)
        ? { ...m, photo: await loadMealPhoto(m.photo) } : m));
}

export function loadFavoriteMeals(): Promise<Meal[]> {
    return accessMeals('readonly', book => book.favoriteMonths || [], (book, _, bins) =>
        [book.entries, ...bins.values()].flat().filter(m => m.favorite));
}

export function findMeal(id: string) {
    return accessMeals('readonly', book => monthsOf(book, new Set([id])), (book, _, bins) =>
        [book.entries, ...bins.values()].flat().find(m => m.id === id));
}

function changeMeals(ids: string[], change: (m: Meal, store: IDBObjectStore) => Meal | null | undefined, allowStar = false,
    removal?: 'keep-ledger' | 'remove-linked') {
    const wanted = new Set(ids);
    const removed = new Set<string>();
    if (!wanted.size) return Promise.resolve(0);
    return accessMeals('readwrite', book => monthsOf(book, wanted), (book, store, bins) => {
        let count = 0;
        for (const list of [book.entries, ...bins.values()]) {
            for (let i = list.length - 1; i >= 0; i--) {
                const row = list[i];
                if (!wanted.has(row.id) || (row.favorite && !allowStar)) continue;
                const next = change({ ...row }, store);
                if (next === undefined) continue;
                if (next === null) {
                    removed.add(row.id);
                    if (row.photo) store.delete(PHOTO + row.id);
                    list.splice(i, 1);
                } else {
                    if (next.id !== row.id || next.date !== row.date || next.charId !== row.charId) throw new Error('记录已变动');
                    list[i] = prepareMeal(store, next, row);
                }
                count++;
            }
        }
        return count;
    }, removal && ((store, rows) => detachMeals(store, rows, removed, removal === 'keep-ledger')));
}
export function mutateMeals(ids: string[], change: (m: Meal, store: IDBObjectStore) => Meal | null | undefined,
    cleanup = false) {
    return changeMeals(ids, change, false, cleanup ? 'keep-ledger' : undefined);
}
export async function mutateMeal(id: string, change: (m: Meal, store: IDBObjectStore) => Meal | null | undefined) {
    return (await mutateMeals([id], change)) > 0;
}
export async function setMealFavorite(id: string, favorite: boolean) {
    if (!await changeMeals([id], row => ({ ...row, favorite }), true)) throw new Error('记录已不存在');
    window.dispatchEvent(new Event(MEAL_LIBRARY_EVENT));
}

/** A preview is a snapshot. Only change untouched personal snacks, including starred ones. */
export async function reclassifySnacks(selected: Meal[], target: '甜品' | '水果' | '轻食'): Promise<number> {
    if (!['甜品', '水果', '轻食'].includes(target)) throw new Error('请选择新的分类');
    const preview = new Map(selected.map(row => [row.id, JSON.stringify(row)]));
    const count = await changeMeals([...preview.keys()], row => {
        if (row.charId || row.kind !== '零食' || preview.get(row.id) !== JSON.stringify(row)) return;
        return { ...row, kind: target };
    }, true);
    if (count) window.dispatchEvent(new Event(MEAL_LIBRARY_EVENT));
    return count;
}

export async function archiveMealHistory(characters: CharacterProfile[], now = new Date()) {
    const today = mealClock(undefined, now).date;
    const cutoff = new Map(characters.map(c => [c.id, addLocalDays(mealClock(c, now).date, -30)]));
    const fallback = addLocalDays(today, -30);
    const old = (m: Meal) => m.date <= (cutoff.get(m.charId || '') || fallback);
    if (!(await readMealBook()).entries.some(old)) return 0;
    return accessMeals('readwrite', book => book.entries.filter(old).map(m => m.date.slice(0, 7)), (book, _, bins) => {
        const before = book.entries.length;
        book.entries = book.entries.filter(m => {
            if (!old(m)) return true;
            bins.get(m.date.slice(0, 7))!.push(m);
            return false;
        });
        return before - book.entries.length;
    });
}

// Called by the existing wake/foreground scheduler. This path needs no model or preset.
let lastArchiveDay = '';
let maintenance: Promise<void> | undefined;
export function maintainMealHistory(characters: CharacterProfile[], now = new Date()) {
    const day = [mealClock(undefined, now).date, ...characters.map(c => c.id + ':' + mealClock(c, now).date)].join('|');
    if (maintenance || day === lastArchiveDay) return maintenance || Promise.resolve();
    maintenance = (async () => {
        await archiveMealHistory(characters, now);
        const { runMealArchive } = await import('./mealStorage');
        await runMealArchive(characters, now);
        lastArchiveDay = day;
    })().finally(() => { maintenance = undefined; });
    return maintenance;
}

export async function saveMyMeal(input: Omit<Meal, 'id'> & { id?: string }, link?: LinkChoice) {
    const { date, time } = mealClock();
    if (!parseLocalDateKey(input.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new Error('请填好日期和时间');
    if (!input.food.trim()) throw new Error('填一下吃了什么吧');
    if (input.date > date || (input.date === date && input.time > time)) throw new Error('还没到这个时间哦');
    const month = input.date <= addLocalDays(date, -30) ? input.date.slice(0, 7) : '';
    const id = input.id || newMealId();
    await accessMeals('readwrite', book => [
        ...(input.id ? monthsOf(book, new Set([id])) : []), ...(month ? [month] : []),
    ], (book, store, bins) => {
        const source = [book.entries, ...bins.values()].find(list => list.some(m => m.id === id));
        const old = source?.find(m => m.id === id);
        if (input.charId || (input.id && (!old || old.charId))) throw new Error('只能修改自己的记录');
        if (source && old) source.splice(source.indexOf(old), 1);
        const next = { ...input, id, food: input.food.trim(), favorite: old?.favorite };
        if (input.photo && input.photo === old?.photo) {
            next.photoRevision = old.photoRevision;
            next.photoCompressed = old.photoCompressed;
        } else {
            delete next.photoCompressed;
        }
        const destination = month ? bins.get(month)! : book.entries;
        destination.unshift(prepareMeal(store, next, old));
    }, input.id || link ? (store, rows) => {
        const eaten = parseLocalDateKey(input.date)!;
        const [hours, minutes] = input.time.split(':').map(Number);
        eaten.setHours(hours, minutes);
        syncExpense(store, rows, {
            source: 'meal', sourceId: id, note: input.food.trim(), timestamp: eaten.getTime(),
            category: input.kind === '饮品' ? '饮品' : '餐饮', mealTea: isTea({ ...input, id }),
        }, link);
    } : undefined);
    window.dispatchEvent(new Event(MEAL_EVENT));
}
export async function deleteMeal(id: string) {
    if (!await changeMeals([id], () => null, false, 'remove-linked')) throw new Error('请先取消收藏，或检查记录是否还在。');
    window.dispatchEvent(new Event(MEAL_EVENT));
}

export async function removeCharacterMeals(charId: string) {
    localStorage.removeItem(PREF + charId);
    const { clearMealArchivePolicy } = await import('./mealStorage');
    clearMealArchivePolicy(charId);
    await accessMeals('readwrite', allMonths, (book, store, bins) => {
        const retain = (m: Meal) => {
            if (m.charId !== charId || m.favorite) return true;
            if (m.photo) store.delete(PHOTO + m.id);
            return false;
        };
        book.entries = book.entries.filter(retain);
        for (const [month, rows] of bins) bins.set(month, rows.filter(retain));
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

// Only the aggregate belongs in chat. Leave old notes and photos on the device.
function habitLine(mine: Meal[], clock: ReturnType<typeof mealClock>, week: number, asked: boolean) {
    const month = monthlyRows(mine, clock.date.slice(0, 7), '', clock);
    const { cups, teaCount, fruitCount, pick, acrossCategories } = monthlyHabit(month);
    const since = addLocalDays(clock.date, -6);
    const lunches = mine.filter(m => m.kind === '午餐' && m.date >= since);
    const late = lunches.filter(m => m.time > '15:00').length;
    // Keep one name in the existing line. A mixed-category count isn't a subset of the fruit basket.
    const name = Array.from((pick?.sample.food || '').replace(/\s+|\\[nr]/g, ' ').trim());
    const short = name.slice(0, 14).join('') + (name.length > 14 ? '…' : '');
    const hint = pick && !acrossCategories ? '（其中' + short + pick.count + '次）' : '';
    const tea = pick && isTea(pick.sample);
    const parts = [
        (cups || asked) && '本月奶茶 ' + cups + ' 杯' + (cups !== teaCount || asked && teaCount ? '、' + teaCount + ' 次' : '') + (tea ? hint : ''),
        (week || asked) && '本周奶茶 ' + week + ' 杯',
        (fruitCount || asked) && '本月水果 ' + fruitCount + ' 次' + (tea ? '' : hint),
        acrossCategories && pick && '本月水果捞共' + pick.count + '次（含其他分类）',
        lunches.length ? '近7天午餐' + lunches.length + '次，' + late + '次晚于15:00' : asked && '近7天未记午餐',
    ].filter(Boolean);
    return parts.length ? '对方饮食习惯（按记录） ' + parts.join('；') : '';
}

export function myMealSummary(entries: Meal[], now = new Date(), chat?: { asked: boolean }) {
    const { date, time } = mealClock(undefined, now);
    const mine = entries.filter(m => !m.charId && (m.date < date || (m.date === date && m.time <= time)));
    const today = mine.filter(m => m.date === date).sort((a,b) => a.time.localeCompare(b.time));
    const cups = weeklyCups(mine, date);
    const daily = '对方当地 ' + date + ' ' + time + ' 饮食记录：' + today.slice(-10).map(mealLabel).join('；');
    if (chat) return [today.length && daily, habitLine(mine, { date, time }, cups, chat.asked)].filter(Boolean).join('\n');
    if (!today.length && !cups) return '';
    return daily + (cups ? '（本周奶茶 ' + cups + ' 杯）' : '');
}
export function mealChatContext(entries: Meal[], char: CharacterProfile, now = new Date(),
    { visible = getMealPreferences(char.id).visible, asked = false } = {}) {
    const { date, time } = mealClock(char, now);
    const mine = entries.filter(m => m.charId === char.id && m.date === date && m.time <= time)
        .sort((a,b) => a.time.localeCompare(b.time)).slice(-8).map(mealLabel);
    const other = visible ? myMealSummary(entries, now, { asked }) : '';
    return !mine.length && !other ? '' : [
        '【今日饮食】没记录不代表没吃。按人设和话题决定是否提及，不必报数、催促或说教。',
        mine.length ? '你自己吃过：' + mine.join('；') : '', other,
    ].filter(Boolean).join('\n');
}
