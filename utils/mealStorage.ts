import type { CharacterProfile } from '../types';
import { blobToDataUrl, dataUrlToBlob, getBlobForRef, isBlobRef } from './blobRef';
import { processImageToBlob } from './file';
import { addLocalDays, parseLocalDateKey } from './localDate';
import { loadMealPhoto, loadMeals, mealClock, MEAL_LIBRARY_EVENT, mutateMeal, mutateMeals, type Meal } from './meals';

export type MealArchivePolicy = 'keep' | 'compress' | 'text';
export type MealCleanupAction = 'photos' | 'records';
/** Empty owner = my table. A missing date bound is open. Both dates are inclusive. */
export type MealRange = { owner: string; from?: string; to?: string };
type Totals = { count: number; photos: number; favorites: number; bytes: number };
export type MealCleanupPreview = Readonly<Totals & {
    action: MealCleanupAction;
    range: Readonly<MealRange>;
    targets: ReadonlyMap<string, string>;
}>;

const policyKey = (owner: string) => 'sully:meals:archive:' + owner;

export function getMealArchivePolicy(owner: string): MealArchivePolicy {
    try {
        const value = localStorage.getItem(policyKey(owner));
        if (value === 'compress' || value === 'text') return value;
    } catch { /* No access to a saved preference means no permission to clean up. */ }
    return 'keep';
}

export function clearMealArchivePolicy(owner: string) {
    localStorage.removeItem(policyKey(owner));
}

export function setMealArchivePolicy(owner: string, policy: MealArchivePolicy) {
    if (policy === 'keep') clearMealArchivePolicy(owner);
    else localStorage.setItem(policyKey(owner), policy);
}

export function mealArchiveCutoff(char?: CharacterProfile, now = new Date()) {
    return addLocalDays(mealClock(char, now).date, -90);
}

export function formatMealBytes(bytes: number) {
    if (bytes < 1024) return bytes + ' B';
    const unit = Math.min(3, Math.floor(Math.log2(bytes) / 10));
    return (bytes / 1024 ** unit).toFixed(1) + [' B', ' KB', ' MB', ' GB'][unit];
}

function inRange(meal: Meal, { owner, from, to }: MealRange) {
    return (meal.charId ?? '') === owner && !!parseLocalDateKey(meal.date)
        && (!from || meal.date >= from) && (!to || meal.date <= to);
}

export async function mealsInRange(range: MealRange) {
    const { owner, from, to } = range;
    if (typeof owner !== 'string' || (from && !parseLocalDateKey(from))
        || (to && !parseLocalDateKey(to)) || (from && to && from > to)) {
        throw new Error('请检查餐桌和日期范围');
    }
    return (await loadMeals(false)).filter(meal => inRange(meal, range));
}

/** Only read local assets. Never follow links in imported data. */
export async function mealPhotoBlob(photo: string): Promise<Blob | null> {
    const source = await loadMealPhoto(photo);
    if (isBlobRef(source)) return getBlobForRef(source);
    if (!source || !source.startsWith('data:image/')) return null;
    try { return dataUrlToBlob(source); } catch { return null; }
}

const metadataBytes = (meal: Meal) => new Blob([JSON.stringify(meal)]).size;
const withoutPhoto = (meal: Meal): Meal => ({
    ...meal, photo: undefined, photoRevision: undefined, photoCompressed: undefined,
});

// The meal owns the data URL or reference string, never the underlying shared
// blob. Count linked images in usage but exclude them from reclaim estimates.
async function photoBytes(key: string, linked?: Set<string>) {
    const source = await loadMealPhoto(key);
    if (!source) return 0;
    let bytes = source.length;
    if (linked && isBlobRef(source) && !linked.has(source)) {
        const blob = await getBlobForRef(source);
        bytes += blob?.size ?? 0;
        linked.add(source);
    }
    return bytes;
}

export async function mealStorageUsage() {
    const totals = new Map<string, Totals & { owner: string }>();
    const linked = new Set<string>();
    // Do not resolve the whole library of image data into memory at once.
    for (const meal of await loadMeals(false)) {
        const owner = meal.charId ?? '';
        const row = totals.get(owner) ?? { owner, count: 0, photos: 0, favorites: 0, bytes: 0 };
        row.count++;
        if (meal.favorite) row.favorites++;
        row.bytes += metadataBytes(meal);
        if (meal.photo) {
            row.photos++;
            row.bytes += await photoBytes(meal.photo, linked);
        }
        totals.set(owner, row);
    }
    return [...totals.values()];
}

