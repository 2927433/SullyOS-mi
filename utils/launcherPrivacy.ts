import type { OSTheme } from '../types';

/** A folder, including its title and image, belongs only to the personal desktop.
 * A flat list of valid app IDs can still travel with a theme as before. */
export function appearanceOnly<T extends { launcherFolders?: unknown; launcherRows?: unknown }>(theme: T) {
    const copy = { ...theme };
    delete copy.launcherFolders;
    delete copy.launcherRows;
    return copy;
}

/** Switch appearance without moving a folder's anchor or replaying icon migrations. */
export function applyDesktopAppearance(preset: OSTheme, current: OSTheme): OSTheme {
    const next = { ...appearanceOnly(preset), launcherFolders: current.launcherFolders, launcherRows: current.launcherRows };
    if (current.launcherFolders?.length || !preset.launcherAppOrder) {
        next.launcherAppOrder = current.launcherAppOrder;
        next.launcherMomentsPlaced = current.launcherMomentsPlaced;
        next.launcherShijiPlaced = current.launcherShijiPlaced;
    }
    return next;
}
