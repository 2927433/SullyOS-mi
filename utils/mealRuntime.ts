import type { ApiPreset, CharacterProfile, UserProfile } from '../types';
import { DB } from './db';
import { parseLocalDateKey } from './localDate';
import {
    getMealPreferences, getMealPresetId, findMeal, loadMealPhoto, MEAL_EVENT, MEAL_LIBRARY_EVENT, mealChatContext, mealClock,
    mealLabel, mealSlotKey, myMealSummary, newMealId, readMealBook, readMealWindows, storeMeal, updateMealBook, updateMealDay,
    type Meal, type MealBook, type MealInput, type MealPreferences, type MealProposal,
} from './meals';
import { asksAboutMealHabits, mealLookup, mealRecallContext } from './mealRecall';
import { isMealTimeValid, parseMealProposal } from './mealPrompt';
import { buildMealBackground, generateMealImage, generateMeals, resolveMealApi } from './mealGeneration';

export { mealQuestion } from './mealRecall';

type Trigger = 'manual' | 'chat' | 'auto';
const MINUTE = 60000;
const modeMatches = (p: MealPreferences, trigger: Trigger) =>
    trigger === 'manual' || p.mode === (trigger === 'chat' ? 'B' : 'C');
const slotId = (id: string, slot: string) => id + '/' + slot;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const isQuiet = (p: MealPreferences, time: string) => p.quietStart <= p.quietEnd
    ? time >= p.quietStart && time < p.quietEnd
    : time >= p.quietStart || time < p.quietEnd;

function inputFor(char: CharacterProfile, user: UserProfile, entries: Meal[], now: Date, pastDay?: string): MealInput {
    const prefs = getMealPreferences(char.id);
    const { date, time } = pastDay ? { date: pastDay, time: '23:59' } : mealClock(char, now);
    const previous = entries.filter(m => m.charId === char.id && (m.date < date || (m.date === date && m.time <= time)))
        .sort((a,b) => (b.date+b.time).localeCompare(a.date+a.time)).slice(0, 16).map(({ photo, ...rest }) => rest);
    if (pastDay) return {
        char, user, date, time, historical: true, previous, userSummary: '',
        prefs: { ...prefs, visible: false, care: false, share: false, images: false },
    };
    return { char, user, date, time, previous, userSummary: prefs.visible ? myMealSummary(entries, now) : '',
        prefs: { ...prefs, care: prefs.care && prefs.visible } };
}

function canRequest(book: MealBook, key: string, at: number, manual: boolean) {
    const last = book.slots[key];
    if (!last) return true;
    if (last.state === 'pending') return at - last.at > 5 * MINUTE;
    if (manual) return true;
    return last.state === 'failed' && at - last.at > 30 * MINUTE;
}

function reserveContact(book: MealBook, charId: string, prefs: MealPreferences, care: boolean, share: boolean, hasPrompt: boolean, now: Date) {
    const at = now.getTime();
    const local = mealClock(undefined, now);
    if (isQuiet(prefs, local.time)) return;
    book.contacts = book.contacts.filter(c => at - c.at < 48 * 60 * MINUTE);
    const own = book.contacts.filter(c => c.charId === charId);
    if (own.some(c => at - c.at < 120 * MINUTE)) return;
    const today = own.filter(c => mealClock(undefined, new Date(c.at)).date === local.date);
    const mayCare = care && prefs.visible && prefs.care
        && today.filter(c => c.kind === 'care').length < prefs.careLimit
        && !book.contacts.some(c => c.kind === 'care' && at - c.at < 180 * MINUTE);
    const mayShare = share && prefs.share && today.filter(c => c.kind === 'share').length < prefs.shareLimit;
    if (!mayCare && !mayShare) return;
    const kind = mayCare ? 'care' as const : 'share' as const;
    const image = kind === 'share' && hasPrompt && prefs.images && today.filter(c => c.image).length < prefs.imageLimit;
    const contact = { charId, at, kind, image };
    book.contacts.push(contact);
    return contact;
}

function makeCard(meal: Meal, shareText?: string) {
    return { type: 'meal_card' as const, content: '[吃咩 · ' + meal.date + '] ' + mealLabel(meal) + (shareText ? ' · ' + shareText : ''),
        metadata: { meal, shareText } };
}

export async function shareMyMeal(meal: Meal, char: CharacterProfile) {
    const current = await findMeal(meal.id);
    if (!current || current.charId) throw new Error('没有找到这条记录');
    const photo = current.photo && await loadMealPhoto(current.photo);
    await DB.saveMessage({ charId: char.id, role: 'user', ...makeCard({ ...current, photo }) });
}

