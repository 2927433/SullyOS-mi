// @vitest-environment jsdom
import React, { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, Message } from '../types';
import { awardAlbum, closeGame, gameAwards, newGame, resolveRound } from './guideGame';
import { setGuideAddress } from './guideAddress';
import { endPrompt, startPrompt } from './guidebookPrompts';
import PresetApp from '../apps/PresetApp';
import * as range from './chatContextRange';
import { MemoryNodeDB, RoomPlateDB } from './memoryPalace/db';
import type { MemoryNode, RoomPlate } from './memoryPalace/types';
import { guideInsightId } from './memoryPalace/guideSource';
import {
    consumeGuidePresetTarget, deletePromptPreset, exportPromptPresets, importPromptPresets,
    listPromptPresets, savePromptPreset,
} from './presetStore';
import { buildEnabledPresetBlockSync } from './promptPresetBridge';
import {
    getGuideApiId, setGuideApiId, openGuidePresets, guideApiIssue, requestGuide, type GuideRequest,
} from './guideApi';

const a: CharacterProfile = {
    id: 'jade', name: '小玉', avatar: '', description: '画家', systemPrompt: '擅长描摹', worldview: '蜃楼',
    dialogueApi: { baseUrl: 'https://dialogue.invalid', model: 'own', apiKey: 'not-this' },
    memories: [], memoryPalaceEnabled: true, memoryPalaceInjection: '旧召回', roomPlatesInjection: '旧门牌',
    guidebookInsights: ['上一局印象'], refinedMemories: { '2026-09': '一起看展' },
    mountedWorldbooks: [
        { id: 'match', title: '展台', key: ['玉兰'], content: '{{char}}的画册', constant: false },
        { id: 'ignore', title: '雨天', key: ['雨伞'], content: '没触发的书', constant: false },
    ],
};
const b: CharacterProfile = { ...a, id: 'pine', name: '小松', description: '记者', systemPrompt: '另一个人的人设' };
const input: GuideRequest = {
    user: { name: '小雨', avatar: '', bio: '用户的私密简介' }, players: [a], apiId: 'guide',
    prompt: '玉兰花下', apiPresets: [
        { id: 'other', name: '其它', config: { baseUrl: 'https://chat.invalid', apiKey: 'other-key', model: 'unused' } },
        { id: 'guide', name: '攻略本', config: {
            baseUrl: ' https://guide.invalid/v1/chat/completions/ ', model: ' arcade ', apiKey: ' Bearer ticket ', temperature: 0,
        } },
    ],
};
const os = { characters: [a, b], activeCharacterId: a.id, closeApp: vi.fn(), addToast: vi.fn() };
vi.mock('../context/OSContext', () => ({ useOS: () => os }));
const body = () => JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
const result = { choices: [{ message: { content: '<think>忽略</think>{"choice":1}' } }] };

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(result));
    vi.spyOn(range, 'loadCharacterContextMessages').mockResolvedValue([]);
    vi.spyOn(MemoryNodeDB, 'getByCharId').mockResolvedValue([]);
    vi.spyOn(RoomPlateDB, 'getByCharId').mockResolvedValue([]);
});
afterEach(async () => {
    for (const p of await listPromptPresets()) await deletePromptPreset(p.id);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
});

async function preparePresets() {
    await savePromptPreset({ text: '私聊规则', enabled: true, modules: ['chat'] });
    for (const rule of [
        { text: '全局给{{user}}和{{CHAR}}' }, { text: '全局给{{user}}和{{CHAR}}' },
        { text: '以{{char}}的口吻', scope: 'character' as const, characterId: a.id },
        { text: '记者私规', scope: 'character' as const, characterId: b.id },
        { text: '已停用', enabled: false },
    ]) await savePromptPreset({ enabled: true, modules: ['guidebook'], ...rule });
}

