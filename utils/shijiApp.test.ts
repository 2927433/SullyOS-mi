// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ShijiApp from '../apps/ShijiApp';
import { DB } from './db';
import { isShijiGiftingEnabled } from './shijiActions';
import { readShijiShelf, SHIJI_API_KEY } from './shijiShop';
import { shijiCartKey } from './shijiTypes';

const os = vi.hoisted(() => ({
    characters: [{ id: 'a', name: '小夏' }, { id: 'b', name: '小冬' }],
    userProfile: { name: '小满' },
    apiPresets: [{ id: 'shop', name: '小店', config: {baseUrl:'https://shop.example/v1', apiKey:'test', model:'shop-model'} }],
    apiConfig: {baseUrl:'https://main.example/v1', apiKey:'test', model:'main-model'},
    addToast: vi.fn(), openApp: vi.fn(), closeApp: vi.fn(),
}));
vi.mock('../context/OSContext', () => ({ useOS: () => os }));
vi.mock('./context', () => ({ ContextBuilder: { buildCharacterRequest: async (_: unknown, messages: unknown[]) => messages } }));

let root: Root, host: HTMLElement;
const waitFor = async (selector: string) => {
    await vi.waitFor(async () => {
        await act(async () => {await new Promise(resolve => setTimeout(resolve, 8));});
        expect(host.querySelector(selector)).toBeTruthy();
    }, {interval: 10});
};
const click = async (label: string) => {
    const button = [...host.querySelectorAll('button')].find(b =>
        b.getAttribute('aria-label') === label || b.textContent?.trim() === label);
    expect(button, label).toBeDefined();
    await act(async () => {button!.click();});
};
const change = async (selector: string, value: string) => {
    const field = host.querySelector<HTMLSelectElement | HTMLTextAreaElement>(selector)!;
    await act(async () => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
        field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true}));
    });
};

beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({choices:[{message:{content:'[{"name":"晴天小伞","price":38}]'}}]})));
    localStorage.clear();
    for (const key of [SHIJI_API_KEY, 'shiji_shelf_v2:', 'shiji_shelf_v2:a', shijiCartKey('a','goods')]) await DB.deleteAsset(key);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {root.render(React.createElement(ShijiApp));});
    await waitFor('.sj-item');
});

afterEach(async () => {
    await act(async () => {root.unmount();});
    host.remove();
    vi.unstubAllGlobals();
});

it('没有独立方案时不借用主模型，开关逐人保存，手动换一批只请求一次', async () => {
    await click('搜索');
    expect(fetch).not.toHaveBeenCalled();
    expect(isShijiGiftingEnabled('a')).toBe(false);
    await change('dialog select','preset:shop');
    await act(async () => {host.querySelector<HTMLInputElement>('[role="switch"]')!.click();});
    await click('保存设置');
    await waitFor('.sj-main[aria-busy="false"]');
    expect(isShijiGiftingEnabled('a')).toBe(true);
    expect(isShijiGiftingEnabled('b')).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    await click('换一批');
    await waitFor('.sj-main[aria-busy="false"]');
    expect(host.textContent).toContain('晴天小伞');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('https://shop.example/v1/chat/completions',
        expect.objectContaining({body:expect.stringContaining('"model":"shop-model"')}));
});

it('从详情直接装袋也能保留私密理由，切换角色不带走礼袋和收藏', async () => {
    await change('.sj-for select','a');
    await waitFor('.sj-item');
    await click('收藏 磁吸零件盘');
    await waitFor('.sj-heart[aria-pressed="true"]');
    await act(async () => {host.querySelector<HTMLButtonElement>('.sj-details')!.click();});
    await change('dialog textarea','他总是找不到螺丝');
    await click('放进礼袋');
    await waitFor('.sj-step');
    expect((await readShijiShelf('a')).favorites[0].reason).toBe('他总是找不到螺丝');
    expect(host.querySelector('dialog')!.textContent).not.toContain('找不到螺丝');
    await click('关闭');
    await change('.sj-for select','b');
    await waitFor('.sj-item');
    expect(host.querySelector('.sj-foot')!.textContent).toContain('礼袋 · 0');
    expect(host.querySelector('.sj-heart[aria-pressed="true"]')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
});
