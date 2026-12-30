// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiPreset, CharacterProfile, NovelBook, NovelSegment, UserProfile } from '../types';
import NovelWriter from '../components/novel/NovelWriter';
import PresetApp from '../apps/PresetApp';
import { getPenApiId, openPenPresets, penGenerate, penReview, resolvePenApi, setPenApiId } from './penApi';
import { consumePenPresetTarget, penStyle } from './penPresets';
import { buildEnabledPresetBlockSync } from './promptPresetBridge';
import { deletePromptPreset, exportPromptPresets, importPromptPresets, listPromptPresets, savePromptPreset } from './presetStore';
import { MemoryNodeDB } from './memoryPalace/db';
import type { MemoryNode } from './memoryPalace/types';

const user = { name: '小舟', bio: '人物资料乙' } as UserProfile;
const char: CharacterProfile = {
    id: 'pen-a', name: '小落', avatar: '', description: '', systemPrompt: '人物资料甲', worldview: '雾城',
    memories: [{ id: 'key', date: '2025-01-05', summary: '私下的纪念日', mood: '喜悦' }],
    writerPersona: '作者专有文风', memoryPalaceEnabled: true,
    mountedWorldbooks: [
        { id: 'c', title: '街角', content: '{{char}}的短篇故事', constant: true },
        { id: 'd', title: '灯', content: '灯塔暗号', position: 4, role: 1, depth: 0, constant: false, key: ['旧港'] },
        { id: 'e', title: '失效', content: '停用词条', disable: true, constant: true },
        { id: 'f', title: '不触发', content: '规则误触发', constant: false, key: ['匿名来稿', '独立小说作者', '拒绝套话'] },
    ],
};
const second = { ...char, id: 'pen-b', name: '小天', memoryPalaceEnabled: false };
const presets: ApiPreset[] = [
    { id: 'global', name: '主模型', config: { baseUrl: 'https://global.invalid', apiKey: 'other', model: 'another' } },
    { id: 'pen', name: '小稿纸', config: { baseUrl: 'https://pen.invalid/v1/chat/completions/', apiKey: ' Bearer demo ', model: ' ink ' } },
];
const params = { char, user, presets, instruction: '' };
const toast = vi.fn();
vi.mock('../context/OSContext', () => ({
    useOS: () => ({ characters: [char, second], characterGroups: [], activeCharacterId: char.id, addToast: toast, closeApp: vi.fn() }),
}));
const mockOutput = (content: unknown, finish_reason = 'stop') => Response.json({
    choices: [{ message: { content, reasoning_content: '隐藏内容' }, finish_reason }],
});
const request = (index = 0) => JSON.parse(String(vi.mocked(fetch).mock.calls[index][1]?.body));
const prompts = (index = 0) => request(index).messages.map((m: {content: string}) => m.content).join('\n');

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => mockOutput('《灯》\n街角亮起一盏灯。'));
    localStorage.clear();
    setPenApiId('pen');
    vi.spyOn(MemoryNodeDB, 'getByCharId').mockResolvedValue([
        { charId: char.id, content: '记忆宫殿的纸鹤', embedded: true, createdAt: 1 },
        { charId: char.id, content: '归档回忆', embedded: true, archived: true, createdAt: 2 },
        { charId: second.id, content: '无关回忆', embedded: true, createdAt: 3 },
        { charId: char.id, groupId: 'g', content: '群组回忆', embedded: true, createdAt: 4 },
    ] as MemoryNode[]);
});
afterEach(async () => {
    for (const { id } of await listPromptPresets()) await deletePromptPreset(id);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    localStorage.clear();
});

