// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppID, type CharacterProfile } from '../types';
import { DB } from './db';
import { kinOwnerHint, readKinCircle, saveKinCircle, type KinContact } from './kinCircle';
import { askKin } from './kinAi';
import * as social from './kinSocial';
import type { SocialEvent } from './socialEvent';
import { momentChatHint } from './momentChat';
import { publishMoment } from './moments';
import { KinPanel } from '../components/kin/KinCirclePanel';

vi.mock('../context/OSContext', () => ({ useOS: vi.fn() }));

const owner: CharacterProfile = {
    id: 'owner', name: '小林', avatar: '', description: '', systemPrompt: '主角个人档案', memories: [],
};
const env = {
    characters: [owner],
    userProfile: { name: '小梦', bio: '', avatar: '' },
    apiPresets: [{ id: 'private', name: '独立', config: {
        baseUrl: 'https://kin.invalid/v1', apiKey: 'test', model: 'test', temperature: 0,
    } }],
    addToast: vi.fn(), registerPromotedKin: vi.fn(), setActiveCharacterId: vi.fn(), openApp: vi.fn(),
};
const close = vi.fn();
let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    env.characters = [owner];
    env.registerPromotedKin.mockImplementation((person: CharacterProfile) => env.characters.push(person));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await DB.deleteDB();
    await DB.saveCharacter(owner);
    const contacts: KinContact[] = ['阿福', '阿梅', '阿蓝'].map((name, i) => ({
        id: 'friend-' + i, name, knowledge: 'close', relation: '好友', bio: '喜欢烤蛋糕', known: '',
        messages: [], memories: [],
    }));
    await saveKinCircle({ ownerId: owner.id, apiId: 'private', revision: 0, contacts });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({
        choices: [{ message: { content: JSON.stringify({
            reply: '好，我会帮你提醒他早点睡。', memory: '小梦悄悄说她很担心。', relay: '提醒他早点睡。',
        }) } }],
    }));
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

const circle = () => readKinCircle(owner.id);
function button(label: string) {
    const found = Array.from(host.querySelectorAll('button')).find(b =>
        b.getAttribute('aria-label') === label || b.textContent?.trim() === label);
    if (!found) throw new Error('未找到按钮 ' + label);
    return found;
}
async function waitFor(done: () => boolean) {
    const until = Date.now() + 2000;
    while (!done() && Date.now() < until) {
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
    }
    expect(done()).toBe(true);
}
async function open(excerpt?: string) {
    await act(async () => root.render(React.createElement(KinPanel, { owner, env, onClose: close, excerpt })));
    await waitFor(() => !!host.querySelector('.kin-list'));
}
async function click(target: HTMLElement | string) {
    const el = typeof target === 'string' ? button(target) : target;
    await act(async () => el.click());
}
async function type(value: string) {
    const el = host.querySelector('textarea')!;
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
}
async function privateMessage() {
    await open();
    await click(host.querySelector<HTMLButtonElement>('.kin-person')!);
    await type('小林昨晚又熬夜了，我想请你帮忙。');
    await click('发送私信');
    await waitFor(() => !!host.querySelector('.kin-offer'));
    expect(fetch).toHaveBeenCalledTimes(1);
}

it('长按摘录传入后可改写并多选，确认前不落库，只写给勾选的亲友', async () => {
    await open('这段是私密原文');
    expect(host.querySelector('textarea')?.value).toBe('这段是私密原文');
    expect(button('确认写入').disabled).toBe(true);
    const checks = host.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    await click(checks[0]);
    await click(checks[2]);
    await type('约定周末一起去吃饭');
    expect((await circle()).contacts.every(c => !c.memories.length)).toBe(true);
    await click('确认写入 · 2 人');
    await waitFor(() => close.mock.calls.length === 1);
    const { contacts } = await circle();
    expect(contacts.map(c => c.memories.length)).toEqual([1, 0, 1]);
    for (const i of [0, 2]) expect(contacts[i].memories[0]).toMatchObject({ kind: 'plan', text: '约定周末一起去吃饭' });
    expect(contacts[0].memories[0].id).not.toBe(contacts[2].memories[0].id);
    expect(JSON.stringify(contacts)).not.toContain('私密原文');
    expect(await kinOwnerHint(owner.id, '吃饭')).toBe('');
    expect(fetch).not.toHaveBeenCalled();
});

