// @vitest-environment jsdom
import React, { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import PresetApp from '../apps/PresetApp';
import { MemoryNodeDB, RoomPlateDB } from './memoryPalace/db';
import type { MemoryNode, RoomPlate } from './memoryPalace/types';
import {
    consumeTrpgPresetTarget, deletePromptPreset, exportPromptPresets, importPromptPresets,
    listPromptPresets, savePromptPreset,
} from './presetStore';
import { buildEnabledPresetBlockSync } from './promptPresetBridge';
import { gamePrompt, initialSession } from './trpgSession';
import { fetchTrpgAPI, openTrpgPresets, trpgApiIssue, withTrpgLocalMemory, type TrpgAiOptions } from './trpgAi';

const opts: TrpgAiOptions = {
    user: { name: '夏雨', bio: '', avatar: '' }, apiPresetId: 'show',
    apiPresets: [
        { id: 'chat', name: '私聊', config: { baseUrl: 'https://chat.invalid', model: 'chat', apiKey: 'other' } },
        { id: 'show', name: '跑团', config: {
            baseUrl: ' https://stage.invalid/v1/chat/completions/ ', apiKey: ' Bearer ticket ', model: ' theatre ', temperature: 0, stream: true,
        } },
    ],
};
const a: CharacterProfile = {
    id: 'a', name: '阿青', description: '', avatar: '', systemPrompt: '', memories: [],
    dialogueApi: opts.apiPresets[0].config, memoryPalaceEnabled: true,
    roomPlatesInjection: '门牌残留', memoryPalaceInjection: '上次召回',
    mountedWorldbooks: [
        { id: 'book', title: '码头', content: '{{char}}的船票', constant: false, key: ['码头'] },
        { id: 'date', title: '布景', content: '城堡只在周五开放', constant: false, key: ['城堡'] },
    ],
};
const b: CharacterProfile = { ...a, id: 'b', name: '阿蓝', memoryPalaceEnabled: false };
const os = { characters: [a, b], activeCharacterId: a.id, closeApp: vi.fn(), addToast: vi.fn() };
vi.mock('../context/OSContext', () => ({ useOS: () => os }));
const body = (index = 0) => JSON.parse(String(vi.mocked(fetch).mock.calls[index][1]?.body));
const result = { usage: { total_tokens: 123 }, choices: [{ message: { role: 'assistant', content: '{"gm_narrative":"夜雾弥漫。"}' } }] };

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(result));
});

afterEach(async () => {
    for (const p of await listPromptPresets()) await deletePromptPreset(p.id);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
});

