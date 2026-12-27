import {
    getCachedPromptPresets,
    listPromptPresets,
    type PromptPreset,
    type PresetModule,
} from './presetStore';

/**
 * 预设只作为一个可选附加层读取。
 * 这里不接触主数据库、角色记忆或记忆宫殿，读取失败时也返回空字符串，
 * 保证没有预设或旧浏览器不支持独立 IndexedDB 时，原请求保持原样。
 */
export const presetMatches = (
    preset: PromptPreset,
    module: PresetModule,
    characterId?: string,
): boolean => {
    const modules = Array.isArray(preset.modules) && preset.modules.length > 0
        ? preset.modules
        : (preset.module ? [preset.module] : []);
    if (!preset.enabled || !preset.text?.trim() || !modules.includes(module)) return false;
    if (preset.scope === 'character') return !!characterId && preset.characterId === characterId;
    // `module` was the old scope value. Treat it as a global slot for backward
    // compatibility with the first version of the standalone Preset app.
    return preset.scope === 'global' || preset.scope === 'module';
};

export async function getEnabledPresetTexts(
    module: PresetModule,
    characterId?: string,
): Promise<string[]> {
    try {
        const presets = await listPromptPresets();
        return presets
            .filter(preset => presetMatches(preset, module, characterId))
            .sort((a, b) => {
                // Keep the global rule first, then the character-specific rule.
                const aCharacter = a.scope === 'character' ? 1 : 0;
                const bCharacter = b.scope === 'character' ? 1 : 0;
                return aCharacter - bCharacter || a.updatedAt - b.updatedAt;
            })
            .map(preset => preset.text.trim())
            .filter(Boolean);
    } catch (error) {
        console.warn('[PromptPresetBridge] failed to read presets, keeping original prompt', error);
        return [];
    }
}

export async function buildEnabledPresetBlock(
    module: PresetModule,
    characterId?: string,
    label = '用户预设',
): Promise<string> {
    const texts = await getEnabledPresetTexts(module, characterId);
    if (texts.length === 0) return '';
    // The text itself is preserved byte-for-byte apart from trimming surrounding
    // whitespace. The heading only marks the injection source for debugging.
    return `\n\n### ${label}\n${texts.join('\n\n')}`;
}

/** Synchronous hot path used by prompt assembly. It never waits on IndexedDB. */
export function buildEnabledPresetBlockSync(
    module: PresetModule,
    characterId?: string,
    label = '用户预设',
): string {
    const texts = getCachedPromptPresets()
        .filter(preset => presetMatches(preset, module, characterId))
        .sort((a, b) => (a.scope === 'character' ? 1 : 0) - (b.scope === 'character' ? 1 : 0) || a.updatedAt - b.updatedAt)
        .map(preset => preset.text.trim())
        .filter(Boolean);
    return texts.length ? `\n\n### ${label}\n${texts.join('\n\n')}` : '';
}
