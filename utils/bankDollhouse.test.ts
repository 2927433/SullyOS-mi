// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import BankDollhouse from '../components/bank/BankDollhouse';
import { INITIAL_DOLLHOUSE } from '../components/bank/BankGameConstants';
import type { BankShopState, DollhouseRoom, DollhouseState } from '../types';

vi.mock('../context/OSContext', () => ({ useOS: () => ({ addToast: vi.fn() }) }));
vi.mock('./db', () => ({ DB: { getAsset: async () => null } }));

const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;
afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
});

function button(label: string) {
    const found = Array.from(host.querySelectorAll('button')).find(b =>
        b.getAttribute('aria-label') === label || b.textContent?.includes(label));
    if (!found) throw new Error('Missing button ' + label);
    return found;
}

function kitchen(room: Partial<DollhouseRoom> = {}, points = 300) {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(host);
    let state: DollhouseState = {
        ...INITIAL_DOLLHOUSE,
        rooms: INITIAL_DOLLHOUSE.rooms.map(r => r.layoutId === 'layout-kitchen' ? { ...r, isUnlocked: true, ...room } : r),
    };
    let shop: BankShopState = {
        actionPoints: points, shopName: '小店', shopLevel: 1, appeal: 0, background: '', staff: [], unlockedRecipes: [],
    };
    const save = vi.fn(async (change: DollhouseState | ((prev: DollhouseState) => DollhouseState)) => {
        state = typeof change === 'function' ? change(state) : change;
        render();
    });
    const charge = vi.fn(async (change: (prev: BankShopState) => BankShopState) => {
        shop = change(shop);
        render();
    });
    function render() {
        root.render(React.createElement(BankDollhouse, {
            shopState: shop, dollhouseState: state, onDollhouseChange: save, updateState: charge,
            characters: [], userProfile: { name: '', avatar: '', bio: '' }, onOpenGuestbook: vi.fn(),
        }));
    }
    act(render);
    act(() => button('下一房间').click());
    return {
        save, charge, balance: () => shop.actionPoints,
        currentRoom: () => state.rooms.find(r => r.id === 'room-1f-right'),
    };
}

it('unlocks once on rapid taps and offers free furniture without charging for placement', async () => {
    const { save, charge, balance } = kitchen({ isUnlocked: false });
    expect(host.textContent).not.toContain('布置后厨');
    act(() => button('解锁 120 AP').click());
    const confirm = Array.from(host.querySelectorAll('button')).find(b => b.textContent === '解锁')!;
    await act(async () => { confirm.click(); confirm.click(); });
    expect(save).toHaveBeenCalledTimes(1);
    expect(balance()).toBe(180);
    act(() => button('布置后厨').click());
    act(() => button('桌子').click());
    expect(host.textContent).not.toContain('布置后厨');
    await act(async () => { Array.from(host.querySelectorAll('span')).find(s => s.textContent === '点击放置')!.click(); });
    expect(save).toHaveBeenCalledTimes(2);
    expect(charge).toHaveBeenCalledTimes(1);
    expect(host.textContent).not.toContain('布置后厨');
});

it('never charges the current layout and only charges once for a new one', async () => {
    const { save, charge, balance } = kitchen();
    act(() => button('布置后厨').click());
    act(() => button('房型').click());
    expect(button('后厨').disabled).toBe(true);
    await act(async () => { button('后厨').click(); });
    expect(save).not.toHaveBeenCalled();
    const lounge = button('休息室');
    await act(async () => { lounge.click(); lounge.click(); });
    expect(lounge.disabled).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    expect(charge).toHaveBeenCalledTimes(1);
    expect(balance()).toBe(150);
});

it('leaves existing room artwork clear and blocks unaffordable changes', async () => {
    const { save, charge } = kitchen({ roomTextureUrl: '/kitchen.png' }, 10);
    expect(host.textContent).not.toContain('布置后厨');
    act(() => button('装修').click());
    act(() => button('房型').click());
    await act(async () => { button('休息室').click(); });
    expect(save).not.toHaveBeenCalled();
    expect(charge).not.toHaveBeenCalled();
});

it('does not charge on a failed save and preserves artwork across both writes', async () => {
    const artwork = { roomTextureUrl: '/kitchen.png', floorStyle: '/wood.png' };
    const { save, charge, balance, currentRoom } = kitchen(artwork);
    act(() => button('装修').click());
    act(() => button('房型').click());
    save.mockRejectedValueOnce(new Error('room save failed'));
    await act(async () => { button('休息室').click(); });
    expect(charge).not.toHaveBeenCalled();
    expect(button('休息室').disabled).toBe(false);
    charge.mockRejectedValueOnce(new Error('AP save failed'));
    await act(async () => { button('休息室').click(); });
    expect(charge).toHaveBeenCalledTimes(1);
    expect(balance()).toBe(300);
    expect(currentRoom()).toMatchObject(artwork);
});
