import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import { getBlobForRef, putImageBlob } from './blobRef';
import { processImageToBlob } from './file';
import {
    archiveMealHistory, findMeal, loadMealPhoto, loadMeals, MEAL_EVENT, MEAL_LIBRARY_EVENT,
    mutateMeal, setMealFavorite, storeMeal, updateMealBook, type Meal,
} from './meals';
import {
    applyMealCleanup, clearMealArchivePolicy, getMealArchivePolicy, mealArchiveCutoff,
    mealStorageUsage, previewMealCleanup, runMealArchive, setMealArchivePolicy,
} from './mealStorage';

vi.mock('./file', () => ({ processImageToBlob: vi.fn() }));

const now = new Date('2026-12-31T18:05:00Z');
const east = { id: 'east', customTimezoneEnabled: true, customTimezone: 'Asia/Tokyo' } as CharacterProfile;
const west = { ...east, id: 'west', customTimezone: 'America/New_York' };
const photo = 'data:image/png;base64,' + btoa('a much bigger image');
const tiny = new Blob(['test'], { type: 'image/jpeg' });
const sample = (id: string, extra?: Partial<Meal>): Meal => ({
    id, time: '08:30', date: '2026-10-03', food: '肉包', kind: '早餐', photo, ...extra,
});
async function seed(...rows: Meal[]) {
    await updateMealBook((book, store) => {
        for (const row of rows) storeMeal(book, store, row);
    });
}

