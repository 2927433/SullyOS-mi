import { describe, expect, it, vi } from 'vitest';
import { buildEnabledPresetBlock, buildEnabledPresetBlockSync, getEnabledPresetTexts } from './promptPresetBridge';
import { listPromptPresets, getCachedPromptPresets } from './presetStore';

vi.mock('./presetStore', () => ({
    listPromptPresets: vi.fn(),
    getCachedPromptPresets: vi.fn(() => []),
}));

const mockedList = vi.mocked(listPromptPresets);

describe('prompt preset bridge', () => {
    it('only returns enabled presets selected for the requested module', async () => {
        mockedList.mockResolvedValue([
            { id: 'global', name: 'global', scope: 'global', modules: ['chat'], text: '全局规则', enabled: true, createdAt: 1, updatedAt: 1 },
            { id: 'phone', name: 'phone', scope: 'global', modules: ['phone_ai'], text: '查手机规则', enabled: true, createdAt: 1, updatedAt: 1 },
            { id: 'off', name: 'off', scope: 'global', modules: ['chat'], text: '关闭规则', enabled: false, createdAt: 1, updatedAt: 1 },
            { id: 'char', name: 'char', scope: 'character', characterId: 'c1', modules: ['chat'], text: '角色规则', enabled: true, createdAt: 1, updatedAt: 2 },
            { id: 'other-char', name: 'other-char', scope: 'character', characterId: 'c2', modules: ['chat'], text: '别的角色规则', enabled: true, createdAt: 1, updatedAt: 3 },
        ] as any);

        await expect(getEnabledPresetTexts('chat', 'c1')).resolves.toEqual(['全局规则', '角色规则']);
        await expect(getEnabledPresetTexts('phone_ai', 'c1')).resolves.toEqual(['查手机规则']);
    });

    it('returns an empty block when no matching preset exists', async () => {
        mockedList.mockResolvedValue([]);
        await expect(buildEnabledPresetBlock('date', 'c1')).resolves.toBe('');
    });

    it('keeps the original prompt text inside a marked block', async () => {
        mockedList.mockResolvedValue([
            { id: 'chat', name: 'chat', scope: 'global', modules: ['chat'], text: '第一行\n**不要改写**', enabled: true, createdAt: 1, updatedAt: 1 },
        ] as any);
        await expect(buildEnabledPresetBlock('chat', 'c1', '测试来源')).resolves.toBe('\n\n### 测试来源\n第一行\n**不要改写**');
    });

    it('sync block stays empty when the local cache has no enabled preset', () => {
        expect(buildEnabledPresetBlockSync('chat', 'c1')).toBe('');
    });
});
