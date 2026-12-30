// @vitest-environment jsdom
import React, { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, Message } from '../types';
import PresetApp from '../apps/PresetApp';
import * as range from './chatContextRange';
import { DB } from './db';
import { MemoryNodeDB } from './memoryPalace/db';
import type { MemoryNode } from './memoryPalace/types';
import {
    consumeStellarPresetTarget, deletePromptPreset, exportPromptPresets, importPromptPresets,
    listPromptPresets, savePromptPreset,
} from './presetStore';
import { openStellarPresets, stellarApiIssue, readStellar, type StellarInput } from './stellarAi';

const char: CharacterProfile = {
    id: 'dawn', name: '晨星', avatar: '', description: '', systemPrompt: '不喜欢绕弯子', worldview: '北桥镇',
    dialogueApi: { baseUrl: 'https://other.invalid', model: 'other-model', apiKey: 'forbidden' },
    memories: [], roomPlatesInjection: '旧门牌', memoryPalaceInjection: '旧召回', memoryPalaceEnabled: true,
    refinedMemories: { '2026-09': '第一次一起坐火车' },
    mountedWorldbooks: [
        { id: 'train', title: '线索', key: ['火车'], content: '{{char}}收藏了车票', constant: false },
        { id: 'skip', title: '其他', key: ['跳过'], content: '过期剧透', constant: false },
    ],
};
const input: StellarInput = {
    kind: 'synastry', date: '2026-12-30', user: { name: '小梅', avatar: '', bio: '热爱摄影' },
    question: '我们两个谁容易吃醋？', sky: '太阳金牛座', member: char, apiPresetId: 'stars',
    apiPresets: [
        { id: 'other', name: '其它', config: { baseUrl: 'https://chat.invalid', apiKey: 'chat-key', model: 'unused' } },
        { id: 'stars', name: '星测', config: {
            baseUrl: ' https://sky.invalid/v1/chat/completions/ ', model: ' sky-model ', apiKey: ' Bearer sky-key ', temperature: 0,
        } },
    ],
};
const os = { characters: [char], activeCharacterId: char.id, closeApp: vi.fn(), addToast: vi.fn() };
vi.mock('../context/OSContext', () => ({ useOS: () => os }));
const body = () => JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
const result = { choices: [{ message: { content: '<think>内心</think>云散了' } }] };

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(result));
    vi.spyOn(DB, 'getAgreementsByCharId').mockResolvedValue([]);
    vi.spyOn(range, 'loadCharacterContextMessages').mockResolvedValue([]);
    vi.spyOn(MemoryNodeDB, 'getByCharId').mockResolvedValue([]);
});
afterEach(async () => {
    for (const p of await listPromptPresets()) await deletePromptPreset(p.id);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
});

