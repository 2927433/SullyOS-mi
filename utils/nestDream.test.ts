// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, DreamLog } from '../types';
import DreamTheater from '../apps/DreamTheater';
import { dreamSimStore } from './dreamSimStore';
import { dreamDetails, findDreams, keepDream, readDream } from './nestDream';

const sample = {
    archetype: 'ocean', title: '海底来信', keywords: ['风铃', '潮汐', '风铃', 6, '船票', '椰树'],
    murmur: '别惊动潮汐', fragments: [{ kind: 'line', text: '窗台上长出了一片海。' }],
    buff: { label: '平静', description: '心情意外地平静' },
};
const script = readDream(JSON.stringify(sample), 'ocean', true);
const page: DreamLog = { id: 'kept', timestamp: 1, archetype: 'ocean', fragmentsCount: 1, script, favorite: true };
const userProfile = { name: '夏夏', avatar: '', bio: '' };
const os = { characters: [], apiPresets: [], userProfile, addToast: vi.fn(), updateCharacter: vi.fn() };
vi.mock('../context/OSContext', () => ({ useOS: () => os }));
vi.mock('../utils/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('../components/os/CdnImg', () => ({ default: () => null }));

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'));
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    dreamSimStore.reset();
    localStorage.clear();
});

describe('梦的残页', () => {
    it('意象可选，梦话只偶尔出现，深眠永远保持安静', () => {
        expect(dreamDetails('风铃', true)).toMatch(/风铃.*\n.*keywords.*\n.*murmur/);
        expect(dreamDetails('', false)).not.toMatch(/murmur|素材/);
        expect(script).toMatchObject({ keywords: ['风铃', '潮汐', '船票'], murmur: '别惊动潮汐' });
        expect(readDream(JSON.stringify(sample), 'ocean', false).murmur).toBeUndefined();
        expect(readDream(JSON.stringify(sample), 'deepsleep', true))
            .toMatchObject({ archetype: 'deepsleep', fragments: [], keywords: [], murmur: undefined });
        expect(() => readDream('{"archetype":"sweet","fragments":[null]}', 'sweet', false)).toThrow('为空');
        expect(() => readDream('{"archetype":"sweet","fragments":[', 'sweet', false)).toThrow('格式');
    });

    it('收藏的旧梦跳过 30 页轮换；无关键词的历史片段仍可搜索', () => {
        const old = { ...page, id: 'old', title: '旧梦', script: undefined, favorite: false };
        const rest = Array.from({ length: 30 }, (_, id) => ({ ...old, id: String(id) }));
        const logs = keepDream(old, [...rest, page]);
        expect(logs).toHaveLength(31);
        expect(logs.at(-1)).toBe(page);
        expect(logs.some(log => log.id === '29')).toBe(false);
        expect(findDreams(logs, '', true)).toEqual([page]);
        expect(findDreams(logs, '潮汐', true)).toEqual([page]);
        expect(findDreams(logs, '旧梦', false)).toHaveLength(30);
        expect(findDreams([{ ...page, script: { ...script, keywords: undefined } }], '窗台', false)).toHaveLength(1);
    });

    it('缺配置时可直接进入小小窝设置，不阻塞查看旧存档、不会转用聊天 API', async () => {
        const el = document.createElement('div');
        const root = createRoot(el);
        const char: CharacterProfile = {
            id: 'char1', name: '小川', description: '', avatar: '', systemPrompt: '', memories: [], dreamLogs: [page],
        };
        const onSettings = vi.fn();
        try {
            await act(async () => root.render(React.createElement(DreamTheater, { char, onExit: vi.fn(), onSettings })));
            expect(el.textContent).toContain('梦的残页');
            const choose = [...el.querySelectorAll('button')].find(node => node.textContent?.includes('选择梦境 API'));
            await act(async () => choose!.click());
            expect(onSettings).toHaveBeenCalledOnce();
            expect(fetch).not.toHaveBeenCalled();
        } finally { await act(async () => root.unmount()); }
    });

    it.each([true, false])('演出、收藏、回放只存一次，不重复抽猫或叠情绪，日程开启 %s', async enabled => {
        const el = document.createElement('div');
        const root = createRoot(el);
        const initial: CharacterProfile = {
            id: 'char1', name: '小川', description: '', avatar: '', systemPrompt: '', memories: [], scheduleFeatureEnabled: enabled,
        };
        let latest = initial;
        function TestRoom() {
            const [char, setChar] = React.useState(initial);
            latest = char;
            os.updateCharacter.mockImplementation((id, update) => {
                expect(id).toEqual(initial.id);
                setChar(prev => ({ ...prev, ...update(prev) }));
            });
            return React.createElement(DreamTheater, { char, onExit: vi.fn() });
        }
        const click = async (name: string) => {
            const button = [...el.querySelectorAll('button')].find(node => node.textContent?.includes(name));
            expect(button).toBeDefined();
            await act(async () => button!.click());
        };
        try {
            dreamSimStore.set({ status: 'ready', charId: initial.id, charName: initial.name, script });
            await act(async () => root.render(React.createElement(TestRoom)));
            expect(el.textContent).toContain('别惊动潮汐');
            await click('醒来');
            expect(el.textContent).not.toContain('别惊动潮汐');
            expect(latest.dreamLogs?.length).toBe(1);
            expect(latest.activeBuffs?.length ?? 0).toBe(enabled ? 1 : 0);
            expect(latest.buffInjection || '').not.toContain('别惊动潮汐');
            await click('收藏这场梦');
            expect(latest.dreamLogs?.[0].favorite).toBe(true);
            await click('梦的残页');
            await click('只看收藏');
            await click('海底来信');
            expect(el.textContent).toContain('别惊动潮汐');
            await click('醒来');
            await click('再看一遍');
            await click('醒来');
            expect(os.updateCharacter).toHaveBeenCalledTimes(2);
            expect(latest.dreamLogs?.length).toBe(1);
            expect(JSON.parse(localStorage.getItem('os_dream_collection')!).ocean.count).toBe(1);
            expect(fetch).not.toHaveBeenCalled();
        } finally { await act(async () => root.unmount()); }
    });
});
