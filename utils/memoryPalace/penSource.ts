import type { CharacterProfile, MemoryFragment } from '../../types';

/** 笔友会回忆可召回、可撤回。自动维护不能将它复制到脱离原节点的摘要中。 */
export const PEN_MEMORY_PREFIX = 'pen_memory_';

export function isPenMemory(id: string): boolean {
    return id.startsWith(PEN_MEMORY_PREFIX);
}

export function isPenArchive(memory: MemoryFragment): boolean {
    return !!memory.palaceMemoryId && isPenMemory(memory.palaceMemoryId);
}

/** 维护提示中不能复用可能含有故事正文的整段聊天召回缓存。 */
export function forMemoryMaintenance(profile: CharacterProfile): CharacterProfile {
    return profile.memoryPalaceInjection && profile.memories?.some(isPenArchive)
        ? { ...profile, memoryPalaceInjection: undefined }
        : profile;
}
