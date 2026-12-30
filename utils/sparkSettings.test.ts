// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SparkSettings from '../components/social/SparkSettings';
import type { ApiPreset, CharacterProfile } from '../types';
import type { SparkAccount, SparkConfig } from './sparkTypes';
import { handleLocalBack } from './localBackHandlers';
import { putImageBlob } from './blobRef';

vi.mock('./file', () => ({ processImageToBlob: async () => new Blob(['avatar']) }));
vi.mock('./blobRef', () => ({
  putImageBlob: vi.fn(async () => 'blobref:test'),
  isImageValue: Boolean, useBlobRefUrl: (src: string) => src
}));
vi.mock('./socialGeneration', () => ({ getSparkHandles: vi.fn() }));

const onBack = vi.fn(), onFriends = vi.fn(), onClear = vi.fn(), onExtract = vi.fn();
const onSave = vi.fn(async (updated: SparkConfig) => {
  config = updated;
  draw();
});
const presets = [{ id: 'p', group: '社交', name: '星河', config: { model: 'txt-3', apiKey: 'key-not-for-dom' } }] as ApiPreset[];
let config: SparkConfig;
let root: Root, host: HTMLDivElement, char: CharacterProfile;
let initial: 'accounts' | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn());
  initial = undefined;
  char = { id: 'a', name: '明', avatar: '/a.jpg', sparkFriends: [{ name: '星星', description: '朋友' }] } as CharacterProfile;
  const me: SparkAccount = { id: 'me', kind: 'user', handle: '小雪', avatar: '', bio: '', note: '', anonymous: false, allowReveal: false };
  config = {
    mode: 'manual', prompt: '', presetId: '', pictures: 'tap', onlyChar: true, activeId: 'me',
    accounts: [me, { ...me, id: 'char:a', handle: '小明', kind: 'character', avatar: char.avatar, note: '旧账号' }],
    interests: [], revision: 'v1'
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  expect(handleLocalBack()).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  host.remove();
  vi.unstubAllGlobals();
});

function draw(extra: SparkAccount[] = []) {
  root.render(React.createElement(SparkSettings, {
    char, config, presets, initial, onSave, onBack, onExtract, onFriends, onClear,
    people: [...config.accounts, { ...config.accounts[0], kind: 'stranger', id: 'random', handle: 'cloud' }, ...extra]
  }));
}
const mount = () => act(async () => draw());
const named = (name: string) => Array.from(host.querySelectorAll<HTMLElement>('button, label'))
  .find(el => el.getAttribute('aria-label') === name || el.textContent?.trim().startsWith(name));
const press = (name: string) => act(async () => {
  const el = named(name);
  expect(el, name).toBeDefined();
  el!.click();
});
const back = () => act(async () => { expect(handleLocalBack()).toBe(true); });
const enter = (selector: string, value: string) => act(async () => {
  const el = host.querySelector(selector)!;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
});

it('只保存当前空间的方案引用和偏好，设置不会触发生成', async () => {
  await mount();
  await press('独立 API 与更新');
  await press('聊天联动');
  await press('保存');
  expect(host.textContent).toContain('请先选择');
  expect(onSave).not.toHaveBeenCalled();
  await enter('select', 'p');
  await enter('textarea', '只拍日常');
  expect(host.textContent).toContain('社交 / 星河 · txt-3');
  expect(host.innerHTML).not.toContain('key-not-for-dom');
  await press('保存');
  expect(config).toMatchObject({ presetId: 'p', mode: 'chat', prompt: '只拍日常' });
  await press('配图方式');
  await press('自动配图');
  await press('仅自动生成');
  await press('保存');
  await press('兴趣偏好');
  await press('摄影');
  await enter('input[type=text]', '#手帐');
  await press('保存');
  expect(config).toMatchObject({ pictures: 'auto', onlyChar: false, interests: ['摄影', '手帐'], mode: 'chat', presetId: 'p' });
  expect(config.accounts[1].note).toBe('旧账号');
  expect(onExtract).not.toHaveBeenCalled();
});

