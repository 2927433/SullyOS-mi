import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import { DB } from './db';
import {
    archiveMealHistory, deleteMeal, findMeal, loadFavoriteMeals, loadMealPhoto, loadMeals, maintainMealHistory,
    MEAL_EVENT, readMealBook, removeCharacterMeals, saveMyMeal, setMealFavorite, storeMeal, teaStats, updateMealBook,
    type Meal,
} from './meals';

const when = new Date(2026, 11, 31, 10, 0);
const photo = 'data:image/png;base64,YQ==';
const biscuit = (id: string, date: string, extra?: Partial<Meal>): Meal =>
    ({ id, date, time: '08:14', kind: '早餐', food: '小饼干', ...extra });

beforeEach(async () => {
    vi.stubGlobal('window', new EventTarget());
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(when);
    localStorage.clear();
    await updateMealBook((book, store) => {
        for (const month of Object.keys(book.archives || {})) store.delete('meal_archive:' + month);
        book.archives = {};
        book.favoriteMonths = [];
        book.entries = [];
    });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('吃咩 · 旧版餐桌与按月归档', () => {
    it('默认保留全部记录和原照片，重复及同时归档不重复，聊天只读最近 30 天', async () => {
        await updateMealBook((book, store) => {
            for (const row of [biscuit('spring', '2025-04-02', { photo }), biscuit('old', '2026-12-01'),
                biscuit('recent', '2026-12-02'), biscuit('today', '2026-12-31')]) storeMeal(book, store, row);
            book.slots.here = { at: 13, state: 'done' };
        });
        await Promise.all([maintainMealHistory([], when), archiveMealHistory([], when)]);
        expect(await archiveMealHistory([], when)).toBe(0);
        const book = await readMealBook();
        expect(book.entries.map(m => m.id)).toEqual(['today', 'recent']);
        expect(book.slots.here.at).toBe(13);
        expect(book.archives).toEqual({ '2025-04': ['spring'], '2026-12': ['old'] });
        expect((await loadMeals()).map(m => m.id)).toHaveLength(4);
        expect((await loadMeals(true, '2025-04'))[0].photo).toBe(photo);
        const fetch = vi.spyOn(DB, 'getAssetRaw');
        expect(await loadMeals(false, '2026-12')).toHaveLength(3);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('按角色当地日期跨年归档，收藏保留原餐桌，用户不能改角色的收藏', async () => {
        const east = { id: 'tokyo', customTimezoneEnabled: true, customTimezone: 'Asia/Tokyo' } as CharacterProfile;
        const west = { ...east, id: 'ny', customTimezone: 'America/New_York' };
        await updateMealBook((book, store) => {
            for (const c of [east, west]) storeMeal(book, store, biscuit(c.id, '2026-12-02', { charId: c.id, photo }));
        });
        const event = vi.fn();
        window.addEventListener(MEAL_EVENT, event);
        await setMealFavorite(east.id, true);
        expect(event).not.toHaveBeenCalled();
        expect(await archiveMealHistory([east, west], new Date('2026-12-31T18:00:00Z'))).toBe(1);
        expect((await readMealBook()).entries[0].id).toBe(west.id);
        await expect(saveMyMeal(biscuit(east.id, '2026-11-18'))).rejects.toThrow('只能修改自己的记录');
        await removeCharacterMeals(east.id);
        expect((await loadFavoriteMeals())[0].charId).toBe(east.id);
        expect(await loadMealPhoto('meal_photo:' + east.id)).toBe(photo);
    });

    it('补记直接按月收好，收藏跨月编辑和移回近期保持保护，取消后才能删除', async () => {
        await saveMyMeal({ ...biscuit('tmp', '2026-08-12'), id: undefined, photo });
        const [row] = await loadMeals(false, '2026-08');
        expect((await readMealBook()).entries).toHaveLength(0);
        await setMealFavorite(row.id, true);
        await saveMyMeal({ ...row, date: '2026-07-01' });
        expect(await loadMeals(false, '2026-08')).toHaveLength(0);
        expect((await loadFavoriteMeals())[0]).toMatchObject({ date: '2026-07-01', photoRevision: row.photoRevision });
        await expect(deleteMeal(row.id)).rejects.toThrow('取消收藏');
        expect(await loadMealPhoto(row.photo!)).toBe(photo);
        await saveMyMeal({ ...row, date: '2026-12-30' });
        expect((await readMealBook()).archives).toEqual({});
        expect((await findMeal(row.id))?.favorite).toBe(true);
        await setMealFavorite(row.id, false);
        await deleteMeal(row.id);
        expect(await findMeal(row.id)).toBeUndefined();
        expect(await loadMealPhoto(row.photo!)).toBeUndefined();
    });

    it('跨年第一周奶茶统计包含上月，月度食记只取本月', async () => {
        await saveMyMeal({ ...biscuit('tmp', '2026-12-30'), id: undefined, milkTea: true, cups: 2 });
        const mine = await loadMeals(false, '2027-01', '2026-12-26');
        expect(teaStats(mine, '2027-01-01')).toMatchObject({ week: 2, month: 0 });
        expect(await loadMeals(false, '2027-01')).toHaveLength(0);
    });
});
