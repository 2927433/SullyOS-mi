import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { putImageBlob } from './blobRef';
import { exportMeals } from './mealExport';
import { archiveMealHistory, loadMeals, storeMeal, updateMealBook, type Meal } from './meals';
import { shareOrDownloadBlob } from './shareExport';

vi.mock('./shareExport', () => ({ shareOrDownloadBlob: vi.fn() }));
const save = vi.mocked(shareOrDownloadBlob);
const meal: Meal = { id: 'lunch', charId: 'east', date: '2026-09-13', time: '12:01', kind: '午餐', food: '豆腐' };

beforeEach(async () => {
    vi.stubGlobal('window', new EventTarget());
    save.mockReset().mockResolvedValue('downloaded');
    await updateMealBook((book, store) => {
        for (const month of Object.keys(book.archives || {})) store.delete('meal_archive:' + month);
        book.archives = {};
        book.entries = [];
    });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('ZIP 包含范围内的收藏和原图，支持共享图片，缺图保留文字，不导出其他角色与私聊', async () => {
    const token = await putImageBlob(new Blob(['original'], { type: 'image/jpeg' }));
    await updateMealBook((book, store) => {
        storeMeal(book, store, { ...meal, photo: 'data:image/png;base64,' + btoa('from-data'), favorite: true });
        storeMeal(book, store, { ...meal, id: '../foo', photo: token });
        storeMeal(book, store, { ...meal, id: 'gone', note: '保留备注', photo: 'blobref:missing' });
        storeMeal(book, store, { ...meal, id: 'mine', charId: undefined });
        storeMeal(book, store, { ...meal, id: 'other', charId: 'west' });
        storeMeal(book, store, { ...meal, id: 'newer', date: '2026-09-14' });
    });
    await archiveMealHistory([], new Date(2026, 11, 31));
    const before = await loadMeals();
    const range = { owner: 'east', from: '2026-09-13', to: '2026-09-13' };
    expect(await exportMeals(range, '阿/咩')).toEqual({ count: 3, missing: 1, cancelled: false });
    const [{ fileName, blob }] = save.mock.calls[0];
    expect(fileName).toBe('吃咩-阿_咩-2026-09-13至2026-09-13.zip');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer(), { checkCRC32: true });
    const manifest = await zip.file('meals.json')!.async('text');
    expect(manifest).not.toMatch(/blobref:|meal_photo:|data:image\/|photoRevision/);
    const { meals } = JSON.parse(manifest) as { meals: Meal[] };
    expect(meals).toHaveLength(3);
    const favorite = meals.find(m => m.id === 'lunch')!;
    expect(favorite.favorite).toBe(true);
    expect(await zip.file(favorite.photo!)!.async('text')).toBe('from-data');
    const shared = meals.find(m => m.id === '../foo')!;
    expect(shared.photo).toMatch(/^photos\/\d+\.jpg$/);
    expect(await zip.file(shared.photo!)!.async('text')).toBe('original');
    expect(meals.find(m => m.id === 'gone')).toMatchObject({ note: '保留备注', photoMissing: true });
    expect(await loadMeals()).toEqual(before);
});

it('空范围不下载，取消分享不提示成功', async () => {
    await expect(exportMeals({ owner: '' })).rejects.toThrow('没有记录');
    expect(save).not.toHaveBeenCalled();
    await updateMealBook((book, store) => storeMeal(book, store, meal));
    save.mockResolvedValueOnce('cancelled');
    expect(await exportMeals({ owner: 'east' })).toEqual({ count: 1, missing: 0, cancelled: true });
});