describe('笔友会独立方案与文风', () => {
    it('只保存所选方案引用，未配置、删除或字段无效不发请求', async () => {
        expect(getPenApiId()).toBe('pen');
        expect(resolvePenApi(presets)).toMatchObject({ baseUrl: 'https://pen.invalid/v1', apiKey: 'demo', model: 'ink' });
        expect(JSON.stringify(localStorage)).not.toContain('demo');
        const changed = vi.fn();
        window.addEventListener('sully:novel:api', changed, { once: true });
        setPenApiId('');
        expect(changed).toHaveBeenCalledTimes(1);
        await expect(penGenerate({ ...params, mode: 'auto' })).rejects.toThrow('独立 API');
        setPenApiId('pen');
        await expect(penGenerate({ ...params, mode: 'auto', presets: presets.slice(0, 1) })).rejects.toThrow('独立 API');
        for (const invalid of [{ apiKey: 'Bearer ' }, { baseUrl: 'ftp://no.invalid' }, { model: ' ' }]) {
            const entry = { ...presets[1], config: { ...presets[1].config, ...invalid } };
            expect(() => resolvePenApi([presets[0], entry])).toThrow();
        }
        expect(fetch).not.toHaveBeenCalled();
    });

    it('全局与指定角色文风按序叠加，导入后仍独立于私聊与其他角色', async () => {
        await savePromptPreset({ modules: ['novel'], scope: 'character', characterId: char.id, text: '{{char}}写给{{ user }}', enabled: true });
        await savePromptPreset({ modules: ['novel'], text: '拒绝套话', enabled: true });
        await savePromptPreset({ modules: ['chat'], text: '私聊预设', enabled: true });
        const data = await exportPromptPresets();
        for (const { id } of await listPromptPresets()) await deletePromptPreset(id);
        await importPromptPresets(data);
        await expect(penStyle(char, user)).resolves.toContain('拒绝套话\n\n小落写给小舟');
        await expect(penStyle(second, user)).resolves.not.toContain('写给');
        await expect(penStyle(undefined, user)).resolves.not.toContain('写给');
        expect(buildEnabledPresetBlockSync('chat', char.id)).toBe('\n\n### 用户预设\n私聊预设');
        await penGenerate({ ...params, mode: 'parallel' });
        expect(prompts()).toContain('小落写给小舟');
        expect(prompts()).not.toMatch(/私聊预设|规则误触发/);
    });

    it('从编辑部打开角色预设时只选中笔友会', async () => {
        const host = document.createElement('div');
        const root = createRoot(host);
        openPenPresets(second.id);
        try {
            await act(async () => root.render(React.createElement(PresetApp)));
            await act(async () => { await listPromptPresets(); });
            expect(consumePenPresetTarget()).toBeUndefined();
            expect(host.querySelector('select')?.value).toBe(second.id);
            expect([...host.querySelectorAll('input:checked')].map(el => el.parentElement?.textContent)).toEqual(['🐒 笔友会']);
        } finally { await act(async () => root.unmount()); }
    });
});

