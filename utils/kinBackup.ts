import type { FullBackupData } from '../types';
import { openDB, transactionDone } from './db';
import { kinRelayAsset, parseCircle, type KinCircle } from './kinCircle';

const circles = 'kin-circle:v1:';
const relays = 'kin-relay:v1:';
// ':' is followed by ';' in IndexedDB string key order. Use a half-open
// interval so IDs containing even U+FFFF are covered without scanning photos.
const end = (prefix: string) => prefix.slice(0, -1) + ';';
const range = (prefix: string) => IDBKeyRange.bound(prefix, end(prefix), false, true);

export function includeKinAsset(id: string, mode: FullBackupData['collaborationBackupMode']): boolean {
    return !id.startsWith(relays) && (mode === 'full' || !id.startsWith(circles));
}

function verified(value: unknown, ownerId: unknown): KinCircle {
    if (typeof ownerId !== 'string' || !ownerId.trim() || ownerId.length > 512) throw new Error('亲友圈所属角色异常');
    const circle = parseCircle(value, ownerId);
    if (!circle.revision) throw new Error('亲友圈版本异常');
    return circle;
}

function withoutAvatars(circle: KinCircle): KinCircle {
    for (const contact of circle.contacts) delete contact.avatar;
    return circle;
}

// Read only matching rows, one at a time. parseCircle builds an independent copy.
export async function exportKinText(): Promise<KinCircle[]> {
    const db = await openDB();
    const tx = db.transaction('assets', 'readonly');
    const cursor = tx.objectStore('assets').openCursor(range(circles));
    const result: KinCircle[] = [];
    let failure: unknown;
    cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        try {
            result.push(withoutAvatars(verified(row.value.data, String(row.key).slice(circles.length))));
            row.continue();
        } catch (error) { failure = error; }
    };
    await transactionDone(tx, '备份亲友圈');
    if (failure) throw failure;
    return result;
}

// Replace ordinary assets as usual without clearing the circles or their indexes.
// This is also used during a full restore until both can be replaced atomically.
export function clearOtherAssets(store: IDBObjectStore) {
    store.delete(IDBKeyRange.upperBound(circles, true));
    store.delete(IDBKeyRange.bound(end(circles), relays, false, true));
    store.delete(IDBKeyRange.lowerBound(end(relays)));
}

export function prepareKinImport(data: FullBackupData) {
    const mode = data.collaborationBackupMode ??
        (Array.isArray(data.mediaAssets) && !Array.isArray(data.characters) ? 'media_only' : 'full');
    const replace = mode === 'full' && data.assets !== undefined;
    const records = new Map<string, KinCircle>();
    const add = (circle: KinCircle) => {
        if (records.has(circle.ownerId)) throw new Error('备份中亲友圈重复');
        records.set(circle.ownerId, circle);
    };
    if (data.assets !== undefined) {
        if (!Array.isArray(data.assets)) throw new Error('备份中系统资源格式异常');
        data.assets = data.assets.filter(row => {
            if (typeof row?.id !== 'string') return true;
            if (replace && row.id.startsWith(circles)) add(verified(row.data, row.id.slice(circles.length)));
            return includeKinAsset(row.id, 'media_only');
        });
    }
    if (mode !== 'media_only' && !replace && data.kinCircles !== undefined) {
        if (!Array.isArray(data.kinCircles)) throw new Error('亲友圈备份格式异常');
        for (const item of data.kinCircles) add(withoutAvatars(verified(item, item?.ownerId)));
    }

    const rows = Array.from(records, ([id, circle]) => ({ id: circles + id, data: circle }));
    return {
        rows, replace, clearOtherAssets,
        write(store: IDBObjectStore) {
            if (replace) {
                store.delete(range(circles));
                store.delete(range(relays));
            }
            for (const row of rows) {
                store.put(kinRelayAsset(row.data));
                if (replace) {
                    store.put(row);
                    continue;
                }
                // A text backup never supplies a portrait. Only carry over an
                // existing avatar when both the circle and contact ID match.
                const read = store.get(row.id);
                read.onsuccess = () => {
                    try {
                        if (read.result) {
                            const local = verified(read.result.data, row.data.ownerId);
                            const avatars = new Map(local.contacts.map(c => [c.id, c.avatar]));
                            for (const contact of row.data.contacts) contact.avatar = avatars.get(contact.id);
                        }
                        store.put(row);
                    } catch {
                        // A corrupt local record must not be silently overwritten.
                        store.transaction.abort();
                    }
                };
            }
        },
    };
}
