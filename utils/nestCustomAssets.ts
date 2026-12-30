import { isBlobRef, migrateDataUrlToRef } from './blobRef';
import { openDB, transactionDone } from './db';

const KEY = 'room_custom_assets_list';
const LEGACY = 'room_custom_assets';

export type CustomAsset = {
    id: string;
    name: string;
    image: string;
    defaultScale: number;
    description?: string;
    visibility: 'public' | 'character';
    assignedCharIds?: string[];
    itemType?: 'furniture' | 'rug';
};

export type NestAssetLibrary = {
    assets: CustomAsset[];
    raw: string | null;
    warning?: string;
};

export class NestAssetError extends Error {}

function damaged(): never {
    throw new NestAssetError('自定义素材数据异常，已保留原数据并暂停写入。请检查备份后重试。');
}

function parseAssets(raw: string) {
    let rows: unknown;
    try { rows = JSON.parse(raw); } catch { damaged(); }
    if (!Array.isArray(rows)) damaged();
    const ids = new Set<string>();
    let changed = false;
    const assets: CustomAsset[] = rows.map(a => {
        if (!a || typeof a.name !== 'string' || typeof a.image !== 'string' || !a.image ||
            (a.id != null && typeof a.id !== 'string') ||
            (a.visibility != null && a.visibility !== 'public' && a.visibility !== 'character') ||
            (a.description != null && typeof a.description !== 'string') ||
            (a.itemType != null && a.itemType !== 'furniture' && a.itemType !== 'rug') ||
            (a.defaultScale != null && !Number.isFinite(a.defaultScale)) ||
            (a.assignedCharIds != null && (!Array.isArray(a.assignedCharIds) ||
                !a.assignedCharIds.every((id: unknown) => typeof id === 'string')))) damaged();
        if (!a.id || !a.visibility || a.defaultScale == null) {
            a.id ||= `asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            a.visibility ||= 'public';
            a.defaultScale ??= 1;
            changed = true;
        }
        if (ids.has(a.id)) damaged();
        ids.add(a.id);
        return a;
    });
    return { assets, changed };
}

// 图像转换、批量导入、跨标签页编辑期间，素材库可能已更新。比对和写入必须在同一个事务。
export async function saveNestAssets(previous: NestAssetLibrary, assets: CustomAsset[]): Promise<NestAssetLibrary> {
    const raw = JSON.stringify(assets);
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const store = tx.objectStore('assets');
    const read = store.get(KEY);
    let matched = false;
    read.onsuccess = () => {
        if (previous.raw === null ? read.result !== undefined : read.result?.data !== previous.raw) return;
        try {
            store.put({ id: KEY, data: raw });
            matched = true;
        } catch {
            tx.abort();
        }
    };
    await transactionDone(tx, '保存自定义素材');
    if (!matched) throw new NestAssetError('自定义素材已在别处更改，本次未覆盖。请重新打开小小窝再试。');
    return { assets, raw };
}

async function readNestAssets(): Promise<NestAssetLibrary> {
    // 只有整行不存在才回退到旧键。空字符串、缺 data 等情况不能当成空库。
    const db = await openDB();
    const tx = db.transaction('assets', 'readonly');
    const read = tx.objectStore('assets').get(KEY);
    await transactionDone(tx, '读取自定义素材');
    const fromLegacy = read.result === undefined;
    const raw = fromLegacy ? localStorage.getItem(LEGACY) : read.result.data;
    if (fromLegacy && raw === null) return { assets: [], raw: null };
    if (typeof raw !== 'string') damaged();
    const { assets, changed } = parseAssets(raw);
    let needsSave = fromLegacy || changed;
    for (const asset of assets) {
        if (!asset.image.startsWith('data:')) continue;
        const ref = await migrateDataUrlToRef(asset.image);
        if (isBlobRef(ref)) {
            asset.image = ref;
            needsSave = true;
        }
    }
    if (!needsSave) return { assets, raw };
    const library = await saveNestAssets({ assets, raw: fromLegacy ? null : raw }, assets);
    if (fromLegacy) {
        // 只清理本次成功迁移的原文，不能删除等待事务期间产生的新值。
        try {
            if (localStorage.getItem(LEGACY) === raw) localStorage.removeItem(LEGACY);
            else library.warning = '旧版素材已变化，已保留本地副本。';
        } catch {
            library.warning = '自定义素材已保存，旧版副本未能清理。';
        }
    }
    return library;
}

// React 严格模式的两次挂载共用同一次迁移。失败后可以重新读取。
let pending: Promise<NestAssetLibrary> | undefined;
export function loadNestAssets() {
    return pending ??= readNestAssets().finally(() => { pending = undefined; });
}