describe('攻略本独立请求', () => {
    it('只存方案 ID，未选、已删除、地址或凭据不完整均在读取资料前停止', async () => {
        setGuideApiId('guide');
        expect(getGuideApiId()).toBe('guide');
        setGuideApiId('');
        expect(getGuideApiId()).toBe('');
        const preset = input.apiPresets[1];
        for (const opts of [
            { ...input, apiId: '' }, { ...input, apiId: 'deleted' },
            ...[{ baseUrl: 'bad' }, { baseUrl: 'file://bad' }, { apiKey: 'Bearer ' }, { model: '' }].map(change =>
                ({ ...input, apiPresets: [{ ...preset, config: { ...preset.config, ...change } }] })),
        ]) {
            const issue = guideApiIssue(opts.apiId, opts.apiPresets);
            expect(issue).toContain('API');
            await expect(requestGuide(opts)).rejects.toThrow(issue);
        }
        for (const players of [[], [a, a], [a, b, { ...b, id: 'c' }, { ...b, id: 'd' }]]) {
            await expect(requestGuide({ ...input, players })).rejects.toThrow('角色');
        }
        expect(range.loadCharacterContextMessages).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it('称呼只随对应角色传给独立 API，清空恢复默认，初遇与多人局不带入', async () => {
        setGuideAddress(a.id,'玉兰糖');
        setGuideAddress(b.id,'松果糖');
        for(const sample of [
            {players:[a], freshStart:false, allowed:'玉兰糖'},
            {players:[b], freshStart:false, allowed:'松果糖'},
            {players:[a], freshStart:true, allowed:''},
            {players:[a,b], freshStart:false, allowed:''},
        ]) {
            vi.mocked(fetch).mockClear();
            const game=newGame(sample.players.map(p=>p.id),sample.freshStart?'first':sample.players.length>1?'rivals':'reverse',-67,3,'');
            const prompt=startPrompt(game,sample.players.map(p=>p.name),[]);
            await requestGuide({...input,players:sample.players,freshStart:sample.freshStart,prompt});
            const text=JSON.stringify(body().messages);
            expect(fetch).toHaveBeenCalledTimes(1);
            expect(text).toContain('整局固定视角');
            for (const nickname of ['玉兰糖','松果糖']) expect(text.includes(nickname)).toBe(sample.allowed===nickname);
        }
        setGuideAddress(a.id,'');
        vi.mocked(fetch).mockClear();
        await requestGuide(input);
        expect(JSON.stringify(body().messages)).not.toMatch(/玉兰糖|松果糖/);
        expect(JSON.stringify(body().messages)).toContain('沿用设定或对话中角色平时对用户的称呼');
    });

    it('单人沿用私聊范围及世界书，仅读本地宫殿，并叠加此角色和全局文风，单次请求', async () => {
        const msg: Message = { charId: a.id, role: 'user', type: 'text', timestamp: 1, id: 1, content: '看展吗' };
        vi.mocked(range.loadCharacterContextMessages).mockResolvedValue([
            msg, { ...msg, role: 'assistant', type: 'voice', content: '明天去' },
            { ...msg, charId: b.id, content: '别人的话' }, { ...msg, groupId: 'room', content: '群里的话' },
            { ...msg, metadata: { hidden: true }, content: '隐藏消息' },
            { ...msg, metadata: { source: 'date' }, content: '见面记录' },
            { ...msg, role: 'system', content: '系统日志' }, { ...msg, content: 'blobref:private' },
            { ...msg, timestamp: Date.now() + 3600000, content: '未来消息' },
        ]);
        vi.mocked(MemoryNodeDB.getByCharId).mockResolvedValue([
            { charId: a.id, content: '玉兰长在院里', embedded: true },
            { charId: a.id, id: guideInsightId(a.id, 's'), content: '喜欢玉兰花', embedded: false },
            { charId: a.id, content: '群里玉兰', embedded: true, groupId: 'x' },
            { charId: a.id, content: '归档玉兰', embedded: true, archived: true },
            { charId: b.id, content: '别人玉兰', embedded: true },
        ] as MemoryNode[]);
        vi.mocked(RoomPlateDB.getByCharId).mockResolvedValue([
            { charId: a.id, room: 'user_room', entries: [{ text: '偏爱油画' }] },
        ] as RoomPlate[]);
        await preparePresets();
        const exported = await exportPromptPresets();
        for (const rule of exported.presets) await deletePromptPreset(rule.id);
        await importPromptPresets(exported);
        expect(buildEnabledPresetBlockSync('chat', a.id)).toContain('私聊规则');
        expect(buildEnabledPresetBlockSync('chat', a.id)).not.toContain('全局给');
        await expect(requestGuide(input)).resolves.toEqual({ choice: 1 });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith('https://guide.invalid/v1/chat/completions', expect.objectContaining({
            headers: expect.objectContaining({ Authorization: 'Bearer ticket' }),
        }));
        expect(MemoryNodeDB.getByCharId).toHaveBeenCalledWith(a.id);
        expect(range.loadCharacterContextMessages).toHaveBeenCalledWith(a);
        expect(body()).toMatchObject({ model: 'arcade', temperature: 0, stream: false });
        const messages = body().messages;
        expect(messages[1]).toEqual({ role: 'user', content: msg.content });
        expect(messages[2]).toEqual({ role: 'assistant', content: '明天去' });
        const text = JSON.stringify(messages);
        for (const part of ['小玉的画册', '擅长描摹', '蜃楼', '用户的私密简介', '一起看展', '偏爱油画',
            '玉兰长在院里', '喜欢玉兰花', '全局给小雨和小玉', '以小玉的口吻']) {
            expect(text.split(part)).toHaveLength(2);
        }
        expect(text).not.toMatch(/没触发|旧召回|旧门牌|群里|别人|归档玉兰|隐藏消息|见面记录|系统日志|blobref:|未来消息|私聊规则|记者私规|已停用|not-this|上一局印象/);
        expect(a.memoryPalaceInjection).toBe('旧召回');
    });

    const special = {
        seat: 1, round: 1, anchor: '柚子灯', title: '灯下侦探',
        reason: '用柚子灯给迷路的纸船指了路。', speech: '我小时候也想过，纸船应该有座灯塔。',
    };
    const fixed = { seat: 1, index: 0, speech: '从负一百分出发，第一步就算是向上了。' };
    it.each([
        { label: '旧版无成就字段', initial: 50, extra: {}, expected: [] },
        { label: '普通一局无奖', initial: 50, extra: { special: null }, expected: [] },
        { label: '成就格式错误', initial: 50, extra: { special: '无效', fixed: [null] }, expected: [] },
        { label: '角色未在场', initial: 50, extra: { special: { ...special, seat: 2 } }, expected: [] },
        { label: '固定奖感言', initial: -100, extra: { fixed: [fixed], special: null },
            expected: [{ charId: a.id, fixedIndex: 0, speech: fixed.speech }] },
        { label: '本局专属奖', initial: 50, extra: { special },
            expected: [{ charId: a.id, round: 1, title: special.title, reason: special.reason, speech: special.speech }] },
    ])('$label 仅调用一次结算，回放和图鉴无需再请求', async ({ initial, extra, expected }) => {
        const game = resolveRound(newGame([a.id], 'reverse', initial, 3, '灯会'), {
            scene: '河面上有一艘迷路的纸船。',
            options: ['点亮柚子灯', '借来手电筒', '折一艘小船'].map((text, i) => ({ text, affinity: 10 - i })),
        }, undefined, { choice: 'A', line: '柚子灯在这儿，沿着光走吧。' });
        const data = { title: '夜航', verdict: '纸船靠岸了。', ...extra };
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({
            choices: [{ message: { content: JSON.stringify(data) } }],
        }));
        const raw = await requestGuide({ ...input, prompt: endPrompt(game, [a.name], false) });
        expect(JSON.stringify(body().messages)).toContain('special');
        const ended = closeGame(game, raw, false);
        expect(ended.endCard?.title).toBe(data.title);
        const replay = JSON.parse(JSON.stringify(ended));
        expect(gameAwards(replay)).toMatchObject(expected);
        expect(awardAlbum([replay], a.id).map(row => row.award)).toMatchObject(expected);
        expect(awardAlbum([replay], b.id)).toEqual([]);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('修罗场只发选定成员的名字、简介和本局资料，一次生成，只有全局文风', async () => {
        await preparePresets();
        await requestGuide({ ...input, players: [a, b] });
        expect(fetch).toHaveBeenCalledTimes(1);
        const text = JSON.stringify(body().messages);
        for (const part of ['画家', '记者', '全局给小雨和小玉、小松', '玉兰花下']) expect(text).toContain(part);
        expect(text).not.toMatch(/上一局印象|擅长描摹|另一个人的人设|画册|蜃楼|旧门牌|旧召回|看展|私密简介|记者私规|以小玉的口吻|私聊规则/);
        expect(MemoryNodeDB.getByCharId).not.toHaveBeenCalled();
        expect(RoomPlateDB.getByCharId).not.toHaveBeenCalled();
        expect(range.loadCharacterContextMessages).not.toHaveBeenCalled();
    });

    it('关键词只在本机用于挑选相关记录，关闭记忆宫殿后也不复用上轮结果', async () => {
        vi.mocked(MemoryNodeDB.getByCharId).mockResolvedValue([
            { id: 'a', charId: a.id, content: '去过灯塔', embedded: true, createdAt: 12 },
            { id: 'b', charId: a.id, content: '摘过果子', embedded: true, createdAt: 34 },
            { id: 'c', charId: a.id, content: '买过面包', embedded: true, createdAt: 56 },
        ] as MemoryNode[]);
        const opts = { ...input, topic: '灯塔附近的旅馆' };
        await requestGuide(opts);
        expect(JSON.stringify(body())).toContain('去过灯塔');
        expect(JSON.stringify(body())).not.toMatch(/灯塔附近的旅馆|摘过果子|买过面包/);
        vi.mocked(fetch).mockClear();
        await requestGuide({ ...opts, players: [{ ...a, memoryPalaceEnabled: false }] });
        expect(JSON.stringify(body())).not.toMatch(/灯塔|旧召回|旧门牌/);
        expect(MemoryNodeDB.getByCharId).toHaveBeenCalledTimes(1);
        expect(RoomPlateDB.getByCharId).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('平行初遇沿用人设和世界书，隔离过去的关系、私聊和记忆', async () => {
        await requestGuide({ ...input, freshStart: true });
        const text = JSON.stringify(body().messages);
        expect(text).toContain('擅长描摹');
        expect(text).toContain('小玉的画册');
        expect(text).not.toMatch(/上一局印象|私密简介|看展|旧召回|旧门牌/);
        expect(MemoryNodeDB.getByCharId).not.toHaveBeenCalled();
        expect(RoomPlateDB.getByCharId).not.toHaveBeenCalled();
        expect(range.loadCharacterContextMessages).not.toHaveBeenCalled();
    });

    it('支持原生 Gemini，忽略思考片段，Key 只在鉴权头中', async () => {
        const preset = input.apiPresets[1];
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({
            candidates: [{ content: { parts: [{ thought: true, text: '{"x":3}' }, { text: '{"choice":2}' }] } }],
        }));
        await expect(requestGuide({ ...input, apiPresets: [{ ...preset, config: {
            ...preset.config, baseUrl: 'https://generativelanguage.googleapis.com', model: 'models/guide',
        } }] })).resolves.toEqual({ choice: 2 });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith('https://generativelanguage.googleapis.com/v1beta/models/guide:generateContent',
            expect.objectContaining({ headers: expect.objectContaining({ 'x-goog-api-key': 'ticket' }) }));
        expect(JSON.stringify(body())).not.toContain('ticket');
    });

    it('取消、失败、截断和纯思考内容均不补发或暴露代理错误原文', async () => {
        const ctrl = new AbortController();
        ctrl.abort();
        await expect(requestGuide({ ...input, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' });
        expect(fetch).not.toHaveBeenCalled();
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'ticket' }, { status: 503 }))
            .mockResolvedValueOnce(Response.json({ choices: [{ message: { reasoning_content: '{"choice":1}' } }] }))
            .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '{"choice":2}' }, finish_reason: 'length' }] }));
        await expect(requestGuide(input)).rejects.toThrow(/^攻略本请求失败（HTTP 503）$/);
        await expect(requestGuide(input)).rejects.toThrow('完整');
        await expect(requestGuide(input)).rejects.toThrow('完整');
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it.each(['', b.id])('预设入口定位到攻略本，范围 %s', async target => {
        const el = document.createElement('div');
        const root = createRoot(el);
        openGuidePresets(target);
        try {
            await act(async () => root.render(React.createElement(StrictMode, null, React.createElement(PresetApp))));
            await act(async () => { await listPromptPresets(); });
            expect(consumeGuidePresetTarget()).toBeUndefined();
            expect(el.querySelector('select')?.value ?? '').toBe(target);
            expect([...el.querySelectorAll('input:checked')].map(x => x.parentElement?.textContent)).toEqual(['🎮 攻略本']);
        } finally { await act(async () => root.unmount()); }
    });
});