async function applyProposal(char: CharacterProfile, slot: string, cutoff: string, proposal: MealProposal, trigger: Trigger, reservation?: number) {
    const now = new Date();
    const key = slotId(char.id, slot);
    const date = slot.split('@')[0];
    const clock = mealClock(char, now);
    const fresh = date === clock.date && slot === mealSlotKey(char, now) && minutes(clock.time) - minutes(cutoff) <= 60;
    if (date > clock.date || (date === clock.date && cutoff > clock.time)) return 0;
    const prefs = getMealPreferences(char.id);
    if (!modeMatches(prefs, trigger)) return 0;
    const result = await updateMealDay(date, clock.date, (book, rows, insert) => {
        if (reservation !== undefined && book.slots[key]?.at !== reservation) return;
        if (reservation === undefined && book.slots[key]?.state === 'done') return;
        book.slots[key] = { at: now.getTime(), state: 'done' };
        let count = 0;
        let card: { meal: Meal; text: string; prompt?: string } | undefined;
        for (const item of proposal.meals) {
            if (!isMealTimeValid(item.kind, item.time, cutoff) || !item.food.trim()) continue;
            const duplicate = rows.some(m => m.charId === char.id &&
                (m.time === item.time && m.kind === item.kind || m.kind === item.kind &&
                    (['早餐','午餐','晚餐'].includes(m.kind) || m.food === item.food)));
            if (duplicate) continue;
            const meal: Meal = { id: newMealId(), charId: char.id, date, time: item.time,
                kind: item.kind, food: item.food.trim(), note: item.note };
            insert(meal);
            count++;
            if (item.shareText?.trim() && minutes(clock.time) - minutes(item.time) <= 90 && (!card || item.time >= card.meal.time)) {
                card = { meal, text: item.shareText.trim(), prompt: item.imagePrompt };
            }
        }
        const care = proposal.careText?.trim();
        const contact = fresh && reserveContact(book, char.id, prefs, !!care, !!card, !!card?.prompt, now);
        return { count, contact, care, card };
    });
    if (!result) return 0;
    // A historical save refreshes the diary without waking the autonomous meal scheduler.
    window.dispatchEvent(new Event(date < clock.date ? MEAL_LIBRARY_EVENT : MEAL_EVENT));
    const { count, contact, care, card } = result;
    if (!contact) return count;
    // Images are optional. A failed image must never discard a valid diary entry.
    if (contact.image && card?.prompt) {
        try {
            const photo = await generateMealImage(char, card.prompt, prefs.provider);
            card.meal.photo = photo;
            await updateMealBook((book, store) => {
                if (book.entries.some(m => m.id === card.meal.id)) storeMeal(book, store, card.meal);
            });
            window.dispatchEvent(new Event(MEAL_EVENT));
        } catch { /* Keep the text card. */ }
    }
    const latest = getMealPreferences(char.id);
    if (!modeMatches(latest, trigger) || isQuiet(latest, mealClock().time)) return count;
    if (contact.kind === 'care' ? !latest.visible || !latest.care : !latest.share) return count;
    if (contact.kind === 'share' && card && !(await findMeal(card.meal.id))) return count;
    const msg = contact.kind === 'share' && card ? makeCard(card.meal, card.text) : { type: 'text' as const, content: care! };
    await DB.saveMessageOnce('meal/' + key + '/' + contact.at, { charId: char.id, role: 'assistant', ...msg });
    window.dispatchEvent(new CustomEvent('proactive-message-sent', {
        detail: { charId: char.id, charName: char.name, body: msg.content },
    }));
    return count;
}

export async function requestMeals(char: CharacterProfile, user: UserProfile, presets: ApiPreset[], trigger: Trigger, pastDay?: string): Promise<number> {
    const now = new Date();
    const today = mealClock(char, now).date;
    if (pastDay !== undefined && (trigger !== 'manual' || !parseLocalDateKey(pastDay) || pastDay >= today)) {
        throw new Error('只能手动补记 TA 当地今天之前的餐点');
    }
    const slot = pastDay ? pastDay + '@history' : mealSlotKey(char, now);
    const key = slotId(char.id, slot);
    const at = now.getTime();
    if (!modeMatches(getMealPreferences(char.id), trigger) || (trigger === 'auto' && slot.endsWith('@00'))) return 0;
    const presetId = getMealPresetId();
    const api = resolveMealApi(presets, presetId);
    const reserve = (book: MealBook, rows: Meal[]) => {
        if (!canRequest(book, key, at, trigger === 'manual')) return;
        for (const k of Object.keys(book.slots)) if (at - book.slots[k].at > 7 * 86400000) delete book.slots[k];
        book.slots[key] = { at, state: 'pending' };
        return inputFor(char, user, rows, now, pastDay);
    };
    const input = pastDay
        ? await updateMealDay(pastDay, today, reserve)
        : await updateMealBook(book => reserve(book, book.entries));
    if (!input) return 0;
    try {
        const proposal = await generateMeals(input, api);
        if (getMealPresetId() !== presetId || !modeMatches(getMealPreferences(char.id), trigger)) {
            await updateMealBook(book => { if (book.slots[key]?.at === at) delete book.slots[key]; });
            return 0;
        }
        return await applyProposal(char, slot, input.time, proposal, trigger, at);
    } catch (e) {
        await updateMealBook(book => {
            if (book.slots[key]?.at === at && book.slots[key].state === 'pending') book.slots[key].state = 'failed';
        });
        throw e;
    }
}

