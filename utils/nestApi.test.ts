// @vitest-environment jsdom
import React, { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiPreset, CharacterProfile, Message } from '../types';
import { generateDreamScript } from '../apps/DreamTheater';
import PresetApp from '../apps/PresetApp';
import * as range from './chatContextRange';
import { DB } from './db';
import { MemoryNodeDB } from './memoryPalace/db';
import type { MemoryNode } from './memoryPalace/types';
import {
    consumeNestPresetTarget, deletePromptPreset, exportPromptPresets, importPromptPresets,
    listPromptPresets, savePromptPreset,
} from './presetStore';
import { getNestApiId, setNestApiId, nestApiIssue, openNestPresets, requestNest } from './nestApi';

const char: CharacterProfile = {
    id: 'river', name: '小川', avatar: '', description: '', systemPrompt: '爱听风声', worldview: '北桥镇',
    dialogueApi: { baseUrl: 'https://chat.invalid', apiKey: 'chat-key', model: 'chat-model' },
    memories: [], memoryPalaceEnabled: true, memoryPalaceInjection: '旧召回', roomPlatesInjection: '旧门牌',
    mountedWorldbooks: [{ id: 'train', title: '线索', key: ['火车'], content: '{{char}}的蓝色车票', constant: false }],
};
const userProfile = { name: '夏夏', avatar: '', bio: '热爱摄影' };
const apiPresets: ApiPreset[] = [
    { id: 'A', name: '小屋', config: { baseUrl: ' https://nest.invalid/v1/chat/completions/ ', model: ' nest-model ', apiKey: ' Bearer nest-key ', temperature: 0 } },
    { id: 'B', name: '梦', config: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'models/gemini-test', apiKey: 'dream-key' } },
];
const room = { kind: 'room' as const, apiPresets, char, userName: userProfile.name, messages: [{ role: 'user', content: '房间' }] };
const dream = { char, userProfile, apiPresets, forcedArchetype: 'starry' as const, seed: '风铃' };
const os = { characters: [char], activeCharacterId: char.id, closeApp: vi.fn(), addToast: vi.fn() };
vi.mock('../context/OSContext', () => ({ useOS: () => os }));
const payload = (i: number) => JSON.parse(String(vi.mocked(fetch).mock.calls[i][1]?.body));

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({
        choices: [{ message: { content: '<think>隐藏内容</think>玻璃杯' } }],
    }));
    vi.spyOn(DB, 'getAgreementsByCharId').mockResolvedValue([]);
    vi.spyOn(range, 'loadCharacterContextMessages').mockResolvedValue([]);
    vi.spyOn(MemoryNodeDB, 'getByCharId').mockResolvedValue([]);
    setNestApiId('room', 'A');
    setNestApiId('dream', 'B');
});
afterEach(async () => {
    for (const p of await listPromptPresets()) await deletePromptPreset(p.id);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
});

