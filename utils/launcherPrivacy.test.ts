import { describe, expect, it } from 'vitest';
import type { AppearancePreset, OSTheme } from '../types';
import { collectBlobRefs } from './backupBlobs';
import { stripBackupImages } from './backupExport';
import { validateBeautyPackage } from './beautyShareContract';
import { runBlobGc } from './blobGc';
import { getBlobForRef, isBlobRef, migrateAppearancePresetBlobRefs, restoreBlobRef, restoreLauncherCovers } from './blobRef';
import { applyDesktopAppearance, appearanceOnly } from './launcherPrivacy';

const token = 'blobref:img_home_folder';
const folder = { id: 'folder-test', name: '自己的小秘密', appIds: ['journal', 'study'], cover: token };
const desktop = {
    wallpaper: 'default', launcherRows: 4, launcherFolders: [folder], launcherAppOrder: ['study', 'journal'],
    launcherMomentsPlaced: true, launcherShijiPlaced: true,
} as OSTheme;

describe('桌面文件夹存储', () => {
    it('美化存档、包验证和导入不会传递本机文件夹、封面与行数', async () => {
        const pack = { type: 'sully_appearance_preset', name: '星空', version: 1, id: 'test', createdAt: 1, theme: desktop };
        const saved = appearanceOnly(desktop);
        expect(saved).not.toHaveProperty('launcherFolders');
        expect(saved).not.toHaveProperty('launcherRows');
        expect(saved.launcherAppOrder).toEqual(desktop.launcherAppOrder);
        expect(validateBeautyPackage(pack).data.theme).toEqual(saved);
        expect((await migrateAppearancePresetBlobRefs(pack as AppearancePreset)).theme).toEqual(saved);
        expect(desktop.launcherFolders).toEqual([folder]);
    });

    it('应用预设时保留自己的分组、位置、密度；没有文件夹时保留预设排序能力', () => {
        const incoming = { wallpaper: 'new', launcherAppOrder: ['journal', 'study'], launcherRows: 5, launcherFolders: [] } as unknown as OSTheme;
        expect(applyDesktopAppearance(incoming, desktop)).toEqual({ ...desktop, wallpaper: 'new' });
        const plain = applyDesktopAppearance(incoming, { ...desktop, launcherFolders: undefined });
        expect(plain.launcherAppOrder).toEqual(incoming.launcherAppOrder);
        expect(plain.launcherFolders).toBeUndefined();
        expect(plain.launcherRows).toBe(4);
    });

    it('完整备份收录封面，纯文字备份保留文件夹名称和成员', () => {
        const refs = new Set<string>();
        collectBlobRefs(JSON.stringify({ theme: desktop }), refs);
        expect([...refs]).toEqual([token]);
        expect(stripBackupImages(desktop).launcherFolders).toEqual([{ ...folder, cover: '' }]);
    });

    it('OS 主题独占的封面不会被清理，解除引用后可回收', async () => {
        await restoreBlobRef(token, new Blob(['photo'], { type: 'image/png' }));
        localStorage.setItem('os_theme', JSON.stringify(desktop));
        try {
            expect((await runBlobGc({ minAgeMs: 0 })).aborted).toBe(false);
            expect(await getBlobForRef(token)).not.toBeNull();
        } finally {
            localStorage.removeItem('os_theme');
        }
        await runBlobGc({ minAgeMs: 0 });
        expect(await getBlobForRef(token)).toBeNull();
    });

    it('恢复时只留下本地令牌，旧包中的图片重新写入 Blob 存储', async () => {
        const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        const restored = { launcherFolders: [token, pixel, 'assets/missing.png', 'blob:expired', ''].map(cover => ({ ...folder, cover })) };
        await restoreLauncherCovers(restored);
        const covers = restored.launcherFolders.map(f => f.cover);
        expect(covers[0]).toBe(token);
        expect(isBlobRef(covers[1])).toBe(true);
        expect((await getBlobForRef(covers[1]))?.type).toBe('image/png');
        expect(covers.slice(2)).toEqual([undefined, undefined, undefined]);
    });
});
