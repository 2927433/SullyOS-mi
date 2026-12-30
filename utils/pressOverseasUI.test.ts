// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PressOverseas from '../apps/PressOverseas';
import { queryPressOverseas } from './pressOverseas';

vi.mock('./pressOverseas', () => ({ queryPressOverseas: vi.fn() }));

let root: Root;
let host: HTMLDivElement;
beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.mocked(queryPressOverseas).mockReset().mockResolvedValue([{ title: '#news', url: 'https://x.com/search?q=%23news' }]);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(React.createElement(PressOverseas)));
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
});

it('初次只展示官网入口，切换时不保留任何填写内容', async () => {
    expect(Array.from(host.querySelectorAll('a')).map(a => a.hostname)).toEqual(['x.com', 'www.instagram.com']);
    expect(host.querySelector('input')).toBeNull();
    const [x, ig] = host.querySelectorAll('button');
    await act(async () => x.click());
    host.querySelector<HTMLInputElement>('[name="passphrase"]')!.value = 'do-not-keep';
    await act(async () => ig.click());
    expect(host.querySelector('input[name=token]')).toBeTruthy();
    await act(async () => x.click());
    expect(host.querySelector<HTMLInputElement>('[name="passphrase"]')!.value).toBe('');
    expect(queryPressOverseas).not.toHaveBeenCalled();
});

it('手动查询成功后不保留口令或地址，收起后丢弃结果', async () => {
    const x = host.querySelector('button')!;
    await act(async () => x.click());
    const inputs = Array.from(host.querySelectorAll('input'));
    inputs[0].value = 'https://example.org';
    inputs[1].value = 'test'.repeat(10);
    await act(async () => host.querySelector('form')!.requestSubmit());
    expect(queryPressOverseas).toHaveBeenCalledTimes(1);
    expect(inputs.every(input => input.value === '')).toBe(true);
    expect(host.textContent).toContain('#news');
    await act(async () => x.click());
    expect(host.textContent).not.toContain('#news');
    expect(queryPressOverseas).toHaveBeenCalledTimes(1);
});