it('我的小号默认匿名且禁止掉马，可切换身份，移除当前小号时回到主号', async () => {
  initial = 'accounts';
  await mount();
  await press('添加我的小号');
  await enter('input[type=text]', '＠ＣＬＯＵＤ');
  await press('保存');
  expect(host.textContent).toContain('这个昵称已被占用');
  await enter('input[type=text]', '@小云');
  await press('保存');
  expect(config.accounts[2]).toMatchObject({ id: expect.stringMatching(/^alt:/), anonymous: true, allowReveal: false, avatar: '', handle: '小云' });
  await press('切换至 小云');
  expect(config.activeId).toBe(config.accounts[2].id);
  await press('编辑 小云');
  await press('移除账号');
  await back();
  expect(config.accounts.length).toBe(3);
  await press('移除账号');
  await act(async () => host.querySelector<HTMLButtonElement>('[role=alertdialog] button')!.click());
  expect(config.activeId).toBe('me');
  expect(config.accounts.length).toBe(2);
  await press('编辑 小雪');
  expect(named('移除账号')).toBeUndefined();
  await back();
  await back();
  expect(onBack).toHaveBeenCalledOnce();
});

it('仅剩一个角色账号时不能移除，匿名不沿用角色头像，公开后再次匿名需重新允许掉马', async () => {
  await mount();
  await press('账号管理');
  await press('编辑 小明');
  expect(named('移除账号')).toBeUndefined();
  await press('匿名身份');
  expect(host.querySelector('img')).toBeNull();
  await press('允许掉马');
  await press('保存');
  expect(config.accounts[1]).toMatchObject({ anonymous: true, allowReveal: true, avatar: '' });
  await press('编辑 小明');
  await press('匿名身份');
  await press('匿名身份');
  await press('保存');
  expect(config.accounts[1].allowReveal).toBe(false);
  await press('添加 TA 的小号');
  await enter('input[type=text]', '山海');
  const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [new File(['photo'], 'test.jpg', { type: 'image/jpeg' })] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await press('保存');
  expect(putImageBlob).toHaveBeenCalledOnce();
  expect(config.accounts[2]).toMatchObject({ kind: 'character', id: expect.stringMatching(/^char:/), avatar: 'blobref:test' });
});

it('社交圈只在主动提取时调用独立方案，保留手填朋友，核对后才写入', async () => {
  config.presetId = 'p';
  onExtract.mockResolvedValueOnce('星星|不要覆盖\n小熊|同学');
  await mount();
  await press('社交圈');
  expect(onExtract).not.toHaveBeenCalled();
  await press('从角色设定和世界书提取');
  expect(onExtract).toHaveBeenCalledOnce();
  expect(onExtract).toHaveBeenCalledWith('p', expect.any(AbortSignal));
  expect(onFriends).not.toHaveBeenCalled();
  await press('保存');
  expect(onFriends).toHaveBeenCalledWith([{ name: '星星', description: '朋友' }, { name: '小熊', description: '同学' }]);
  await press('社交圈');
  await enter('textarea', '');
  await press('保存');
  expect(onFriends).toHaveBeenCalledOnce();
  await press('确认清空');
  expect(onFriends).toHaveBeenLastCalledWith([]);
});

it('停止提取后，即使结果晚到也不会覆盖原有好友或未保存的手填内容', async () => {
  config.presetId = 'p';
  onExtract.mockImplementationOnce((_id: string, signal: AbortSignal) =>
    new Promise<string>(resolve => signal.addEventListener('abort', () => resolve('迟到|同学'))));
  await mount();
  await press('社交圈');
  await enter('textarea', '星星|朋友\n流水|城南的邻居');
  await press('从角色设定和世界书提取');
  await press('停止');
  expect(onExtract.mock.calls[0][1].aborted).toBe(true);
  expect(host.querySelector('textarea')?.value).toBe('星星|朋友\n流水|城南的邻居');
  expect(onFriends).not.toHaveBeenCalled();
});

