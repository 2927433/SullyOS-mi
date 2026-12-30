import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB } from './db';
import { getBlobForRef } from './blobRef';
import { loadNestAssets, saveNestAssets, NestAssetError, type CustomAsset } from './nestCustomAssets';

const KEY = 'room_custom_assets_list';
const LEGACY = 'room_custom_assets';
const asset: CustomAsset = {
    id: 'rug', name: '地毯', image: 'https://example.org/rug.png', defaultScale: 1,
    visibility: 'character', assignedCharIds: ['char1'], itemType: 'rug',
};
const data = JSON.stringify([asset]);

beforeEach(async () => {
    await DB.deleteAsset(KEY);
    localStorage.removeItem(LEGACY);
});
afterEach(() => { vi.restoreAllMocks(); });

// put 成功时，事务仍可能因磁盘空间不足等原因被中止。
function onPutSuccess(run: (tx: IDBTransaction) => void) {
    const put = IDBObjectStore.prototype.put;
    return vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
        const request = put.call(this, value, key);
        if (this.name === 'assets' && value.id === KEY) request.addEventListener('success', () => run(this.transaction));
        return request;
    });
}

describe('小小窝自定义素材迁移', () => {
    it.each([data, '[]'])('旧键已有完整格式或为空数组时仍需提交，重复挂载只迁移一次 (%#)', async raw => {
        localStorage.setItem(LEGACY, raw);
        const writes = onPutSuccess(() => expect(localStorage.getItem(LEGACY)).toBe(raw));
        const [first, second] = await Promise.all([loadNestAssets(), loadNestAssets()]);
        expect(first.assets).toEqual(JSON.parse(raw));
        expect(first).toEqual(second);
        expect(writes).toHaveBeenCalledTimes(1);
        expect(await DB.getAsset(KEY)).toBe(raw);
        expect(localStorage.getItem(LEGACY)).toBeNull();
        expect(await loadNestAssets()).toEqual(first);
        expect(writes).toHaveBeenCalledTimes(1);
    });

    it('事务回滚保留旧键，重试可还原旧字段并把内嵌图片存为 Blob', async () => {
        const old = JSON.stringify([{ name: '旧桌子', image: 'data:image/png;base64,YWJj', extra: '保留' }]);
        localStorage.setItem(LEGACY, old);
        const abort = onPutSuccess(tx => tx.abort());
        await expect(loadNestAssets()).rejects.toThrow();
        expect(localStorage.getItem(LEGACY)).toBe(old);
        expect(await DB.getAsset(KEY)).toBeNull();
        abort.mockRestore();
        const result = await loadNestAssets();
        expect(result.assets[0]).toMatchObject({
            id: expect.any(String), name: '旧桌子', visibility: 'public', defaultScale: 1, extra: '保留',
        });
        expect(await (await getBlobForRef(result.assets[0].image))?.text()).toBe('abc');
        expect(await DB.getAsset(KEY)).toBe(JSON.stringify(result.assets));
        expect(localStorage.getItem(LEGACY)).toBeNull();
    });

    it.each(['', 'null', '{', '{}', '[null]', '[{"image":5,"name":"x"}]', JSON.stringify([asset, asset])])(
        '损坏记录不当成空库，也不用旧键覆盖 (%#)', async raw => {
            localStorage.setItem(LEGACY, raw);
            await expect(loadNestAssets()).rejects.toBeInstanceOf(NestAssetError);
            expect(localStorage.getItem(LEGACY)).toBe(raw);
            expect(await DB.getAssetRaw(KEY)).toBeNull();
            await DB.saveAsset(KEY, raw);
            localStorage.setItem(LEGACY, data);
            await expect(loadNestAssets()).rejects.toBeInstanceOf(NestAssetError);
            expect(await DB.getAssetRaw(KEY)).toBe(raw);
            expect(localStorage.getItem(LEGACY)).toBe(data);
        },
    );

    it('读取事务失败不回退旧键，已有库优先且不依赖 localStorage 权限', async () => {
        await DB.saveAsset(KEY, '[]');
        localStorage.setItem(LEGACY, data);
        const get = IDBObjectStore.prototype.get;
        vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementationOnce(function (this: IDBObjectStore, key) {
            const request = get.call(this, key);
            request.addEventListener('success', () => this.transaction.abort());
            return request;
        });
        await expect(loadNestAssets()).rejects.toThrow();
        expect(localStorage.getItem(LEGACY)).toBe(data);
        vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
        expect((await loadNestAssets()).assets).toEqual([]);
        await DB.deleteAsset(KEY);
        await expect(loadNestAssets()).rejects.toThrow('blocked');
        expect(await DB.getAsset(KEY)).toBeNull();
    });

    it('提交期间旧值发生变化时保留新值并提示用户', async () => {
        localStorage.setItem(LEGACY, data);
        onPutSuccess(() => localStorage.setItem(LEGACY, '[]'));
        expect((await loadNestAssets()).warning).toBeTruthy();
        expect(localStorage.getItem(LEGACY)).toBe('[]');
        expect(await DB.getAsset(KEY)).toBe(data);
    });

    it('清理旧键失败不影响已提交的素材库', async () => {
        localStorage.setItem(LEGACY, data);
        vi.spyOn(localStorage, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
        expect((await loadNestAssets()).warning).toBeTruthy();
        expect(localStorage.getItem(LEGACY)).toBe(data);
        expect((await loadNestAssets()).assets).toEqual([asset]);
    });
});

describe('小小窝自定义素材保存', () => {
    it('新增与删除等到事务提交才成功，失败后保留原记录并可重试', async () => {
        const empty = await loadNestAssets();
        const created = await saveNestAssets(empty, [asset]);
        const abort = onPutSuccess(tx => tx.abort());
        await expect(saveNestAssets(created, [])).rejects.toThrow();
        expect(created.assets).toEqual([asset]);
        expect(await DB.getAsset(KEY)).toBe(data);
        abort.mockRestore();
        expect((await saveNestAssets(created, [])).assets).toEqual([]);
        expect(await DB.getAsset(KEY)).toBe('[]');
    });

    it('不允许较慢的编辑或批量导入覆盖另一份已提交的数据', async () => {
        const empty = await loadNestAssets();
        const saved = await saveNestAssets(empty, [asset]);
        await expect(saveNestAssets(empty, [])).rejects.toBeInstanceOf(NestAssetError);
        const edited = await saveNestAssets(saved, [{ ...asset, name: '新地毯' }]);
        await expect(saveNestAssets(saved, [])).rejects.toBeInstanceOf(NestAssetError);
        expect(await DB.getAsset(KEY)).toEqual(edited.raw);
    });
});
