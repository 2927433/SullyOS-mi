import type { GalleryImage } from '../types';
import { DB } from './db';
import { listContentFavorites } from './contentFavorites';

/** 相册清理的安全边界。收藏及其聊天、相册关联会被保留。 */
export interface SpaceManagerPlan {
    all: GalleryImage[];
    protected: GalleryImage[];
    removable: GalleryImage[];
    estimatedRemovableBytes: number;
}

const galleryKey = (charId: string, imageId: string) => `${charId}\u0000${imageId}`;
const chatKey = (charId: string, messageId: number) => `${charId}\u0000${messageId}`;
const estimateImageBytes = (url: string): number => {
    if (url.startsWith('data:')) {
        const comma = url.indexOf(',');
        if (comma >= 0) return Math.max(0, Math.floor(url.slice(comma + 1).replace(/\s/g, '').length * 0.75));
    }
    return url.length;
};

export async function buildSpaceManagerPlan(): Promise<SpaceManagerPlan> {
    const [all, favorites] = await Promise.all([DB.getGalleryImages(), listContentFavorites()]);
    const protectedGallery = new Set<string>();
    const protectedChat = new Set<string>();
    for (const favorite of favorites) {
        if (favorite.kind !== 'image') continue;
        for (const reference of favorite.references) {
            if (reference.source === 'gallery') protectedGallery.add(galleryKey(reference.charId, reference.galleryImageId));
            if (reference.source === 'chat') protectedChat.add(chatKey(reference.charId, reference.messageId));
        }
    }
    const protectedImages = all.filter(image => protectedGallery.has(galleryKey(image.charId, image.id))
        || (typeof image.sourceMessageId === 'number' && protectedChat.has(chatKey(image.charId, image.sourceMessageId))));
    const protectedKeys = new Set(protectedImages.map(image => galleryKey(image.charId, image.id)));
    const removable = all.filter(image => !protectedKeys.has(galleryKey(image.charId, image.id)));
    return { all, protected: protectedImages, removable,
        estimatedRemovableBytes: removable.reduce((sum, image) => sum + estimateImageBytes(image.url), 0) };
}

export interface SpaceManagerCleanupResult {
    scanned: number;
    protected: number;
    removed: number;
    failed: number;
    estimatedBytes: number;
}

export async function cleanUnprotectedGalleryImages(plan: SpaceManagerPlan, onProgress?: (done: number, total: number) => void): Promise<SpaceManagerCleanupResult> {
    let removed = 0;
    let failed = 0;
    let estimatedBytes = 0;
    for (let index = 0; index < plan.removable.length; index++) {
        const image = plan.removable[index];
        try {
            await DB.deleteGalleryImage(image.id);
            removed++;
            estimatedBytes += estimateImageBytes(image.url);
        } catch {
            failed++;
        }
        onProgress?.(index + 1, plan.removable.length);
    }
    return { scanned: plan.all.length, protected: plan.protected.length, removed, failed, estimatedBytes };
}