it('私信附带的捎话要先预览、再确认，仅转告修改后的摘要，可撤回且不再调用模型', async () => {
    await privateMessage();
    await click(host.querySelector<HTMLButtonElement>('.kin-offer')!);
    expect(host.querySelector('textarea')?.value).toBe('提醒他早点睡。');
    await type('早点休息哦！');
    expect(await kinOwnerHint(owner.id, '休息')).toBe('');
    expect((await circle()).contacts[0].memories[0].relay).toBeUndefined();
    await click('确认转告给 小林');
    await waitFor(() => !!host.querySelector('.kin-compose'));
    const hint = await kinOwnerHint(owner.id, '休息');
    expect(hint).toContain('早点休息哦！');
    expect(hint).not.toMatch(/阿福|悄悄|熬夜|提醒他/);
    await click('记忆');
    await click('撤回转告');
    expect(await kinOwnerHint(owner.id, '休息')).toBe(hint);
    await click('确认撤回');
    await waitFor(() => !host.querySelector('[role=alertdialog]'));
    expect(await kinOwnerHint(owner.id, '休息')).toBe('');
    const saved = (await circle()).contacts[0];
    expect(saved.messages).toHaveLength(2);
    expect(saved.memories[0].text).toContain('小梦悄悄说');
    expect(fetch).toHaveBeenCalledTimes(1);
});

it('哥哥和弟弟均有正式档案时，弟弟圈里的同名哥哥不会借用另一条恋爱线或收到它的转告', async () => {
    const younger = { ...owner, id: 'younger', name: '小川' };
    const older = {
        ...owner, id: 'older', name: '小海', systemPrompt: '恋人，专属称呼小海星',
        memories: [{ id: 'date', date: '2026-01-01', summary: '第一次约会去了海洋馆' }],
    };
    await DB.saveCharacter(younger);
    await DB.saveCharacter(older);
    const unrelated = await DB.getCharacter(older.id);
    const npc: KinContact = {
        id: 'in-younger-circle', name: older.name, knowledge: 'close', relation: '小川的哥哥',
        bio: '', known: '知道我和小川在交往', messages: [],
        memories: [{ id: 'dinner', at: Date.now(), kind: 'plan', text: '周末吃火锅', relay: '晚饭见' }],
    };
    const saved = await saveKinCircle({ ownerId: younger.id, apiId: 'private', revision: 0, contacts: [npc] });
    await askKin({ ownerId: younger.id, contactId: npc.id, revision: saved.revision, apiPresets: env.apiPresets,
        userName: env.userProfile.name, text: '上回说好周末吃什么来着？' });
    const raw = String(vi.mocked(fetch).mock.calls[0][1]?.body);
    expect(raw).toContain('小川的哥哥');
    expect(raw).toContain('知道我和小川在交往');
    expect(raw).toContain('周末吃火锅');
    expect(raw).not.toMatch(/恋人|小海星|海洋馆/);
    expect(await kinOwnerHint(younger.id, '晚饭')).toContain('晚饭见');
    expect(await kinOwnerHint(older.id, '晚饭')).toBe('');
    expect((await readKinCircle(older.id)).contacts).toEqual([]);
    await publishMoment(env.userProfile, { text: '小川的生日野餐', audience: [younger.id], images: [] });
    expect(await momentChatHint(younger.id, '我发的朋友圈呢？')).toContain('生日野餐');
    expect(await momentChatHint(older.id, '我发的朋友圈呢？')).toBe('');
    expect(await DB.getCharacter(older.id)).toEqual(unrelated);
    expect(fetch).toHaveBeenCalledTimes(1);
});