describe('TRPG 独立 API', () => {
    it('新版集成原始 GM 指令、队友文风和线索，达到前情阈值仍然只发一次请求', async () => {
        await savePromptPreset({ enabled: true, scope: 'character', characterId: a.id, modules: ['trpg'], text: '{{char}}不用感叹号' });
        const players = [a, b];
        const game = initialSession('码头', '入夜', 'modern', players, false, 'manual', 'mystery');
        game.logs = Array.from({ length: 17 }, (_, i) => ({ id: String(i), timestamp: i, role: 'gm', content: '场景' + i }));
        const prompt = gamePrompt({
            setup: game, players, name: opts.user.name, context: '两人的档案', disableDice: false,
            turn: { game, logs: game.logs, roll: 20 },
        });
        await fetchTrpgAPI(opts, prompt, 8000, players, '继续剧情');
        expect(fetch).toHaveBeenCalledTimes(1);
        const text = body().messages[0].content;
        for (const part of ['阿青不用感叹号', '阿青、阿蓝的船票', '两人的档案', 'D20 20 · 大成功', '让世界自己转', '"case_truth"', '"recap"']) {
            expect(text.split(part)).toHaveLength(2);
        }
    });

    it('无方案、方案删除或缺失凭据时不可用，不会借用角色或其他 API', async () => {
        const stage = opts.apiPresets[1];
        const variations = [{ apiKey: 'Bearer ' }, { model: '' }, { baseUrl: '' }, { baseUrl: 'ftp://example.invalid' }];
        for (const config of [
            { ...opts, apiPresetId: '' }, { ...opts, apiPresetId: 'deleted' },
            ...variations.map(change => ({ ...opts, apiPresets: [opts.apiPresets[0], {
                ...stage, config: { ...stage.config, ...change },
            }] })),
        ]) {
            const msg = trpgApiIssue(config.apiPresetId, config.apiPresets);
            expect(msg).toContain('API');
            await expect(fetchTrpgAPI(config, '开始', 8000, [a])).rejects.toThrow(msg);
        }
        expect(fetch).not.toHaveBeenCalled();
    });

    it('整队一次请求，保留 JSON 和 token 数，按归属去重世界书、全局文风和队友预设', async () => {
        await savePromptPreset({ modules: ['trpg'], text: '别写城堡，用{{user}}的口吻', enabled: true });
        await savePromptPreset({ modules: ['trpg'], text: '停用规则', enabled: false });
        await savePromptPreset({ modules: ['chat'], text: '聊天规则', enabled: true });
        for (const characterId of ['a', 'b', 'c']) {
            for (const text of ['少用排比', '{{char}}说短句', characterId + '的习惯']) {
                await savePromptPreset({ scope: 'character', characterId, text, enabled: true, modules: ['trpg'] });
            }
        }
        const exported = await exportPromptPresets();
        for (const p of exported.presets) await deletePromptPreset(p.id);
        await importPromptPresets(exported);
        expect(buildEnabledPresetBlockSync('chat', a.id)).toBe('\n\n### 用户预设\n聊天规则');
        expect(trpgApiIssue(opts.apiPresetId, opts.apiPresets)).toBe('');
        await expect(fetchTrpgAPI(opts, '码头。只输出 JSON', 8000, [a, b])).resolves.toEqual(result);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith('https://stage.invalid/v1/chat/completions', expect.objectContaining({
            headers: expect.objectContaining({ Authorization: 'Bearer ticket' }),
        }));
        expect(body()).toMatchObject({ model: 'theatre', temperature: 0, stream: false, max_tokens: 8000 });
        const text = body().messages[0].content;
        for (const s of ['阿青、阿蓝的船票', '用夏雨的口吻', '少用排比', '阿青说短句', '阿蓝说短句', '只输出 JSON']) {
            expect(text.split(s)).toHaveLength(2);
        }
        expect(text).toContain('【仅阿青(a)】a的习惯');
        expect(text).toContain('【仅阿蓝(b)】b的习惯');
        expect(text).not.toMatch(/停用规则|聊天规则|c的习惯|城堡只在周五开放/);
        await fetchTrpgAPI(opts, '世界观', 6000);
        expect(body(1).messages[0].content).toContain('用夏雨的口吻');
        expect(body(1).messages[0].content).not.toMatch(/说短句|少用排比|习惯|船票/);
    });

    it('网络失败和纯推理内容均不重试，也不把凶手身份作为正文返回', async () => {
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: '繁忙' }, { status: 503 }))
            .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '', reasoning_content: '真相' } }] }));
        await expect(fetchTrpgAPI(opts, '行动', 8000, [b])).rejects.toThrow('503');
        await expect(fetchTrpgAPI(opts, '行动', 8000, [b])).rejects.toThrow('正文');
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('仅从本机读当前角色的可用线索和门牌，禁用时不会读取或复用先前内容', async () => {
        const nodes = vi.spyOn(MemoryNodeDB, 'getByCharId').mockResolvedValue([
            { charId: 'a', content: '一起去过码头', embedded: true },
            { charId: 'a', content: '旧码头', archived: true, embedded: true },
            { charId: 'a', content: '群里的码头', groupId: 'group', embedded: true },
            { charId: 'b', content: '另一个码头', embedded: true },
        ] as MemoryNode[]);
        const plates = vi.spyOn(RoomPlateDB, 'getByCharId').mockResolvedValue([
            { charId: a.id, room: 'user_room', entries: [{ text: '喜欢绿茶' }] },
        ] as RoomPlate[]);
        const char = await withTrpgLocalMemory(a, '码头', opts.user.name);
        expect(char.memoryPalaceInjection).toContain('一起去过码头');
        expect(char.memoryPalaceInjection).not.toMatch(/旧码头|群里|另一个|上次召回/);
        expect(char.roomPlatesInjection).toContain('关于夏雨');
        expect(char.roomPlatesInjection).toContain('喜欢绿茶');
        expect(a.memoryPalaceInjection).toBe('上次召回');
        expect(a.roomPlatesInjection).toBe('门牌残留');
        await expect(withTrpgLocalMemory(b)).resolves.toMatchObject({ roomPlatesInjection: '', memoryPalaceInjection: '' });
        expect(nodes).toHaveBeenCalledTimes(1);
        expect(plates).toHaveBeenCalledTimes(1);
        expect(fetch).not.toHaveBeenCalled();
    });

    it.each(['', b.id])('从剧本馆进入预设，仅开启目标模块和范围 %s', async target => {
        const host = document.createElement('div');
        const root = createRoot(host);
        openTrpgPresets(target);
        try {
            await act(async () => root.render(React.createElement(StrictMode, null, React.createElement(PresetApp))));
            await act(async () => { await listPromptPresets(); });
            expect(consumeTrpgPresetTarget()).toBeUndefined();
            expect(host.querySelector('select')?.value ?? '').toBe(target);
            expect([...host.querySelectorAll('input:checked')].map(el => el.parentElement?.textContent)).toEqual(['🎭 TRPG']);
        } finally { await act(async () => root.unmount()); }
    });
});
