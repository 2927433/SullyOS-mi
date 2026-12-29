// @vitest-environment jsdom
import React, { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PresetApp from '../apps/PresetApp';
import type { CharacterProfile, UserProfile } from '../types';
import {
    deletePromptPreset, exportPromptPresets, importPromptPresets, listPromptPresets,
    savePromptPreset, setPromptPresetEnabled,
} from './presetStore';
import { buildEnabledPresetBlockSync } from './promptPresetBridge';
import { consumeDiaryPresetTarget, diaryPresetText, openDiaryPresets } from './soloDiaryPresets';

const os = vi.hoisted(() => ({
    characters: [{ id: 'a', name: '小松' }, { id: 'b', name: '小栗' }],
    activeCharacterId: 'a', addToast: vi.fn(), closeApp: vi.fn(),
}));
vi.mock('../context/OSContext', () => ({ useOS: () => os }));

const [a, b] = os.characters as CharacterProfile[];
const user = { name: '小禾' } as UserProfile;

afterEach(async () => {
    for (const { id } of await listPromptPresets()) await deletePromptPreset(id);
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

describe('日记预设', () => {
    it('全局和当前角色单向叠加，按需读取最新启用状态，不影响聊天和其他角色', async () => {
        await savePromptPreset({ modules: ['chat'], text: '聊天要求', enabled: true });
        await expect(diaryPresetText(a, user)).resolves.toBe('');
        const own = await savePromptPreset({
            modules: ['diary'], scope: 'character', characterId: a.id,
            text: '{{char}}写给{{ user }}的回页', enabled: true,
        });
        await savePromptPreset({ modules: ['diary'], scope: 'global', text: '不必总结', enabled: true });
        await expect(diaryPresetText(a, user)).resolves.toContain('不必总结\n\n小松写给小禾的回页');
        await expect(diaryPresetText(b, user)).resolves.not.toContain('回页');
        await expect(diaryPresetText(a, user)).resolves.not.toContain('聊天要求');
        expect(buildEnabledPresetBlockSync('chat', a.id)).toBe('\n\n### 用户预设\n聊天要求');
        await setPromptPresetEnabled(own.id, false);
        await expect(diaryPresetText(a, user)).resolves.not.toContain('回页');
    });

    it('导出和重新导入保留原文与日记模块', async () => {
        const saved = await savePromptPreset({ modules: ['diary'], text: '{{char}}不写总结', enabled: true });
        const exported = await exportPromptPresets();
        await deletePromptPreset(saved.id);
        await importPromptPresets(exported);
        await expect(diaryPresetText(b, user)).resolves.toContain('小栗不写总结');
        expect(buildEnabledPresetBlockSync('chat', b.id)).toBe('');
        expect((await listPromptPresets())[0].text).toBe('{{char}}不写总结');
    });

    it('从日记跳转时定位对应角色，新建和切换模块后只勾选当前模块', async () => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const host = document.createElement('div');
        const root = createRoot(host);
        const checked = () => [...host.querySelectorAll('input:checked')].map(el => el.parentElement?.textContent);
        const click = async (label: string) => {
            const button = [...host.querySelectorAll('button')].find(el => el.textContent?.includes(label));
            await act(async () => { button!.click(); });
        };
        openDiaryPresets(b.id);
        try {
            await act(async () => {
                root.render(React.createElement(StrictMode, null, React.createElement(PresetApp)));
            });
            await act(async () => { await listPromptPresets(); });
            expect(consumeDiaryPresetTarget()).toBeUndefined();
            expect(host.querySelector('select')?.value).toBe(b.id);
            expect(os.activeCharacterId).toBe(a.id);
            expect(checked()).toEqual(['🐿️ 日记']);
            await click('新建');
            expect(checked()).toEqual(['🐿️ 日记']);
            await click('普通聊天');
            expect(checked()).toEqual(['💬 普通聊天']);
            await click('日记');
            expect(checked()).toEqual(['🐿️ 日记']);
        } finally {
            await act(async () => { root.unmount(); });
        }
    });
});