it('升级需二次确认，正式角色只带个人档案和本人记忆，原私信只读且可跳转', async () => {
    await privateMessage();
    await click('档案');
    await click('升级为正式角色');
    await click('取消');
    expect(await DB.getAllCharacters()).toHaveLength(1);
    await click('升级为正式角色');
    await click('确认升级');
    await waitFor(() => env.registerPromotedKin.mock.calls.length === 1);
    const person = (await circle()).contacts[0];
    const promoted = await DB.getCharacter(person.promotedId!);
    expect(promoted?.systemPrompt).toContain(person.bio);
    expect(promoted?.memories[0].summary).toContain('小梦悄悄说');
    expect(JSON.stringify(promoted)).not.toMatch(/主角个人档案|昨晚又熬夜|提醒他早点睡/);
    expect(host.textContent).toContain('昨晚又熬夜');
    expect(host.querySelector('.kin-compose')).toBeNull();
    expect(host.querySelector('.kin-offer')).toBeNull();
    await click('记忆');
    expect(host.querySelector('[aria-label=编辑记忆]')).toBeNull();
    await click('私信');
    await click('去正式聊天');
    expect(env.setActiveCharacterId).toHaveBeenCalledWith(person.promotedId);
    expect(env.openApp).toHaveBeenCalledWith(AppID.Chat);
    expect(fetch).toHaveBeenCalledTimes(1);
});

const roster = {
    moments: [{ id: 'moments:friend:["owner","alf"]', name: '阿福' }],
    ins: [{ id: 'friend:alf', name: 'alf' }, { id: 'friend:other', name: 'alf2' }],
};
const posts: SocialEvent[] = [
    { source: 'moments', postId: 'p', participant: '阿福', at: 30, text: '关于小花园', action: 'comment', lines: ['阿福回复了小梦：薄荷长得真好'] },
    { source: 'ins', postId: 'p', participant: 'alf', at: 10, text: '今天的柠檬茶', action: 'like', lines: [] },
];
async function socialPanel() {
    const read = vi.spyOn(social, 'readKinSocial').mockImplementation(async (_, c) => ({
        ...roster, events: posts.filter(p => c.social?.[p.source]),
    }));
    const initial = await circle();
    const contact = initial.contacts[0];
    contact.messages.push({ id: 'user', at: 40, role: 'user', text: '你知道我的小秘密吗' });
    contact.memories.push({ id: 'one', at: 20, text: '准备去种薄荷', kind: 'plan' });
    await saveKinCircle(initial);
    await open();
    await click(host.querySelector<HTMLButtonElement>('.kin-person')!);
    await click('共同回忆');
    await waitFor(() => !!host.querySelector('.kin-choose select:enabled'));
    return read;
}
async function chooseFriend(source: 'moments' | 'ins', index = 0) {
    const label = source === 'moments' ? '朋友圈' : 'ins';
    const selector = '[aria-label="选择' + label + '好友"]';
    await waitFor(() => !!host.querySelector(selector + ':enabled'));
    const select = host.querySelector<HTMLSelectElement>(selector)!;
    await act(async () => {
        select.value = roster[source][index].id;
        select.dispatchEvent(new Event('change', { bubbles: true }));
    });
}
async function confirmChange(label = '确认关联') {
    await click(label);
    await waitFor(() => !host.querySelector('[role=alertdialog]'));
}
const ownSocial = async () => (await circle()).contacts[0].social;
const postButton = (label: string) => Array.from(host.querySelectorAll<HTMLButtonElement>('.kin-social button'))
    .find(b => b.textContent?.trim() === label)!;

