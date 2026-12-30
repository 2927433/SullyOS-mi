import type { CharacterProfile } from '../../types';

/** UI invalidation only; memory_nodes remains the single source of truth. */
export const MEMORY_NODES_CHANGED = 'sully:memory-nodes-changed';
export const PEN_MEMORY_SYNC = 'sully:pen-memory-sync';
export interface PenMemorySync {
    charId: string;
    removed: string[];
    fragments: { id: string; date: string; summary: string; mood: string; palaceMemoryId?: string }[];
}

/** Merge only this receipt's changes into an open character editor or the live OS. */
export function applyPenMemorySync(char: CharacterProfile, detail: PenMemorySync): CharacterProfile {
    if (char.id !== detail.charId) return char;
    const affected = new Set([...detail.removed, ...detail.fragments.map(f => f.palaceMemoryId)]);
    const rest = (char.memories || []).filter(m => !m.palaceMemoryId || !affected.has(m.palaceMemoryId));
    return {...char, memoryPalaceInjection: undefined, memories: [...rest, ...detail.fragments]};
}

export function notifyMemoryNodesChanged(charId?: string): void {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(MEMORY_NODES_CHANGED, { detail: { charId } }));
    }
}
