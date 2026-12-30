// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ApiPreset } from '../types';
import PresetApp from '../apps/PresetApp';
import { askKin, kinApiIssue, openKinPresets } from './kinAi';
import { readKinCircle, type KinCircle, type KinContact } from './kinCircle';
import {
    consumeKinPresetTarget, deletePromptPreset, exportPromptPresets,
    importPromptPresets, listPromptPresets, savePromptPreset,
} from './presetStore';
import { getEnabledPresetTexts } from './promptPresetBridge';

const ownerId = 'owner-secret';
const userName = '小夏';
const apiPresets: ApiPreset[] = [
    { id: 'other', name: '聊天', config: { apiKey: 'other-token', baseUrl: 'https://chat.invalid', model: 'other-model' } },
    { id: 'private', name: '亲友', config: {
        apiKey: ' Bearer chosen ', baseUrl: ' https://kin.invalid/v1/chat/completions/ ', model: ' kin-model ', temperature: 0,
    } },
];
const contact: KinContact = {
    id: 'contact-secret', source: 'phone', sourceId: 'source-secret', avatar: '/secret.png',
    name: '阿木', relation: '朋友的管家', bio: '温和，喜欢园艺', knowledge: 'trusted', known: '只知道我在学日语',
    messages: [
        { id: 'q', role: 'user', text: '我喝了花茶', at: 1 },
        { id: 'a', role: 'assistant', text: '喜欢那款茉莉吗？', at: 2 },
    ],
    memories: [{ id: 'p', kind: 'plan', at: 1, text: '约好下周去看花', relay: '只给主角色的摘要' }],
};
const circle: KinCircle = {
    ownerId, apiId: 'private', revision: 2,
    contacts: [contact, { ...contact, id: 'another', bio: '另一位亲友', known: '隔壁街的秘密' }],
};
const request = { ownerId, userName, apiPresets, contactId: contact.id, revision: 2, text: '你能跟他提下早点睡吗？' };
const answer = { reply: '我会转告他，今晚早点休息。', memory: '小夏担心他睡太晚。', relay: '今晚早点休息。' };
const completion = (result: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] });
const os = {
    characters: [{ id: 'other', name: '隔壁世界' }, {
        id: ownerId, name: '主角色真名', systemPrompt: '保密身份', mountedWorldbooks: [{ content: '世界书原文' }],
    }],
    activeCharacterId: 'other', closeApp: vi.fn(), addToast: vi.fn(),
};

vi.mock('../context/OSContext', () => ({ useOS: () => os }));
vi.mock('./kinCircle', async importOriginal => ({
    ...await importOriginal<typeof import('./kinCircle')>(), readKinCircle: vi.fn(),
}));

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.mocked(readKinCircle).mockResolvedValue(circle);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => completion(answer));
});

