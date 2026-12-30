import { AppID, type AppConfig, type LauncherFolder, type OSTheme } from '../types';

export type LauncherEntry = AppConfig | LauncherFolder;
const slots = 8; // First two pages each have two rows, the second split across two 2×2 tiles.

export function orderedIds(saved: string[] | undefined, available: string[]) {
    const remaining = new Set(available);
    const valid = Array.isArray(saved) ? saved.filter(id => remaining.delete(id)) : [];
    return [...valid, ...remaining];
}

/** Only place special icons on install or when upgrading from a build without them.
 * After the one-time move an explicit reorder always wins, including on remount. */
export function launcherOrder(theme: Pick<OSTheme, 'launcherAppOrder' | 'launcherMomentsPlaced' | 'launcherShijiPlaced'>, available: string[]) {
    const saved = Array.isArray(theme.launcherAppOrder) ? theme.launcherAppOrder : undefined;
    const ids = orderedIds(saved, available);
    const place = (id: AppID, at: number) => {
        const from = ids.indexOf(id);
        if (from < 0 || saved?.includes(id)) return;
        ids.splice(from, 1);
        ids.splice(at, 0, id);
    };
    place(AppID.Monitor, slots);
    place(AppID.PurchaseApproval, slots + 1);
    place(AppID.Meals, slots + 2);
    const life = ids.indexOf(AppID.LifeSim);
    if (life >= 0) place(AppID.Stellar, life + 1);
    place(AppID.VRWorld, 2 * slots);
    place(AppID.FAQ, 3 * slots);
    const bank = ids.indexOf(AppID.Bank);
    const moments = ids.indexOf(AppID.Moments);
    if (!theme.launcherMomentsPlaced && bank >= 0 && bank < slots && moments >= slots) {
        [ids[bank], ids[moments]] = [ids[moments], ids[bank]];
    }
    const shop = ids.indexOf(AppID.Songwriting);
    const study = ids.indexOf(AppID.Study);
    if (!theme.launcherShijiPlaced && shop >= 0) {
        if (study >= slots && study < 2 * slots) {
            [ids[study], ids[shop]] = [ids[shop], ids[study]];
        } else if (shop < slots || shop >= 2 * slots) {
            ids.splice(shop, 1);
            ids.splice(slots + 4, 0, AppID.Songwriting);
        }
    }
    return ids;
}

/** Each installed id belongs to at most one folder. Invalid or stale entries
 * cannot hide real apps, join the dock, or create nested folders. */
export function visibleFolders(raw: LauncherFolder[] | undefined, available: string[]): LauncherFolder[] {
    if (!Array.isArray(raw)) return [];
    const ids = new Set<string>();
    const free = new Set(available);
    free.delete(AppID.CharCreatorDev);
    return raw.flatMap(f => {
        if (!f || typeof f.id !== 'string' || !f.id.startsWith('folder-') ||
            ids.has(f.id) || !Array.isArray(f.appIds)) return [];
        const appIds = f.appIds.filter(id => free.delete(id));
        if (!appIds.length) return [];
        ids.add(f.id);
        const name = typeof f.name === 'string' ? f.name.trim().slice(0, 32) : '';
        const cover = typeof f.cover === 'string' && f.cover.startsWith('blobref:') ? f.cover : undefined;
        return [{ id: f.id, name: name || '文件夹', appIds, cover }];
    });
}

/** Keep the persisted order backwards-compatible. Every app id stays in it,
 * and a folder takes the place of its first member on the desktop. */
export function launcherEntries(order: string[], folders: LauncherFolder[], apps: AppConfig[]): LauncherEntry[] {
    const byId = new Map<string, LauncherEntry>(apps.map(app => [app.id, app]));
    for (const folder of folders) for (const id of folder.appIds) byId.set(id, folder);
    const seen = new Set<string>();
    const result: LauncherEntry[] = [];
    for (const id of order) {
        const entry = byId.get(id);
        if (!entry || seen.has(entry.id)) continue;
        seen.add(entry.id);
        result.push(entry);
    }
    return result;
}

const members = (entry: LauncherEntry) => 'appIds' in entry ? entry.appIds : [entry.id];

export function moveLauncherEntry(entries: LauncherEntry[], source: string, target: string) {
    const from = entries.findIndex(entry => entry.id === source);
    const to = entries.findIndex(entry => entry.id === target);
    const next = [...entries];
    if (from >= 0 && to >= 0) [next[from], next[to]] = [next[to], next[from]];
    return next.flatMap(members);
}

export function saveLauncherFolder(entries: LauncherEntry[], folder: LauncherFolder) {
    const selected = new Set(folder.appIds);
    const editing = entries.some(item => item.id === folder.id);
    // Keep the original slot while editing. Items removed from the folder
    // reappear next to it, including all members when the folder dissolves.
    let placed = false;
    return entries.flatMap(item => {
        if (item.id === folder.id) return [...folder.appIds, ...members(item).filter(id => !selected.has(id))];
        if (!selected.has(item.id)) return members(item);
        if (placed || editing) return [];
        placed = true;
        return folder.appIds;
    });
}

export function launcherRows(available: number, iconHeight: number, gap: number, preference: OSTheme['launcherRows']) {
    const limit = typeof preference === 'number' && [2,3,4,5].includes(preference) ? preference : 5;
    return Math.min(limit, Math.max(1, Math.floor((available + gap) / (iconHeight + gap))));
}

export function launcherPages<T>(entries: T[], thirdRows: number, otherRows: number, hasWidgets: boolean) {
    const pages = [entries.slice(0, slots), entries.slice(slots, 2 * slots)];
    let offset = slots * 2;
    if (offset < entries.length || hasWidgets) {
        pages.push(entries.slice(offset, offset + 4 * thirdRows));
        offset += 4 * thirdRows;
    }
    for (; offset < entries.length; offset += 4 * otherRows) {
        pages.push(entries.slice(offset, offset + 4 * otherRows));
    }
    return pages;
}
