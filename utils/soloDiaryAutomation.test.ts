// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import SoloDiaryRuntime from '../components/journal/SoloDiaryRuntime';
import { diaryAutomationState, readDiaryRuntimeStatus, SOLO_DIARY_CHECK } from './soloDiaryAutomation';
import { readSoloDiaries, saveSoloDiarySettings, type SoloDiaryRule } from './soloDiary';
import { DB } from './db';
import { safeFetchJson } from './safeApi';
import { collectDiaryMaterial } from './soloDiaryMaterial';

const { os, assets } = vi.hoisted(() => ({
    assets: new Map<string, string>(),
    os: {
        isLocked: false, isDataLoaded: true, userProfile: { name: '小鹿' },
        characters: [
            { id: 'a', name: '青', customTimezoneEnabled: true, customTimezone: 'America/New_York' },
            { id: 'b', name: '白', customTimezoneEnabled: true, customTimezone: 'Asia/Tokyo' },
        ],
        apiConfig: { baseUrl: 'https://chat.invalid', apiKey: 'chat', model: 'chat' },
        apiPresets: [{ id: 'solo', config: { baseUrl: 'https://diary.invalid', apiKey: 'solo', model: 'diary' } }],
    },
}));
vi.mock('../context/OSContext', () => ({ useOS: () => os }));
vi.mock('./safeApi', () => ({ safeFetchJson: vi.fn() }));
vi.mock('./soloDiaryPresets', () => ({ diaryPresetText: async () => '' }));
vi.mock('./soloDiaryMaterial', () => ({
    collectDiaryMaterial: vi.fn(),
    buildDiaryMessages: async (_char: unknown, _user: unknown, date: string, prompt: string) => [{ date, prompt }],
}));
vi.mock('./db', () => ({ DB: {
    getAllCharacters: async () => os.characters,
    getAsset: vi.fn(async (key: string) => assets.get(key)),
    mutateAsset: async (key: string, fn: (prev?: string) => string) => {
        const value = fn(assets.get(key));
        assets.set(key, value);
        return value;
    },
} }));

const daily: SoloDiaryRule = { enabled: true, mode: 'daily', endTime: '23:00', enabledAt: Date.parse('2026-09-02T10:00:00Z') };
const inspired: SoloDiaryRule = { ...daily, mode: 'inspired' };
const quiet = { logs: '', life: '', schedule: '', inspired: false };
const save = (rules: Record<string, SoloDiaryRule>, apiPresetId = 'solo') =>
    saveSoloDiarySettings({ api: null, rules, apiPresetId });
