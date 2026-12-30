// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import MomentsComposer, { MomentImage, MomentViewer, resizeMomentImage } from '../components/moments/MomentsComposer';
import type { CharacterProfile } from '../types';
import { processImage } from './file';
import { DB } from './db';
import { handleLocalBack } from './localBackHandlers';

vi.mock('./file', () => ({ processImage: vi.fn() }));
vi.mock('./db', () => ({ DB: { getAssetRaw: vi.fn() } }));
vi.mock('./blobRef', () => ({ isImageValue: () => false, useBlobRefUrl: (src: string) => src }));

const characters = [{ id: 'A', name: '南风' }, { id: 'B', name: '知秋' }, { id: 'C', name: '小满' }] as CharacterProfile[];
const onPublish = vi.fn<React.ComponentProps<typeof MomentsComposer>['onPublish']>();
const onBack = vi.fn();
let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.resetAllMocks();
    onPublish.mockResolvedValue(undefined);
    vi.mocked(processImage).mockImplementation(async file => 'data:image/jpeg;base64,' + file.name);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
});

afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    expect(handleLocalBack()).toBe(false);
});

const render = (initialCharId?: string, people = characters) => act(async () => {
    root.render(React.createElement(MomentsComposer, { characters: people, initialCharId, onPublish, onBack }));
});
const button = (name: string) => Array.from(host.querySelectorAll('button'))
    .find(b => b.getAttribute('aria-label') === name || b.textContent?.trim() === name);
const press = async (name: string) => {
    const b = button(name);
    expect(b, name).toBeDefined();
    await act(async () => b!.click());
};
const back = () => act(async () => { expect(handleLocalBack()).toBe(true); });
const field = (label: string) => host.querySelector<HTMLInputElement | HTMLTextAreaElement>('[aria-label="' + label + '"]')!;
const fill = (label: string, value: string) => act(async () => {
    const el = field(label);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
});
const upload = (files: File[]) => act(async () => {
    const input = field('选择照片');
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
});

it('文字或照片至少有一项，地点可选，默认只记录发表时的角色 ID', async () => {
    await render();
    await fill('动态内容', '  \n  ');
    await fill('所在位置', ' 画室 ');
    expect(button('发表')?.disabled).toBe(true);
    await fill('动态内容', '  今天的云\n很好看  ');
    await press('发表');
    expect(onPublish).toHaveBeenCalledWith({
        text: '今天的云\n很好看', location: '画室', images: [], audience: ['A', 'B', 'C'],
    });
});

it('从角色页进入只给该角色看，返回放弃未确认的范围更改', async () => {
    await render('B');
    expect(button('谁可以看')?.textContent).toContain('仅 知秋');
    await fill('动态内容', '路过这里');
    await press('谁可以看');
    await press('全部角色');
    await back();
    await press('发表');
    expect(onPublish).toHaveBeenCalledWith(expect.objectContaining({ audience: ['B'] }));
});

it('部分可见和不给谁看都必须选择，两个名单互不沿用', async () => {
    await render();
    await fill('动态内容', '合照');
    await press('谁可以看');
    await press('部分可见');
    expect(button('完成')?.disabled).toBe(true);
    await press('小满');
    await press('南风');
    await press('完成');
    expect(button('谁可以看')?.textContent).toContain('南风、小满');
    await press('谁可以看');
    await press('不给谁看');
    expect(button('完成')?.disabled).toBe(true);
    await press('小满');
    await press('完成');
    await press('发表');
    expect(onPublish).toHaveBeenCalledWith(expect.objectContaining({ audience: ['A', 'B'] }));
});

it('角色同名时仍按勾选的 ID 发表', async () => {
    await render(undefined, characters.map(c => ({ ...c, name: '同名' })));
    await fill('动态内容', '下次见');
    await press('谁可以看');
    await press('部分可见');
    const rows = Array.from(host.querySelectorAll('button[aria-label=同名]')) as HTMLButtonElement[];
    await act(async () => rows[1].click());
    await press('完成');
    await press('发表');
    expect(onPublish).toHaveBeenCalledWith(expect.objectContaining({ audience: ['B'] }));
});

it.each(['仅自己', '全部排除', '角色已删除', '角色列表为空'])('%s 不扩大到其他角色', async mode => {
    await render(mode === '角色已删除' ? 'gone' : undefined, mode === '角色列表为空' ? [] : characters);
    await fill('动态内容', '悄悄记一笔');
    if (mode === '仅自己' || mode === '全部排除') {
        await press('谁可以看');
        if (mode === '仅自己') await press('仅自己');
        else { await press('不给谁看'); for (const person of characters) await press(person.name); }
        await press('完成');
    }
    expect(button('谁可以看')?.textContent).toContain('仅自己');
    await press('发表');
    expect(onPublish).toHaveBeenCalledWith(expect.objectContaining({ audience: [] }));
});