it('每个平台单独预览和确认，取消不读取互动，回忆按时间排序，查看来源只显示可见互动', async () => {
    const read = await socialPanel();
    await chooseFriend('moments');
    expect(host.querySelector('[role=alertdialog]')?.textContent).toContain('阿福');
    await click('取消');
    expect(await ownSocial()).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(1);
    expect(host.textContent).not.toContain('关于小花园');
    await chooseFriend('moments');
    await confirmChange();
    await waitFor(() => !!host.querySelector('.kin-social'));
    expect(host.textContent).not.toContain('今天的柠檬茶');
    expect(host.textContent).not.toContain('薄荷长得真好');
    await click('查看来源');
    expect(host.textContent).toContain('阿福回复了小梦：薄荷长得真好');
    await chooseFriend('ins');
    expect((await ownSocial())?.ins).toBeUndefined();
    await confirmChange();
    await waitFor(() => host.querySelectorAll('.kin-social').length === 2);
    expect(Array.from(host.querySelectorAll('.kin-timeline article p'), el => el.textContent)).toEqual([
        '你知道我的小秘密吗', '关于小花园', '准备去种薄荷', '今天的柠檬茶',
    ]);
    expect(JSON.stringify(await circle())).not.toMatch(/小花园|柠檬茶|薄荷长得真好/);
    expect(fetch).not.toHaveBeenCalled();
});

it('不同平台同编号的动态分别收藏、暂停和恢复，撤销其中一边保留另一边', async () => {
    await socialPanel();
    for (const platform of ['moments', 'ins'] as const) {
        await chooseFriend(platform);
        await confirmChange();
    }
    await waitFor(() => host.querySelectorAll('.kin-social').length === 2);
    await click(postButton('收藏'));
    await waitFor(() => !!postButton('取消收藏'));
    expect((await ownSocial())?.stars).toEqual(['moments:p']);
    await click('收藏');
    expect(host.textContent).not.toContain('今天的柠檬茶');
    await click(postButton('不再回想'));
    await waitFor(() => !host.querySelector('.kin-social'));
    expect((await ownSocial())?.muted).toEqual(['moments:p']);
    await click('不再回想');
    await click('恢复回想');
    await waitFor(() => !host.querySelector('.kin-social'));
    expect((await ownSocial())?.muted).toEqual([]);
    await click('互动');
    await click(postButton('收藏'));
    await waitFor(() => !!postButton('取消收藏'));
    await click('解除ins关联');
    await confirmChange('确认解除关联');
    expect(await ownSocial()).toMatchObject({ moments: roster.moments[0].id, stars: ['moments:p'] });
    expect((await ownSocial())?.ins).toBeUndefined();
    await click('解除朋友圈关联');
    await confirmChange('确认解除关联');
    expect((await ownSocial())?.stars).toEqual([]);
    expect(host.textContent).not.toContain('关于小花园');
    expect(fetch).not.toHaveBeenCalled();
});

it('社交提示不自动复制记忆或私信，单独授权、撤回，换绑时清除', async () => {
    await socialPanel();
    await chooseFriend('ins');
    await confirmChange();
    await click('记忆');
    async function allowCue() {
        await click('社交提示');
        const input = host.querySelector('textarea')!;
        expect(input.maxLength).toBe(80);
        expect(input.value).toBe('');
        expect(button('预览社交提示').disabled).toBe(true);
        await type('最近在学种花');
        await click('预览社交提示');
        expect(host.querySelector('[role=alertdialog]')?.textContent).toContain('公开互动');
        expect((await ownSocial())?.cues).toEqual([]);
        await confirmChange('确认允许');
        expect((await ownSocial())?.cues).toEqual([{ memoryId: 'one', text: '最近在学种花' }]);
        expect(await kinOwnerHint(owner.id, '种花')).toBe('');
    }
    await allowCue();
    await click('撤回提示');
    await confirmChange('确认撤回');
    expect((await ownSocial())?.cues).toEqual([]);
    await allowCue();
    await click('共同回忆');
    await chooseFriend('ins', 1);
    expect(host.querySelector('[role=alertdialog]')?.textContent).toContain('社交提示');
    await confirmChange('确认更换关联');
    expect(await ownSocial()).toMatchObject({ ins: 'friend:other', cues: [] });
    expect(fetch).not.toHaveBeenCalled();
});