let root: Root;
const mount = async () => act(async () => { root.render(React.createElement(SoloDiaryRuntime)); });
const wake = () => window.dispatchEvent(new Event('focus'));

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-10-17T02:30:00Z'));
    vi.clearAllMocks();
    localStorage.clear();
    assets.clear();
    os.isLocked = false;
    vi.mocked(collectDiaryMaterial).mockResolvedValue(quiet);
    vi.mocked(safeFetchJson).mockResolvedValue({ choices: [{ message: { content: '窗外下雨了。' } }] });
    root = createRoot(document.createElement('div'));
});
afterEach(async () => {
    await act(async () => root.unmount());
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('角色日记自动写作', () => {
    it('挂载在实际使用的手机外壳，离开日记页也能运行', () => {
        expect(readFileSync('App.tsx', 'utf8')).toContain("import PhoneShell from './components/PhoneShell'");
        const shell = readFileSync('components/PhoneShell.tsx', 'utf8');
        expect(shell).toContain('./journal/SoloDiaryRuntime');
        expect(shell).toContain('<SoloDiaryRuntime />');
    });

    it('旧版、关停、手动、收尾时间无效或缺少独立方案时不读取日记，不回退聊天 API', async () => {
        save({ a: { ...daily, mode: undefined }, b: { ...daily, enabled: false } });
        await mount();
        save({ a: { ...daily, mode: 'manual' }, b: { ...daily, endTime: '24:00' } });
        save({ a: daily }, 'removed');
        await vi.advanceTimersByTimeAsync(120_000);
        expect(DB.getAsset).not.toHaveBeenCalled();
        expect(collectDiaryMaterial).not.toHaveBeenCalled();
        expect(safeFetchJson).not.toHaveBeenCalled();
        expect(readDiaryRuntimeStatus('a')?.message).toContain('独立 API');
    });

    it('按角色当地首个收尾时刻开始，离开很久只补最近一天，重复唤醒不重复写', async () => {
        vi.setSystemTime(new Date('2026-10-17T02:59:00Z'));
        save({ a: { ...daily, enabledAt: Date.parse('2026-10-16T14:00:00Z') }, b: daily });
        await mount();
        await vi.waitFor(() => expect(safeFetchJson).toHaveBeenCalledTimes(1));
        expect(readDiaryRuntimeStatus('a')?.message).toContain('首个收尾日');
        expect(Object.keys(await readSoloDiaries('b'))).toEqual(['2026-10-16']);
        await vi.advanceTimersByTimeAsync(60_000);
        await vi.waitFor(() => expect(safeFetchJson).toHaveBeenCalledTimes(2));
        wake();
        await vi.advanceTimersByTimeAsync(15 * 60_000);
        expect(safeFetchJson).toHaveBeenCalledTimes(2);
        expect(Object.keys(await readSoloDiaries('a'))).toEqual(['2026-10-16']);
        expect(safeFetchJson).toHaveBeenLastCalledWith('https://diary.invalid/chat/completions',
            expect.objectContaining({ body: expect.stringContaining('"model":"diary"') }),
            0, expect.any(Number), expect.objectContaining({ charId: 'a' }));
    });

    it('有感而写只看本地素材，空日不反复扫描，有感时复用素材且只发一个请求', async () => {
        save({ a: inspired, b: inspired });
        vi.mocked(collectDiaryMaterial).mockResolvedValueOnce({ ...quiet, inspired: true, logs: '难得的晴天' });
        await mount();
        await vi.waitFor(() => expect(readDiaryRuntimeStatus('b')?.message).toContain('留白'));
        const reads = vi.mocked(DB.getAsset).mock.calls.length;
        wake();
        await vi.advanceTimersByTimeAsync(15 * 60_000);
        expect(DB.getAsset).toHaveBeenCalledTimes(reads);
        expect(collectDiaryMaterial).toHaveBeenCalledTimes(2);
        expect(safeFetchJson).toHaveBeenCalledTimes(1);
        expect(vi.mocked(safeFetchJson).mock.calls[0][1].body).toContain('难得的晴天');
        expect(await readSoloDiaries('b')).toEqual({});
    });

    it('重新检查只刷新指定角色的留白，不触碰另一位角色', async () => {
        save({ a: inspired, b: inspired });
        await mount();
        await vi.waitFor(() => expect(readDiaryRuntimeStatus('b')?.message).toContain('留白'));
        expect(safeFetchJson).not.toHaveBeenCalled();
        vi.mocked(collectDiaryMaterial).mockResolvedValue({ ...quiet, inspired: true, life: '刚完成第一章' });
        window.dispatchEvent(new CustomEvent(SOLO_DIARY_CHECK, { detail: { characterId: 'b' } }));
        await vi.waitFor(() => expect(readDiaryRuntimeStatus('b')?.message).toContain('已写好'));
        expect(collectDiaryMaterial).toHaveBeenCalledTimes(3);
        expect(safeFetchJson).toHaveBeenCalledTimes(1);
        expect(await readSoloDiaries('a')).toEqual({});
    });

    it('锁屏、离线和后台不运行，回到前台才检查，失败和手动检查都不重发', async () => {
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        vi.mocked(safeFetchJson).mockRejectedValueOnce(new Error('HTTP 500'));
        save({ a: daily });
        await mount();
        online.mockReturnValue(true);
        wake();
        hidden.mockReturnValue(false);
        online.mockReturnValue(false);
        wake();
        os.isLocked = true;
        online.mockReturnValue(true);
        wake();
        expect(DB.getAsset).not.toHaveBeenCalled();
        os.isLocked = false;
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.waitFor(async () => expect((await readSoloDiaries('a'))['2026-10-15']?.status).toBe('error'));
        window.dispatchEvent(new Event(SOLO_DIARY_CHECK));
        await vi.advanceTimersByTimeAsync(5 * 60_000);
        expect(safeFetchJson).toHaveBeenCalledTimes(1);
    });

    it('读取素材时关停自动写作就不再发出请求', async () => {
        save({ a: inspired });
        vi.mocked(collectDiaryMaterial).mockImplementationOnce(async () => {
            save({ a: { ...daily, enabled: false } });
            return { ...quiet, inspired: true };
        });
        await mount();
        await vi.waitFor(() => expect(collectDiaryMaterial).toHaveBeenCalledTimes(1));
        await vi.advanceTimersByTimeAsync(60_000);
        expect(safeFetchJson).not.toHaveBeenCalled();
    });

    it.each(['done', 'deleted', 'writing', 'error'] as const)('保留 %s 状态，不重复尝试', status => {
        const date = '2026-10-15';
        const result = diaryAutomationState(os.characters[0] as CharacterProfile, daily, { [date]: { date, status, startedAt: 1 } });
        expect(result).toMatchObject({ due: false, date });
    });
});
