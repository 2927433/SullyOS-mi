// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import RoomApp from '../apps/RoomApp';
import { roomLaunch } from './roomLaunch';
import * as library from './nestCustomAssets';

const char = { id: 'a', name: '小川', roomConfig: { items: [{ id: 'desk', name: '书桌', image: '/desk.png', scale: 1, x: 50, y: 50 }] } };
const os = {
    characters: [char], activeCharacterId: char.id, setActiveCharacterId: vi.fn(),
    updateCharacter: vi.fn(), addToast: vi.fn(), userProfile: {}, characterGroups: [],
};
vi.mock('../context/OSContext', () => ({ useOS: () => os }));
vi.mock('./analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('./nestLife', () => ({ loadNestPresence: async () => undefined }));
vi.mock('../apps/WorldHomeApp', () => ({ default: () => null }));
vi.mock('../apps/DreamTheater', () => ({ default: () => null }));
vi.mock('../apps/Nest', () => ({
    useNestClock: () => 0,
    NestRoomControls: ({ edit }: { edit: () => void }) => React.createElement('button', { onClick: edit }, '装修'),
}));

const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;
const button = (label: string) => [...host.querySelectorAll('button')].find(el => el.textContent === label)!;
const click = (label: string) => act(async () => button(label).click());

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(host);
    roomLaunch.request({ charId: char.id });
});
afterEach(async () => {
    await act(async () => root.unmount());
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

it('小小窝读取失败时锁住写入，重试完成前仍可使用内置家具', async () => {
    let finish!: (value: library.NestAssetLibrary) => void;
    const retry = new Promise<library.NestAssetLibrary>(resolve => { finish = resolve; });
    vi.spyOn(library, 'loadNestAssets').mockRejectedValueOnce(new Error('blocked')).mockReturnValueOnce(retry);
    await act(async () => root.render(React.createElement(RoomApp)));
    await click('装修');
    expect(os.addToast).toHaveBeenCalledWith(expect.stringContaining('保留'), 'error');
    expect(button('自定义').disabled).toBe(true);
    expect(button('批量导入').disabled).toBe(true);
    await click('重试');
    await click('+家具库');
    expect(button('沙发').disabled).toBe(false);
    expect(button('＋批量导入').disabled).toBe(true);
    await act(async () => finish({ assets: [], raw: null }));
    expect(button('＋批量导入').disabled).toBe(false);
});

it.each([false, true])('新增失败保留表单，重试成功后只在原房间摆放一次（期间再次进房 %s）', async reenter => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    vi.spyOn(library, 'loadNestAssets').mockResolvedValue({ assets: [], raw: null });
    vi.spyOn(library, 'saveNestAssets').mockRejectedValueOnce(new Error('quota'))
        .mockImplementationOnce(async (_, assets) => {
            await pending;
            return { assets, raw: JSON.stringify(assets) };
        });
    await act(async () => root.render(React.createElement(RoomApp)));
    await click('装修');
    await click('自定义');
    function fill(placeholder: string, value: string) {
        const input = host.querySelector(`input[placeholder="${placeholder}"]`)!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await act(async () => {
        fill('https://...', 'https://example.org/rug.png');
        fill('例如: 懒人沙发', '地垫');
    });
    await click('添加到房间');
    expect(os.updateCharacter).not.toHaveBeenCalled();
    expect(os.addToast).toHaveBeenCalledWith(expect.stringContaining('保存失败'), 'error');
    expect(button('添加到房间').disabled).toBe(false);
    await click('添加到房间');
    expect(button('保存中…').disabled).toBe(true);
    expect(os.updateCharacter).not.toHaveBeenCalled();
    if (reenter) await act(async () => roomLaunch.request({ charId: char.id }));
    await act(async () => finish());
    if (reenter) expect(os.updateCharacter).not.toHaveBeenCalled();
    else {
        expect(os.updateCharacter).toHaveBeenCalledOnce();
        expect(os.updateCharacter.mock.calls[0][1].roomConfig.items.map((item: { name: string }) => item.name)).toEqual(['书桌', '地垫']);
    }
    expect(button('添加到房间')).toBeUndefined();
});