describe('独立小剧场与角色作品', () => {
    it('不指定角色可完全独立创作，不加载角色、记忆或私聊资料，按指令留足长篇预算', async () => {
        const body = '河边小屋。'.repeat(1500);
        vi.mocked(fetch).mockResolvedValueOnce(mockOutput('《河》\n'+body, 'length'));
        const result = await penGenerate({ mode: 'theater', user, presets, words: 7000, instruction: '雨天的偶遇' });
        expect(result).toEqual({ title: '河', body, truncated: true });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith('https://pen.invalid/v1/chat/completions', expect.objectContaining({
            headers: expect.objectContaining({ Authorization: 'Bearer demo' }),
        }));
        expect(request()).toMatchObject({ model: 'ink', max_tokens: 16384 });
        expect(prompts()).toContain('独立小说作者');
        expect(prompts()).toContain('7000');
        expect(prompts()).not.toMatch(/人物资料|你的身份|记忆系统/);
        expect(MemoryNodeDB.getByCharId).not.toHaveBeenCalled();
    });

    it('指定演员时只带人物和激活的世界书，不扮演角色。短标签、宏与主动附加素材均可用', async () => {
        await penGenerate({ ...params, mode: 'theater', instruction: 'user和char、{{User}}与{{ char }}在旧港。character', context: '人工选取的桥段' });
        const prompt = prompts();
        for (const marker of ['小舟和小落、小舟与小落在旧港。character', '人物资料甲', '人物资料乙', '人工选取的桥段', '小落的短篇故事', '你不扮演']) {
            expect(prompt).toContain(marker);
        }
        expect(request().messages.at(-1)).toEqual({ role: 'user', content: '灯塔暗号' });
        expect(prompt).not.toMatch(/停用词条|规则误触发|私下的纪念日|记忆宫殿|作者专有文风/);
        expect(MemoryNodeDB.getByCharId).not.toHaveBeenCalled();
    });

    it('有感而写与本地记忆检索合并一次请求，无灵感只让自主来稿留白', async () => {
        vi.mocked(fetch).mockResolvedValueOnce(mockOutput('[[SKIP]]')).mockResolvedValueOnce(mockOutput('[[SKIP]]'));
        await expect(penGenerate({ ...params, mode: 'auto' })).resolves.toBeNull();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(MemoryNodeDB.getByCharId).toHaveBeenCalledWith(char.id);
        expect(prompts()).toContain('记忆宫殿的纸鹤');
        expect(prompts()).toContain('作者专有文风');
        expect(prompts()).not.toMatch(/归档回忆|群组回忆|无关回忆/);
        await expect(penGenerate({ ...params, mode: 'request' })).rejects.toThrow('没收到稿件');
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it.each(['anonymous', 'auto'] as const)('匿名稿隐藏署名与作者名 · %s', async mode => {
        vi.mocked(fetch).mockResolvedValueOnce(mockOutput('《小落记事》\n作者：小落\n小落的猫回来了。\n——小落'));
        const result = await penGenerate({ ...params, mode, anonymous: mode === 'auto' });
        expect(prompts()).toContain('匿名来稿');
        expect(result?.body).toBe('某人的猫回来了。');
        expect(result?.title).not.toContain(char.name);
    });

    it('续写只保留新下文，不重发，不追加重复文本', async () => {
        const previous = '第一页' + '风'.repeat(48000) + '最后一页';
        const excerpt = previous.slice(-48000);
        const tail = '信写好了。';
        vi.mocked(fetch).mockResolvedValueOnce(mockOutput(excerpt + '\n' + tail)).mockResolvedValueOnce(mockOutput(excerpt));
        await expect(penGenerate({ ...params, mode: 'theater', previous })).resolves.toMatchObject({ body: tail });
        expect(prompts()).toContain('最后一页');
        expect(prompts()).not.toContain('第一页');
        await expect(penGenerate({ ...params, mode: 'theater', previous })).rejects.toThrow('没有新的正文');
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('读者评论不继承作者身份，隐藏思考内容，错误和取消均不补发', async () => {
        const options = { ...params, char: second, title: '屋檐', body: '雨停了。' };
        vi.mocked(fetch).mockResolvedValueOnce(mockOutput([{ type: 'thinking', text: '隐藏内容' }, { type: 'text', text: '喜欢这滴雨。' }]))
            .mockResolvedValueOnce(mockOutput('')).mockResolvedValueOnce(new Response(null, { status: 502 }));
        await expect(penReview(options)).resolves.toBe('喜欢这滴雨。');
        expect(prompts()).toContain('你是读者 小天');
        expect(prompts()).not.toContain('作者专有文风');
        await expect(penReview(options)).rejects.toThrow('没有收到有效正文');
        await expect(penReview(options)).rejects.toThrow('HTTP 502');
        const cancel = new AbortController();
        cancel.abort();
        await expect(penReview({ ...options, signal: cancel.signal })).rejects.toThrow('已取消');
        expect(fetch).toHaveBeenCalledTimes(3);
    });
});

describe('共创手稿', () => {
    let host: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;
    const settings = vi.fn();
    const save = vi.fn(async (_id: string, _change: Partial<NovelBook>) => {});
    const saved = () => save.mock.calls.at(-1)?.[1].segments;
    const writer = async (segments: NovelSegment[] = [], online = true) => {
        const activeBook: NovelBook = {
            id: 'mag', title: '小书房', worldSetting: '', summary: '', coverStyle: 'parchment',
            segments, protagonists: [], collaboratorIds: [char.id], createdAt: 1, lastActiveAt: 1,
        };
        await act(async () => root.render(React.createElement(NovelWriter, {
            activeBook, characters: [char], userProfile: user, collaborators: [char],
            apiConfig: online ? resolvePenApi(presets) : undefined,
            updateCharacter: vi.fn(), setTargetCharId: vi.fn(), targetCharId: char.id,
            onBack: vi.fn(), onOpenSettings: vi.fn(), onPenSettings: settings, updateNovel: save,
        })));
    };
    const click = async (label: string) => {
        const button = [...host.querySelectorAll('button')].find(b =>
            b.textContent?.trim() === label || b.getAttribute('aria-label') === label || b.title === label);
        expect(button, label).toBeDefined();
        await act(async () => { button!.click(); });
    };
    const fill = async (value: string) => {
        const field = host.querySelector('textarea')!;
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value);
            field.dispatchEvent(new Event('input', { bubbles: true }));
        });
    };
    const reply = async (label: string) => {
        await click(label);
        await act(async () => { await vi.waitFor(() => {
            expect(toast.mock.calls.length + save.mock.calls.length).toBeGreaterThan(0);
        }); });
    };
    beforeEach(() => {
        host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
    });
    afterEach(async () => {
        await act(async () => root.unmount());
        host.remove();
    });

    it('指令不进手稿，角色文风进入共创。重写仅替换本轮，失败保留上次稿件', async () => {
        await savePromptPreset({ modules: ['novel'], text: '小说文风标记，拒绝套话', enabled: true });
        const earlier: NovelSegment = { id: 'seg-3-w', type: 'story', authorId: char.id, content: '前一页', timestamp: 3 };
        const instruction = '剧情提示词';
        const submit = '发送给共创者';
        vi.mocked(fetch).mockResolvedValueOnce(mockOutput(JSON.stringify({ writer: { content: '本轮正文' }, comment: { content: '我的感想' } })))
            .mockResolvedValueOnce(new Response(null, { status: 502 }))
            .mockResolvedValueOnce(mockOutput(JSON.stringify({ writer: { content: '重写内容' } })));
        await writer([earlier]);
        await fill(instruction);
        await click('角色吐槽');
        await reply(submit);
        expect(saved()?.map(s => s.content)).toEqual(['前一页', '本轮正文', '我的感想']);
        expect(prompts()).toContain('小说文风标记');
        expect(prompts()).not.toMatch(/规则误触发|通用表达参考/);
        expect(prompts().split(instruction)).toHaveLength(2);
        save.mockClear();
        await reply('重写本轮');
        expect(save).not.toHaveBeenCalled();
        expect(host.textContent).toContain('本轮正文');
        toast.mockClear();
        await reply('重写本轮');
        expect(prompts(2)).toContain(instruction);
        expect(saved()?.map(s => s.content)).toEqual(['前一页', '重写内容']);
    });

    it('缺少方案时引导去设置。我的正文可单独离线保存，不需请求', async () => {
        await writer([], false);
        await fill('旧船靠岸。');
        await click('发送给共创者');
        await click('结束本章');
        await click('深度分析写作风格');
        expect(settings).toHaveBeenCalledTimes(3);
        expect(save).not.toHaveBeenCalled();
        await click('我的正文');
        await click('续写正文');
        await click('保存正文');
        expect(saved()).toMatchObject([{ content: '旧船靠岸。', authorId: 'user' }]);
        expect(fetch).not.toHaveBeenCalled();
    });
});