it('照片顺序、上限、预览返回、移除再补图与纯图发表', async () => {
    await render();
    const files = Array.from({ length: 10 }, (_, i) => new File(['photo'], 'PHOTO' + i, { type: 'image/jpeg' }));
    await upload(files);
    expect(processImage).toHaveBeenCalledTimes(9);
    expect(processImage).toHaveBeenCalledWith(files[0], { maxWidth: 1280, quality: 0.83, forceJpeg: true });
    expect(button('添加照片')).toBeUndefined();
    expect(host.querySelector('[role=alert]')?.textContent).toContain('9 张');
    await press('预览照片 2');
    expect(host.querySelector('[role=dialog] img')?.getAttribute('src')).toContain('PHOTO1');
    await press('上一张');
    expect(button('上一张')?.disabled).toBe(true);
    await press('下一张');
    await back();
    expect(host.querySelector('[role=dialog]')).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
    await press('移除照片 1');
    expect(button('添加照片')).toBeDefined();
    await upload(files.slice(-1));
    await press('发表');
    expect(onPublish).toHaveBeenCalledWith(expect.objectContaining({
        text: '', images: files.slice(1).map(f => 'data:image/jpeg;base64,' + f.name),
    }));
});

it('无效照片不会丢失已经读入的图片，超额动图在解码前拦截', async () => {
    await render();
    await upload([new File(['p'], 'ok', { type: 'image/png' }), new File(['x'], 'bad', { type: 'text/plain' })]);
    expect(host.querySelector('[role=alert]')).not.toBeNull();
    expect(button('预览照片 1')).toBeDefined();
    await expect(resizeMomentImage(new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'large', { type: 'image/gif' }))).rejects.toThrow('2 MB');
    expect(processImage).toHaveBeenCalledTimes(1);
});

it('查看历史照片按需读一张，快速切图不串图，缺图可正常返回', async () => {
    let resolve!: (src: string) => void;
    vi.mocked(DB.getAssetRaw).mockReturnValueOnce(new Promise(done => { resolve = done; }))
        .mockResolvedValueOnce('data:image/jpeg;base64,NEXT').mockResolvedValueOnce(null);
    await act(async () => {
        root.render(React.createElement(MomentViewer, {
            images: ['moments:photo:a:1', 'moments:photo:a:2', 'moments:photo:a:3'], index: 0, onClose: onBack,
        }));
    });
    expect(DB.getAssetRaw).toHaveBeenCalledTimes(1);
    await press('下一张');
    await act(async () => resolve('data:image/jpeg;base64,OLD'));
    expect(host.querySelector('img')?.src).toContain('NEXT');
    await press('下一张');
    expect(host.textContent).toContain('照片已不可用');
    await back();
    expect(onBack).toHaveBeenCalledTimes(1);
});

it('照片墙只在缩略图进入附近视野后才读本地照片，切换为普通封面后不带旧图', async () => {
    let enter!: () => void;
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
            enter = () => callback([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect = disconnect;
    });
    vi.mocked(DB.getAssetRaw).mockResolvedValueOnce('data:image/jpeg;base64,HERE');
    const show = (value: string) => act(async () => {
        root.render(React.createElement(MomentImage, { value, alt: '夏天', loading: 'lazy' }));
    });
    await show('moments:photo:x:0');
    expect(DB.getAssetRaw).not.toHaveBeenCalled();
    await act(async () => enter());
    expect(disconnect).toHaveBeenCalled();
    expect(host.querySelector('img')?.src).toContain('HERE');
    await show('/default.jpg');
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/default.jpg');
    expect(DB.getAssetRaw).toHaveBeenCalledTimes(1);
});

it('发表中连点和全局返回都被拦下，失败保留内容且可重试', async () => {
    let reject!: (reason: Error) => void;
    onPublish.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
    await render();
    await fill('动态内容', '别丢草稿');
    const publish = button('发表')!;
    await act(async () => { publish.click(); publish.click(); });
    await back();
    expect(onBack).not.toHaveBeenCalled();
    expect(onPublish).toHaveBeenCalledTimes(1);
    await act(async () => reject(new Error('保存失败')));
    expect(field('动态内容').value).toBe('别丢草稿');
    expect(host.querySelector('[role=alert]')?.textContent).toBe('保存失败');
    await press('发表');
    expect(onPublish).toHaveBeenCalledTimes(2);
});

it('全局返回先收键盘，再确认是否放弃，继续编辑保留内容', async () => {
    await render();
    await fill('动态内容', '慢慢写');
    field('动态内容').focus();
    await back();
    expect(host.querySelector('[role=alertdialog]')).toBeNull();
    await back();
    await press('继续编辑');
    expect(field('动态内容').value).toBe('慢慢写');
    await press('取消');
    await press('放弃');
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onPublish).not.toHaveBeenCalled();
});