afterEach(async () => {
    for (const preset of await listPromptPresets()) await deletePromptPreset(preset.id);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it('仅提交选中亲友的简档、已知信息、私信和记忆，按圈套用文风，三项结果共用一次调用', async () => {
    await savePromptPreset({ enabled: true, scope: 'character', characterId: ownerId, modules: ['kin'], text: '{{ CHAR }}向{{user}}问好' });
    await savePromptPreset({ enabled: true, scope: 'global', modules: ['kin'], text: '全局文风' });
    await savePromptPreset({ enabled: true, scope: 'character', characterId: 'other', modules: ['kin'], text: '其他圈风格' });
    await savePromptPreset({ enabled: true, scope: 'character', characterId: ownerId, modules: ['chat'], text: '主角私聊文风' });
    await savePromptPreset({ enabled: false, scope: 'global', modules: ['kin'], text: '停用规则' });
    await expect(askKin(request)).resolves.toEqual(answer);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [endpoint, init] = vi.mocked(fetch).mock.calls[0];
    expect(endpoint).toBe('https://kin.invalid/v1/chat/completions');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer chosen' });
    const raw = String(init?.body);
    const body = JSON.parse(raw);
    expect(body).toMatchObject({ model: 'kin-model', temperature: 0, stream: false });
    expect(body.messages.slice(1)).toEqual([
        { role: 'user', content: '我喝了花茶' }, { role: 'assistant', content: '喜欢那款茉莉吗？' },
        { role: 'user', content: request.text },
    ]);
    for (const allowed of [contact.bio, contact.relation, contact.known, '彼此信任', '计划，未确认发生', '约好下周去看花', '全局文风', '阿木向小夏问好']) {
        expect(raw).toContain(allowed);
    }
    for (const excluded of ['secret', '主角色真名', '世界书原文', '保密身份', '其他圈风格', '主角私聊文风', '停用规则', '另一位亲友', '隔壁街的秘密', '只给主角色的摘要']) {
        expect(raw).not.toContain(excluded);
    }
});

it('只在本联系人记忆里回看至多两条旧事，保留四条近期记录并控制篇幅', async () => {
    const memories = ['樱花', '海边樱花', '京都樱花', '普通', '前日', '昨日', '今晨', '中午', '傍晚', '睡前'].map((title, at) =>
        ({ id: String(at), kind: 'witness' as const, text: title + '的回忆' + '啊'.repeat(400), at }));
    const someoneElse = { ...contact, id: 'different', memories: [{ ...memories[0], text: '京都海边樱花，别人的私事' }] };
    vi.mocked(readKinCircle).mockResolvedValue({ ...circle, contacts: [{ ...contact, memories }, someoneElse] });
    await askKin({ ...request, text: '京都和海边的樱花' });
    const raw = String(vi.mocked(fetch).mock.calls[0][1]?.body);
    expect(raw.match(/【亲历】/g)).toHaveLength(6);
    for (const title of ['京都樱花', '海边樱花', '今晨', '中午', '傍晚', '睡前']) expect(raw).toContain(title + '的回忆');
    expect(raw).not.toMatch(/【亲历】樱花|别人的私事|啊{241}/);
});

it('同名亲友按圈隔离，切换后不借用另一圈的 API 或历史记录', async () => {
    const other = { ...contact, bio: '警校同学', messages: [], memories: [], known: '' };
    vi.mocked(readKinCircle).mockImplementation(async id => id === ownerId ? circle
        : { ownerId: id, revision: 2, apiId: 'other', contacts: [other] });
    await Promise.all([askKin(request), askKin({ ...request, ownerId: 'other' })]);
    expect(fetch).toHaveBeenCalledTimes(2);
    const second = vi.mocked(fetch).mock.calls.find(([url]) => String(url).startsWith('https://chat.invalid/'));
    expect(second?.[1]?.body).toContain('警校同学');
    expect(second?.[1]?.body).not.toMatch(/花茶|看花|园艺|日语/);
});

it('未选方案、方案不全、版本不符、升级或取消都不会发出请求', async () => {
    expect(kinApiIssue('private', apiPresets)).toBe('');
    for (const apiId of ['', 'missing']) {
        vi.mocked(readKinCircle).mockResolvedValueOnce({ ...circle, apiId });
        await expect(askKin(request)).rejects.toThrow('独立 API');
    }
    for (const v of [{ model: ' ' }, { apiKey: 'Bearer ' }, { baseUrl: 'https://u:p@kin.invalid' }, { baseUrl: 'file:///bad' }]) {
        const preset = { ...apiPresets[1], config: { ...apiPresets[1].config, ...v } };
        expect(kinApiIssue('private', [apiPresets[0], preset])).toMatch(/亲友圈/);
        await expect(askKin({ ...request, apiPresets: [apiPresets[0], preset] })).rejects.toThrow();
    }
    await expect(askKin({ ...request, revision: 1 })).rejects.toThrow('变更');
    await expect(askKin({ ...request, ownerId: 'other' })).rejects.toThrow('变更');
    await expect(askKin({ ...request, contactId: 'stale' })).rejects.toThrow('变更');
    vi.mocked(readKinCircle).mockResolvedValueOnce({ ...circle, contacts: [{ ...contact, promotedId: 'formal' }] });
    await expect(askKin(request)).rejects.toThrow('正式角色');
    const controller = new AbortController();
    controller.abort();
    await expect(askKin({ ...request, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).not.toHaveBeenCalled();
});

it('不重试，不接受迟到响应、推理文本、未完整输出或并发连点', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'no' }, { status: 503 }));
    const sending = askKin(request);
    await expect(askKin(request)).rejects.toThrow('正在回复');
    await expect(sending).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.mocked(readKinCircle).mockResolvedValueOnce(circle).mockResolvedValueOnce({ ...circle, revision: 3 });
    await expect(askKin(request)).rejects.toThrow('变更');
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ choices: [{ message: { reasoning_content: JSON.stringify(answer) } }] }));
    await expect(askKin(request)).rejects.toThrow('完整');
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '{"reply":"a' } }] }));
    await expect(askKin(request)).rejects.toThrow('完整');
    expect(fetch).toHaveBeenCalledTimes(4);
});

it('保密、拒绝和未在回复中出现的转告不生成建议，记忆可省略', async () => {
    for (const text of ['请替我保密', '别告诉他', '不要转达', 'Keep it between us']) {
        const result = await askKin({ ...request, text });
        expect(result.relay).toBeUndefined();
    }
    vi.mocked(fetch).mockResolvedValueOnce(completion({ reply: '我不会转告他今晚早点休息。', relay: answer.relay }));
    expect((await askKin(request)).relay).toBeUndefined();
    vi.mocked(fetch).mockResolvedValueOnce(completion({ reply: '晚安', memory: ['误传'], relay: '这句没有说过' }));
    expect(await askKin(request)).toEqual({ reply: '晚安' });
});

it.each(['', ownerId])('预设跳转独立于当前聊天，导出导入后依然只属于亲友圈 %s', async target => {
    const host = document.createElement('div');
    const root = createRoot(host);
    openKinPresets(target);
    try {
        await act(async () => root.render(React.createElement(PresetApp)));
        await act(async () => { await listPromptPresets(); });
        expect(consumeKinPresetTarget()).toBeUndefined();
        expect(host.querySelector('select')?.value ?? '').toBe(target);
        expect([...host.querySelectorAll('input:checked')].map(el => el.parentElement?.textContent)).toEqual(['💌 亲友圈']);
    } finally { await act(async () => root.unmount()); }
    const saved = await savePromptPreset({ modules: ['kin'], scope: 'global', text: '只给亲友', enabled: true });
    const file = await exportPromptPresets();
    await deletePromptPreset(saved.id);
    await importPromptPresets(file);
    expect(await getEnabledPresetTexts('kin', ownerId)).toEqual(['只给亲友']);
    expect(await getEnabledPresetTexts('chat', ownerId)).toEqual([]);
});