describe('小小窝和梦境独立方案', () => {
    it('只保存方案引用，删除、未选和不完整都不借用聊天或另一套配置', async () => {
        setNestApiId('room', '');
        expect(getNestApiId('room')).toBe('');
        expect(getNestApiId('dream')).toBe('B');
        await expect(requestNest(room)).rejects.toThrow('小小窝');
        setNestApiId('dream', '已删除');
        await expect(generateDreamScript(dream)).rejects.toThrow('梦境');
        setNestApiId('room', 'A');
        const preset = apiPresets[0];
        for (const change of [{ model: ' ' }, { apiKey: 'Bearer ' }, { baseUrl: 'file:///foo' }, { baseUrl: 'https://x.invalid/?key=abc' }]) {
            const broken = [{ ...preset, config: { ...preset.config, ...change } }];
            const issue = nestApiIssue('room', broken);
            expect(issue).toContain('API');
            await expect(requestNest({ ...room, apiPresets: broken })).rejects.toThrow(issue);
        }
        expect(range.loadCharacterContextMessages).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it('按模块、开关和角色读取预设，房间和梦境各只发一次；宫殿、世界书只读当前角色', async () => {
        const base = { id: 1, role: 'user', charId: char.id, type: 'text', timestamp: 1, content: '我们去坐火车吧' };
        vi.mocked(range.loadCharacterContextMessages).mockResolvedValue([
            base, { ...base, charId: 'other', content: '另一人' },
            { ...base, metadata: { hidden: true }, content: '隐藏消息' },
            { ...base, groupId: 'group', content: '群聊内容' },
        ] as Message[]);
        vi.mocked(MemoryNodeDB.getByCharId).mockResolvedValue([
            { charId: char.id, embedded: true, content: '火车上的风景' },
            { charId: 'other', embedded: true, content: '另一人火车' },
            { charId: char.id, embedded: true, archived: true, content: '火车存档' },
            { charId: char.id, embedded: true, groupId: 'g', content: '火车群聊' },
        ] as MemoryNode[]);
        await savePromptPreset({ text: '全局{{user}}', enabled: true, modules: ['dream', 'room'] });
        for (const rule of [
            { text: '梦里有蓝色' },
            { text: '{{char}}爱蓝', scope: 'character' as const, characterId: char.id },
            { text: '另一人风格', scope: 'character' as const, characterId: 'other' },
            { text: '已停用', enabled: false },
        ]) await savePromptPreset({ enabled: true, modules: ['dream'], ...rule });
        await savePromptPreset({ text: '墙纸粉色', enabled: true, modules: ['room'] });
        await savePromptPreset({ text: '私聊的风格', enabled: true, modules: ['chat'] });
        const exported = await exportPromptPresets();
        for (const p of exported.presets) await deletePromptPreset(p.id);
        await importPromptPresets(exported);

        await expect(requestNest(room)).resolves.toBe('玻璃杯');
        expect(fetch).toHaveBeenCalledWith('https://nest.invalid/v1/chat/completions', expect.objectContaining({
            headers: expect.objectContaining({ Authorization: 'Bearer nest-key' }),
        }));
        expect(payload(0)).toMatchObject({ model: 'nest-model', temperature: 0, stream: false });
        expect(JSON.stringify(payload(0))).toMatch(/全局夏夏.*墙纸粉色/);
        expect(JSON.stringify(payload(0))).not.toMatch(/梦里有蓝色|小川爱蓝|私聊的风格/);

        vi.mocked(fetch).mockResolvedValueOnce(Response.json({ candidates: [{ content: { parts: [
            { thought: true, text: '隐藏' },
            { text: JSON.stringify({ archetype: 'starry', keywords: ['风铃', '火车'], fragments: [{ kind: 'word', text: '蓝' }] }) },
        ] } }] }));
        await expect(generateDreamScript(dream)).resolves.toMatchObject({ keywords: ['风铃', '火车'] });
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(fetch).toHaveBeenCalledWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent',
            expect.objectContaining({ headers: expect.objectContaining({ 'x-goog-api-key': 'dream-key' }) }));
        expect(payload(1).generationConfig).toEqual({ temperature: 1, maxOutputTokens: 8192 });
        const text = payload(1).contents[0].parts[0].text;
        for (const part of ['全局夏夏', '爱听风声', '小川的蓝色车票', '梦里有蓝色', '小川爱蓝', '火车上的风景', '我们去坐火车吧', '风铃']) {
            expect(text).toContain(part);
        }
        expect(text).not.toMatch(/墙纸粉色|私聊的风格|旧门牌|旧召回|已停用|另一人|群聊|存档|隐藏消息|chat-key/);
    });

    it('失败、截断、纯思考都不再发请求', async () => {
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'busy' }, { status: 503 }))
            .mockResolvedValueOnce(Response.json({ choices: [{ finish_reason: 'length', message: { content: '未完' } }] }))
            .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '', reasoning_content: '私密' } }] }));
        await expect(requestNest(room)).rejects.toThrow('503');
        await expect(requestNest(room)).rejects.toThrow('截断');
        await expect(requestNest(room)).rejects.toThrow('没有收到');
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it.each(['room', 'dream'] as const)('从小小窝打开 %s 的全局或角色预设', async kind => {
        for (const target of ['', char.id]) {
            const rootEl = document.createElement('div');
            const root = createRoot(rootEl);
            openNestPresets(kind, target);
            try {
                await act(async () => root.render(React.createElement(StrictMode, null, React.createElement(PresetApp))));
                await act(async () => { await listPromptPresets(); });
                expect(consumeNestPresetTarget()).toBeUndefined();
                expect(rootEl.querySelector('select')?.value ?? '').toBe(target);
                expect([...rootEl.querySelectorAll('input:checked')].map(el => el.parentElement?.textContent))
                    .toEqual([kind === 'room' ? '🏡 小小窝' : '🌌 梦境剧场']);
            } finally { await act(async () => root.unmount()); }
        }
    });
});
