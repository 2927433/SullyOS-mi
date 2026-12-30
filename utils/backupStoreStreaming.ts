import { DB } from './db';
import { createV2ArrayFieldWriter, type ZipFileWriter } from './backupFormat';

/** One snapshot transaction per store, one record at a time. Transform must be
 * synchronous: waiting for external I/O inside an IDB cursor closes its tx.
 * Finished shards immediately leave the object heap through the Blob writer. */
export async function streamBackupArrayStore(
    zip: ZipFileWriter,
    storeName: string,
    field: string,
    options: {
        transform?: (item: any, index: number) => any;
        onSerialized?: (json: string) => void;
    } = {},
): Promise<{ parts: number; count: number }> {
    const writer = createV2ArrayFieldWriter(zip, field, {
        limits: { maxLen: 4 * 1024 * 1024, maxItems: 500, hardMaxLen: 256 * 1024 * 1024 },
        onSerialized: options.onSerialized,
    });
    let index = 0;
    await DB.streamRawStoreData(storeName, item => {
        // 备份保持当前数值，尤其是尚未手动整理的旧记忆关联。
        writer.appendSync([options.transform ? options.transform(item, index++) : item]);
    });
    return writer.finish();
}
