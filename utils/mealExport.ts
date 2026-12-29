import { createBackupArchive } from './backupArchive';
import { emojiExtension } from './emojiExport';
import { mealPhotoBlob, mealsInRange, type MealRange } from './mealStorage';
import { shareOrDownloadBlob } from './shareExport';

/** A portable, single-table ZIP. The JSON references files in the ZIP, never
 * IndexedDB keys, API settings or chat messages. Favorites are included. */
export async function exportMeals(range: MealRange, ownerName?: string) {
    const meals = await mealsInRange(range);
    if (!meals.length) throw new Error('这段时间还没有记录。');
    const archive = createBackupArchive();
    const records = [];
    let missing = 0;
    for (const { photo, photoRevision: _, ...fields } of meals) {
        let path: string | undefined;
        if (photo) {
            const original = await mealPhotoBlob(photo);
            if (original?.size) {
                const ext = await emojiExtension(original).catch(() => 'bin');
                path = 'photos/' + String(records.length + 1).padStart(4, '0') + '.' + ext;
                archive.fileBlob(path, original, { compression: 'STORE' });
            } else {
                missing++;
            }
        }
        records.push({ ...fields, photo: path, photoMissing: photo && !path ? true : undefined });
    }
    const name = ownerName?.trim() || range.owner || '我的餐桌';
    archive.file('meals.json', JSON.stringify({ schemaVersion: 1, name, range, meals: records }, null, 2));
    const safe = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 48);
    const period = range.from || range.to ? (range.from || '最早') + '至' + (range.to || '今天') : '全部日期';
    const result = await shareOrDownloadBlob({
        blob: await archive.generateBlob(), fileName: '吃咩-' + safe + '-' + period + '.zip',
        nativeChunked: true, preferDownloadOnWeb: true,
    });
    return { count: records.length, missing, cancelled: result === 'cancelled' };
}