export async function receiveCloudMeal(charId: string, slotKey: string, time: string, rawText: string) {
    if (!getMealPresetId() || getMealPreferences(charId).mode !== 'C' || !/^\d{4}-\d{2}-\d{2}@(06|11|15|18|22)$/.test(slotKey)) return;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || time.slice(0,2) !== slotKey.slice(-2)) return;
    const char = await DB.getCharacter(charId);
    if (!char) return;
    await applyProposal(char, slotKey, time, parseMealProposal(rawText, time, slotKey.slice(0,10)), 'auto');
}

export async function mealsForChat(char: CharacterProfile, user: UserProfile, presets: ApiPreset[], trigger: boolean, question = '') {
    let now = new Date();
    const asked = asksAboutMealHabits(question);
    const lookup = asked ? null : mealLookup(question, char, now);
    if (trigger && !lookup && !asked && getMealPreferences(char.id).mode === 'B' && getMealPresetId() &&
        canRequest(await readMealBook(), slotId(char.id, mealSlotKey(char)), Date.now(), false)) {
        // Keep chat responsive even if the independent service is unavailable.
        const task = requestMeals(char, user, presets, 'chat').catch(() => 0);
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([task, new Promise(resolve => { timer = setTimeout(resolve, 2200); })]);
        clearTimeout(timer);
        now = new Date();
    }
    const visible = getMealPreferences(char.id).visible;
    const windows: { from: string; to: string }[] = lookup?.windows.filter(w => w.owner || visible) || [];
    // On the 31st, the first day's meals can already be archived. Weekly and
    // seven-day totals use the recent book, even across a month boundary.
    const today = mealClock(undefined, now).date;
    if (visible) windows.push({ from: today.slice(0, 7) + '-01', to: today });
    const entries = await readMealWindows(windows);
    const canSee = visible && getMealPreferences(char.id).visible;
    const history = lookup ? mealRecallContext(entries, lookup, canSee) : '';
    return [mealChatContext(entries, char, now, { visible: canSee, asked }), history].filter(Boolean).join('\n');
}

/** Only mode C can enqueue work. Offline users still get a local check on return. */
export async function syncMeals(characters: CharacterProfile[], user: UserProfile, presets: ApiPreset[]) {
    const { trackedMealCloudIds, syncMealCloud, mealCloudAvailable } = await import('./mealCloud');
    const tracked = new Set(trackedMealCloudIds());
    const ids = new Set([...tracked, ...characters.filter(c => getMealPreferences(c.id).mode === 'C').map(c => c.id)]);
    if (!ids.size) return;
    const presetId = getMealPresetId();
    let api;
    try { api = resolveMealApi(presets, presetId); } catch { api = null; }
    const cloud = !!api && await mealCloudAvailable().catch(() => false);
    // Reuse one read only across consecutive local checks with no intervening work.
    // requestMeals always claims its own slot in a fresh write transaction.
    let localBook: MealBook | undefined;
    for (const id of ids) {
        const char = characters.find(c => c.id === id);
        const checkCloud = cloud || tracked.has(id);
        if (checkCloud) localBook = undefined;
        try {
            if (!char || !api || getMealPreferences(id).mode !== 'C') {
                if (tracked.has(id)) await syncMealCloud(char || { id } as CharacterProfile, null, '');
                continue;
            }
            if (presetId !== getMealPresetId()) break;
            const now = new Date();
            const slot = mealSlotKey(char, now);
            if (!checkCloud && slot.endsWith('@00')) continue;
            const book = localBook ?? await readMealBook();
            let queued: string[] = [];
            if (checkCloud) {
                const input = inputFor(char, user, book.entries, now);
                const background = await buildMealBackground(input).catch(() => '');
                if (getMealPreferences(id).mode !== 'C' || presetId !== getMealPresetId()) continue;
                if (background && input.prefs.visible === getMealPreferences(id).visible) {
                    queued = await syncMealCloud(char, api, background).catch(() => []);
                } else if (tracked.has(id)) {
                    await syncMealCloud(char, null, '').catch(() => []);
                }
            }
            if (!queued.includes(slot) && !slot.endsWith('@00') && canRequest(book, slotId(id, slot), now.getTime(), false)) {
                localBook = undefined;
                await requestMeals(char, user, presets, 'auto');
            } else if (!checkCloud) {
                localBook = book;
            }
        } catch { /* An unavailable role or API should not block other characters. */ }
    }
}