it('迟到的互动不会出现在另一位亲友的共同回忆中', async () => {
    const read = await socialPanel();
    let finish!: (data: Awaited<ReturnType<typeof social.readKinSocial>>) => void;
    read.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await chooseFriend('ins');
    await confirmChange();
    await click('返回');
    await click(host.querySelectorAll<HTMLButtonElement>('.kin-person')[1]);
    await click('共同回忆');
    await waitFor(() => !!host.querySelector('.kin-choose select:enabled'));
    await act(async () => finish({ ...roster, events: [posts[1]] }));
    expect(host.textContent).not.toContain('今天的柠檬茶');
    expect(host.textContent).not.toContain('小秘密');
    expect(host.textContent).toContain('阿梅');
});

it('外部可见范围调整立即隐藏旧内容，旧读取晚于新结果也不会让已删互动重现', async () => {
    const read = await socialPanel();
    await chooseFriend('moments');
    await confirmChange();
    await waitFor(() => !!host.querySelector('.kin-social'));
    let finish!: (data: Awaited<ReturnType<typeof social.readKinSocial>>) => void;
    read.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await act(async () => { window.dispatchEvent(new CustomEvent('moments:changed')); });
    expect(host.textContent).not.toContain('关于小花园');
    read.mockResolvedValueOnce({ ...roster, events: [] });
    await act(async () => { window.dispatchEvent(new CustomEvent('world-press:changed')); });
    await act(async () => finish({ ...roster, events: [posts[0]] }));
    expect(host.textContent).not.toContain('关于小花园');
    read.mockResolvedValueOnce({ ...roster, events: [] });
    await act(async () => { window.dispatchEvent(new CustomEvent('spark:changed')); });
    expect(read).toHaveBeenCalledTimes(5);
    expect(fetch).not.toHaveBeenCalled();
});

it('记忆有社交提示时，修改原文撤销授权，删除时同样清理', async () => {
    await socialPanel();
    await chooseFriend('moments');
    await confirmChange();
    await click('记忆');
    async function cue() {
        await click('社交提示');
        await type('准备种薄荷');
        await click('预览社交提示');
        await confirmChange('确认允许');
        expect((await ownSocial())?.cues).toHaveLength(1);
    }
    await cue();
    await click('编辑记忆');
    expect(host.textContent).toContain('撤回关联的转告和社交提示');
    await type('改种罗勒');
    await click('保存记忆');
    await waitFor(() => !!host.querySelector('[aria-label="删除记忆"]'));
    expect((await ownSocial())?.cues).toEqual([]);
    await cue();
    await click('删除记忆');
    await click(host.querySelector<HTMLButtonElement>('[role=alertdialog] button:last-child')!);
    await waitFor(() => !host.querySelector('[role=alertdialog]'));
    expect((await ownSocial())?.cues).toEqual([]);
    expect((await circle()).contacts[0].memories).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
});

it('升级后共同回忆只展示老私信和记忆，解绑并停止读取社交来源', async () => {
    const read = await socialPanel();
    await chooseFriend('ins');
    await confirmChange();
    await waitFor(() => !!host.querySelector('.kin-social'));
    const calls = read.mock.calls.length;
    await click('档案');
    await click('升级为正式角色');
    await confirmChange('确认升级');
    await click('共同回忆');
    expect(await ownSocial()).toBeUndefined();
    expect(host.querySelector('.kin-connections')).toBeNull();
    expect(host.querySelectorAll('.kin-keepsake')).toHaveLength(2);
    expect(host.textContent).not.toContain('今天的柠檬茶');
    expect(read).toHaveBeenCalledTimes(calls);
    expect(fetch).not.toHaveBeenCalled();
});