beforeEach(async () => {
    vi.stubGlobal('window', new EventTarget());
    vi.mocked(processImageToBlob).mockReset().mockResolvedValue(tiny);
    localStorage.clear();
    await updateMealBook((book, store) => {
        for (const month of Object.keys(book.archives || {})) store.delete('meal_archive:' + month);
        book.archives = {};
        book.entries = [];
    });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('吃咩 · 储藏室', () => {
    it('完整保留是默认值，未知策略也不处理；按各自日期满 90 天才移除照片', async () => {
        expect(mealArchiveCutoff(east, now)).toBe('2026-10-03');
        expect(mealArchiveCutoff(west, now)).toBe('2026-10-02');
        await seed(sample('east', { charId: east.id }), sample('west', { charId: west.id }),
            sample('star', { charId: east.id, favorite: true }), sample('mine', { date: '2026-09-01' }));
        await archiveMealHistory([east, west], now);
        expect(getMealArchivePolicy('')).toBe('keep');
        expect(await runMealArchive([east, west], now)).toBe(0);
        localStorage.setItem('sully:meals:archive:east', 'unknown');
        expect(getMealArchivePolicy(east.id)).toBe('keep');
        for (const owner of ['', east.id, west.id]) setMealArchivePolicy(owner, 'text');
        expect(await runMealArchive([east, west], now, east.id)).toBe(1);
        expect(await findMeal('east')).toMatchObject({ food: '肉包', photo: undefined });
        clearMealArchivePolicy('');
        expect(await runMealArchive([east, west], now)).toBe(0);
        expect((await loadMeals()).filter(m => m.photo === photo).map(m => m.id).sort()).toEqual(['mine', 'star', 'west']);
        expect(await loadMeals(false)).toHaveLength(4);
    });

    it('清理预览绑定餐桌和日期，跳过收藏、期间修改、换图、新增和刚被收藏的记录', async () => {
        await seed(sample('old', { date: '2026-10-02' }), sample('star', { favorite: true }),
            sample('protected'), sample('edit'), sample('new-image'), sample('delete'),
            sample('text', { photo: undefined }), sample('another', { charId: west.id }));
        await archiveMealHistory([east, west], now);
        const preview = await previewMealCleanup({ owner: '', from: '2026-10-03', to: '2026-10-03' }, 'records');
        expect(preview).toMatchObject({ count: 5, photos: 4, favorites: 1 });
        expect(preview.bytes).toBeGreaterThan(4 * photo.length);
        await setMealFavorite('protected', true);
        await mutateMeal('edit', row => ({ ...row, note: '刚改过' }));
        await mutateMeal('new-image', row => ({ ...row, photo: 'data:image/png;base64,AQ==' }));
        await seed(sample('new'));
        const network = vi.fn(), refresh = vi.fn();
        window.addEventListener(MEAL_EVENT, network);
        window.addEventListener(MEAL_LIBRARY_EVENT, refresh);
        expect(await applyMealCleanup(preview)).toBe(2);
        expect(await applyMealCleanup(preview)).toBe(0);
        expect(await loadMealPhoto('meal_photo:delete')).toBeUndefined();
        expect((await loadMeals(false)).map(m => m.id).sort()).toEqual(['another', 'edit', 'new', 'new-image', 'old', 'protected', 'star']);
        expect(refresh).toHaveBeenCalledOnce();
        expect(network).not.toHaveBeenCalled();
        await expect(previewMealCleanup({ owner: '', from: '2026-02-30' }, 'records')).rejects.toThrow();
        await expect(previewMealCleanup({ owner: '', from: '2026-10-04', to: '2026-10-03' }, 'photos')).rejects.toThrow();
    });

    it('只清照片保留文字与共享原图，预计释放不包含共享空间', async () => {
        const original = new Blob(['a'.repeat(2048)], { type: 'image/png' });
        const shared = await putImageBlob(original);
        await seed(sample('shared', { charId: east.id, photo: shared }), sample('star', { charId: east.id, favorite: true }),
            sample('mine'), sample('no-photo', { charId: east.id, photo: undefined }));
        const stats = await mealStorageUsage();
        const usage = stats.find(row => row.owner === east.id);
        expect(usage).toMatchObject({ count: 3, photos: 2, favorites: 1 });
        expect(usage!.bytes).toBeGreaterThan(original.size);
        const preview = await previewMealCleanup({ owner: east.id }, 'photos');
        expect(preview).toMatchObject({ count: 1, photos: 1, favorites: 1 });
        expect(preview.bytes).toBeLessThan(original.size);
        expect(await applyMealCleanup(preview)).toBe(1);
        expect(await findMeal('shared')).toMatchObject({ food: '肉包', photo: undefined });
        expect((await getBlobForRef(shared))?.size).toBe(original.size);
        expect(await loadMealPhoto('meal_photo:star')).toBe(photo);
    });

    it('仅压缩一次；预览后新记录、收藏、转换失败和体积变大的保留原样', async () => {
        await seed(sample('small'), sample('star', { favorite: true }), sample('broken'), sample('large'));
        const preview = await previewMealCleanup({ owner: '' }, 'photos');
        await seed(sample('late'));
        setMealArchivePolicy('', 'compress');
        vi.mocked(processImageToBlob).mockResolvedValueOnce(new Blob(['x'.repeat(100)])).mockRejectedValueOnce(new Error('损坏'));
        expect(await runMealArchive([], now, '', preview)).toBe(1);
        expect(await findMeal('small')).toMatchObject({ photoCompressed: true });
        expect(await loadMealPhoto('meal_photo:small')).toBe('data:image/jpeg;base64,' + btoa('test'));
        for (const id of ['broken', 'star', 'large', 'late']) expect(await loadMealPhoto('meal_photo:' + id)).toBe(photo);
        expect(await runMealArchive([], now)).toBe(3);
        expect(await runMealArchive([], now)).toBe(0);
    });

    it('压缩期间收藏或更改策略会阻止写回，避免覆盖并发修改', async () => {
        await seed(sample('during'));
        setMealArchivePolicy('', 'compress');
        vi.mocked(processImageToBlob).mockImplementationOnce(async () => {
            await setMealFavorite('during', true);
            return tiny;
        });
        expect(await runMealArchive([], now)).toBe(0);
        await setMealFavorite('during', false);
        vi.mocked(processImageToBlob).mockImplementationOnce(async () => {
            setMealArchivePolicy('', 'keep');
            return tiny;
        });
        expect(await runMealArchive([], now)).toBe(0);
        expect(await loadMealPhoto('meal_photo:during')).toBe(photo);
    });

    it('压缩时更换的照片不能被旧结果覆盖，压缩共享照片只替换吃咩的副本', async () => {
        const original = new Blob(['original in chat'], { type: 'image/jpeg' });
        const token = await putImageBlob(original);
        await seed(sample('stale'), sample('linked', { photo: token }));
        setMealArchivePolicy('', 'compress');
        vi.mocked(processImageToBlob).mockImplementation(async file => {
            if (file.type === 'image/png') {
                await mutateMeal('stale', m => ({ ...m, photo: 'data:image/jpeg;base64,YQ==' }));
            }
            return tiny;
        });
        expect(await runMealArchive([], now)).toBe(1);
        expect(await loadMealPhoto('meal_photo:stale')).toBe('data:image/jpeg;base64,YQ==');
        expect(await loadMealPhoto('meal_photo:linked')).toBe('data:image/jpeg;base64,' + btoa('test'));
        expect(await (await getBlobForRef(token))?.text()).toBe('original in chat');
    });
});