it('悄悄开小号按角色单独保存，默认关闭，切换时不生成或改动账号', async () => {
  initial = 'accounts';
  config.scopeId = 'a';
  const original = config;
  const toggle = () => named('允许 TA 悄悄开小号')!.querySelector<HTMLInputElement>('[role=switch]')!;
  await mount();
  expect(toggle().checked).toBe(false);
  await press('允许 TA 悄悄开小号');
  expect(onSave).toHaveBeenCalledWith({ ...original, allowSecret: true });
  expect(toggle().checked).toBe(true);
  const first = config;
  char = { ...char, id: 'b', name: '阿月' };
  config = { ...original, scopeId: 'b' };
  await mount();
  expect(toggle().checked).toBe(false);
  char = { ...char, id: 'a', name: '明' };
  config = first;
  await mount();
  expect(toggle().checked).toBe(true);
  await press('允许 TA 悄悄开小号');
  expect(config).toEqual({ ...original, allowSecret: false });
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(onExtract).not.toHaveBeenCalled();
});

it('公开名单中含秘密账号时设置页不变，重名检查和普通路人一致', async () => {
  initial = 'accounts';
  config.allowSecret = true;
  await mount();
  const before = host.innerHTML;
  await act(async () => draw([{
    ...config.accounts[1], id: 'npc:secret', handle: 'dusk', note: '旧码头', anonymous: true, allowReveal: true
  }]));
  expect(host.innerHTML).toEqual(before);
  await press('添加我的小号');
  await enter('input[type=text]', 'cloud');
  await press('保存');
  const collision = host.querySelector('[role=alert]')!.textContent;
  await enter('input[type=text]', 'ＤＵＳＫ');
  await press('保存');
  expect(host.querySelector('[role=alert]')!.textContent).toEqual(collision);
  expect(onSave).not.toHaveBeenCalled();
});

it('主页背景图和 ins ID 独立保存在我的每个账号中，移除背景无须再次上传', async () => {
  initial = 'accounts';
  config.accounts[0].profileCode = '原主号';
  await mount();
  await press('添加我的小号');
  await enter('input[type=text]', '同学');
  await enter('input[aria-label="ins ID"]', 'my-alt');
  const input = host.querySelector<HTMLInputElement>('input[aria-label=上传主页背景]')!;
  Object.defineProperty(input, 'files', { value: [new File(['e'], 'photo.jpg', { type: 'image/jpeg' })] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(host.querySelector('.spset-cover img')?.getAttribute('src')).toBe('blobref:test');
  await press('保存');
  expect(config.accounts[2]).toMatchObject({ cover: 'blobref:test', profileCode: 'my-alt', avatar: '' });
  expect(config.accounts[0].profileCode).toBe('原主号');
  expect(config.accounts[0].cover).toBeUndefined();
  await press('编辑 同学');
  await press('移除背景');
  await press('保存');
  expect(config.accounts[2].cover).toBe('');
  expect(putImageBlob).toHaveBeenCalledOnce();
});

it('返回可撤销草稿，切换角色不会带入其他空间的编辑或清空确认', async () => {
  await mount();
  await press('账号管理');
  await press('编辑 小明');
  await enter('input[type=text]', '这个名字不能外泄');
  await back();
  expect(host.textContent).toContain('放弃本次修改');
  await press('放弃修改');
  await back();
  await press('清空本空间内容');
  expect(onClear).not.toHaveBeenCalled();
  char = { ...char, id: 'b', name: '阿月' };
  await mount();
  expect(host.textContent).toContain('阿月');
  expect(host.querySelector('[role=alertdialog]')).toBeNull();
  await press('清空本空间内容');
  await act(async () => host.querySelector<HTMLButtonElement>('[role=alertdialog] button')!.click());
  expect(onClear).toHaveBeenCalledOnce();
  expect(onSave).not.toHaveBeenCalled();
});