export async function previewMealCleanup(range: MealRange, action: MealCleanupAction): Promise<MealCleanupPreview> {
    const scope = Object.freeze({ ...range });
    const targets = new Map<string, string>();
    let bytes = 0, favorites = 0, photos = 0;
    for (const meal of await mealsInRange(scope)) {
        if (action === 'photos' && !meal.photo) continue;
        if (meal.favorite) { favorites++; continue; }
        // Includes photoRevision. The asset key alone is stable across photo replacements.
        targets.set(meal.id, JSON.stringify(meal));
        bytes += metadataBytes(meal) - (action === 'photos' ? metadataBytes(withoutPhoto(meal)) : 0);
        if (meal.photo) {
            photos++;
            bytes += await photoBytes(meal.photo);
        }
    }
    return Object.freeze({ range: scope, action, targets, count: targets.size, bytes, favorites, photos });
}

function unchanged(meal: Meal, preview: MealCleanupPreview) {
    return !meal.favorite && inRange(meal, preview.range)
        && preview.targets.get(meal.id) === JSON.stringify(meal);
}

function notify(count: number) {
    if (count) window.dispatchEvent(new Event(MEAL_LIBRARY_EVENT));
}

export async function applyMealCleanup(preview: MealCleanupPreview) {
    const changed = await mutateMeals([...preview.targets.keys()], current => {
        if (!unchanged(current, preview)) return;
        if (preview.action === 'records') return null;
        if (preview.action === 'photos' && current.photo) return withoutPhoto(current);
    }, preview.action === 'records' && !preview.range.owner);
    notify(changed);
    return changed;
}

async function smallerPhoto(key: string): Promise<string | undefined> {
    const source = await mealPhotoBlob(key);
    if (!source || !/^image\/(jpeg|png|webp)$/i.test(source.type)) return;
    const file = new File([source], 'meal', { type: source.type });
    const resized = await processImageToBlob(file, { maxWidth: 640, quality: 0.7, forceJpeg: true });
    if (resized.size > 0 && resized.size < source.size) return blobToDataUrl(resized);
}

/** Optional single-table run immediately after the user confirms a policy.
 * Scheduled runs only touch photos and never remove a meal. */
export async function runMealArchive(
    characters: CharacterProfile[], now = new Date(), owner?: string, preview?: MealCleanupPreview,
): Promise<number> {
    const rules = new Map<string, { policy: MealArchivePolicy; to: string }>();
    for (const char of [undefined, ...characters]) {
        const id = char?.id ?? '';
        if (owner !== undefined && owner !== id) continue;
        const policy = getMealArchivePolicy(id);
        if (policy !== 'keep') rules.set(id, { policy, to: mealArchiveCutoff(char, now) });
    }
    if (!rules.size) return 0;

    const remove = new Map<string, string>();
    const compress: Meal[] = [];
    for (const meal of await loadMeals(false)) {
        const rule = rules.get(meal.charId ?? '');
        if (!rule || meal.favorite || !meal.photo || meal.date > rule.to || !parseLocalDateKey(meal.date)) continue;
        if (preview && !unchanged(meal, preview)) continue;
        if (rule.policy === 'text') remove.set(meal.id, JSON.stringify(meal));
        else if (!meal.photoCompressed) compress.push(meal);
    }

    let count = 0;
    try {
        if (remove.size) {
            count += await mutateMeals([...remove.keys()], current => {
                if (!current.favorite && remove.get(current.id) === JSON.stringify(current)
                    && getMealArchivePolicy(current.charId ?? '') === 'text') return withoutPhoto(current);
            });
        }
        for (const meal of compress) {
            if (getMealArchivePolicy(meal.charId ?? '') !== 'compress') continue;
            let photo: string | undefined;
            try { photo = await smallerPhoto(meal.photo!); }
            catch { continue; } // Unsupported or damaged photos retain the original.
            if (!photo) continue;
            const changed = await mutateMeal(meal.id, current => {
                if (current.favorite || JSON.stringify(current) !== JSON.stringify(meal)
                    || getMealArchivePolicy(current.charId ?? '') !== 'compress') return;
                return { ...current, photo, photoCompressed: true };
            });
            if (changed) count++;
        }
        return count;
    } finally {
        notify(count);
    }
}