describe('星测 · 按需读取，单次请求', () => {
    it('方案删除、地址或凭据不全时不拼接角色和聊天配置', async () => {
        const preset = input.apiPresets[1];
        for (const options of [
            { ...input, apiPresetId: '' }, { ...input, apiPresetId: 'gone' },
            ...[{ baseUrl: 'foo' }, { baseUrl: 'ftp://host' }, { apiKey: 'Bearer ' }, { model: '' }].map(change =>
                ({ ...input, apiPresets: [{ ...preset, config: { ...preset.config, ...change } }] })),
        ]) {
            const issue = stellarApiIssue(options.apiPresetId, options.apiPresets);
            expect(issue).toContain('API');
            await expect(readStellar(options)).rejects.toThrow(issue);
        }
        await expect(readStellar({ ...input, member: undefined })).rejects.toThrow('角色');
        expect(range.loadCharacterContextMessages).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it('独立方案合盘只读当前人的档案、世界书、有效私聊和相关记忆；不读计划或其他空间', async () => {
        const base = { charId: char.id, role: 'user', type: 'text', timestamp: 1, id: 1, content: '下次还想跟你坐火车' };
        vi.mocked(range.loadCharacterContextMessages).mockResolvedValue([
            base, { ...base, role: 'assistant', content: '靠窗的留给你' },
            { ...base, charId: 'other', content: '别人的话' },
            { ...base, groupId: 'group', content: '群里的话' },
            { ...base, metadata: { hidden: true }, content: '跳过隐藏' },
            { ...base, metadata: { source: 'date' }, content: '见面记录' },
            { ...base, role: 'system', content: '系统日志' },
            { ...base, content: 'blobref:private' },
            { ...base, timestamp: Date.now() + 3600000, content: '未来消息' },
        ] as Message[]);
        vi.mocked(MemoryNodeDB.getByCharId).mockResolvedValue([
            { charId: char.id, content: '为吃醋道过歉', embedded: true },
            { charId: char.id, content: '群里吃醋', embedded: true, groupId: 'x' },
            { charId: char.id, content: '存档吃醋', embedded: true, archived: true },
            { charId: 'other', content: '别人吃醋', embedded: true },
        ] as MemoryNode[]);
        for (const rule of [
            { text: '全局给{{user}}写信' }, { text: '全局给{{user}}写信' },
            { text: '用{{char}}的语气', scope: 'character' as const, characterId: char.id },
            { text: '别人文风', scope: 'character' as const, characterId: 'other' },
            { text: '跳过停用', enabled: false },
        ]) await savePromptPreset({ enabled: true, modules: ['stellar'], ...rule });
        await savePromptPreset({ text: '聊天文风', enabled: true, modules: ['chat'] });
        const exported = await exportPromptPresets();
        for (const rule of exported.presets) await deletePromptPreset(rule.id);
        await importPromptPresets(exported);
        await expect(readStellar(input)).resolves.toEqual('云散了');
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith('https://sky.invalid/v1/chat/completions', expect.objectContaining({
            headers: expect.objectContaining({ Authorization: 'Bearer sky-key' }),
        }));
        expect(DB.getAgreementsByCharId).not.toHaveBeenCalled();
        expect(MemoryNodeDB.getByCharId).toHaveBeenCalledWith(char.id);
        expect(range.loadCharacterContextMessages).toHaveBeenCalledWith(char);
        expect(body()).toMatchObject({ temperature: 0, stream: false, model: 'sky-model' });
        const messages = body().messages;
        expect(messages[1]).toEqual({ role: 'user', content: base.content });
        expect(messages[2].role).toEqual('assistant');
        const text = JSON.stringify(messages);
        for (const part of ['不喜欢绕弯子', '北桥镇', '热爱摄影', '晨星收藏了车票', '第一次一起坐火车', '为吃醋道过歉',
            '靠窗的留给你', '全局给小梅写信', '用晨星的语气', '太阳金牛座']) expect(text.split(part)).toHaveLength(2);
        expect(text).not.toMatch(/别人|群里|旧门牌|旧召回|存档吃醋|聊天文风|过期剧透|跳过|见面记录|系统日志|blobref:private|未来消息|forbidden/);
    });

    it('今日星笺只带全局文风和当日资料，阻止双击并发', async () => {
        await savePromptPreset({ enabled: true, modules: ['stellar'], text: '直白一点' });
        await savePromptPreset({ scope: 'character', characterId: char.id, enabled: true, modules: ['stellar'], text: '个人风格' });
        const daily = { ...input, kind: 'daily' as const, question: '' };
        const first = readStellar(daily);
        await expect(readStellar(daily)).rejects.toThrow('还在解读');
        await expect(first).resolves.toEqual('云散了');
        const text = JSON.stringify(body().messages);
        expect(text).toMatch(/直白一点.*幸运色.*幸运物.*2026-12-30.*金牛座/);
        expect(text).not.toMatch(/北桥镇|个人风格|晨星|热爱摄影/);
        expect(MemoryNodeDB.getByCharId).not.toHaveBeenCalled();
        expect(range.loadCharacterContextMessages).not.toHaveBeenCalled();
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('原生 Gemini 方案只请求一次，趣测不显示思考，不复用已关闭宫殿缓存', async () => {
        const preset = input.apiPresets[1];
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({ candidates: [{ content: { parts: [
            { thought: true, text: '推理' }, { text: '先猜一猜' }, { text: '再揭晓' },
        ] } }] }));
        const read = readStellar({
            ...input, kind: 'quiz', member: { ...char, memoryPalaceEnabled: false },
            apiPresets: [{ ...preset, config: {
                ...preset.config, baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'models/gemini-test',
            } }],
        });
        await expect(read).resolves.toEqual('先猜一猜再揭晓');
        expect(MemoryNodeDB.getByCharId).not.toHaveBeenCalled();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent',
            expect.objectContaining({ headers: expect.objectContaining({ 'x-goog-api-key': 'sky-key' }) }));
        expect(body().contents[0].parts[0].text).toContain('星座小测试');
        expect(JSON.stringify(body())).not.toMatch(/旧召回|旧门牌/);
    });

    it('失败和纯思考均不追加请求', async () => {
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: '繁忙' }, { status: 503 }))
            .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '', reasoning_content: '私密' } }] }));
        await expect(readStellar(input)).rejects.toThrow('503');
        await expect(readStellar(input)).rejects.toThrow('正文');
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it.each(['', char.id])('从星测打开预设时定位全局或该角色 %s', async target => {
        const rootEl = document.createElement('div');
        const root = createRoot(rootEl);
        openStellarPresets(target);
        try {
            await act(async () => root.render(React.createElement(StrictMode, null, React.createElement(PresetApp))));
            await act(async () => { await listPromptPresets(); });
            expect(consumeStellarPresetTarget()).toBeUndefined();
            expect(rootEl.querySelector('select')?.value ?? '').toBe(target);
            expect([...rootEl.querySelectorAll('input:checked')].map(el => el.parentElement?.textContent)).toEqual(['🔭 星测']);
        } finally { await act(async () => root.unmount()); }
    });
});
