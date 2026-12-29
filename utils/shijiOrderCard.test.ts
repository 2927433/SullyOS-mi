// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import ShijiOrderCard from '../components/chat/ShijiOrderCard';
import { ShijiArt } from '../components/shiji/ShijiArt';
import { windowGoods } from './shijiShop';
import type { ShijiItem, ShijiOrder } from './shijiTypes';

const order: ShijiOrder = {
  id: 'gift-1', createdAt: 1, mode: 'goods', recipientId: 'a', recipientName: '安安',
  totalCents: 5200, lines: [{ item: windowGoods.goods[0], quantity: 2 }],
  note: '给你收螺丝用。', wrapping: '牛皮纸 · 红丝带',
};
const receipt = (overrides: Partial<ShijiOrder>) =>
  renderToStaticMarkup(React.createElement(ShijiOrderCard, { order: { ...order, ...overrides } }));

it('draws each local shelf item distinctly, and gives product names priority over categories', () => {
  const render = (item: ShijiItem) => renderToStaticMarkup(React.createElement(ShijiArt, { item }));
  const items = [...windowGoods.goods, ...windowGoods.food];
  expect(new Set(items.map(render)).size).toBe(items.length);
  const fruit = windowGoods.food.find(item => item.name.includes('水果捞'))!;
  expect(render({ ...fruit, category: '甜品' })).toBe(render(fruit));
  expect(render({ ...fruit, name: '水果捞', category: '餐食' })).toBe(render(fruit));
  expect(receipt({})).not.toMatch(/https?:|<image|<img/);
});

it('distinguishes outgoing and received parcels, and displays only the public note', () => {
  const outgoing = receipt({ ...order, reason: '私人收藏理由' } as ShijiOrder);
  expect(outgoing).toContain('送给 安安');
  expect(outgoing).toContain('牛皮纸 · 红丝带');
  expect(outgoing).toContain('给你收螺丝用。');
  expect(outgoing).not.toContain('私人收藏理由');
  expect(outgoing).toContain('¥52.00');
  const incoming = receipt({ recipientId: '', recipientName: '我自己', senderName: '安安', senderId: 'a' });
  expect(incoming).toContain('来自 安安');
  expect(incoming).not.toContain('送给 我自己');
});

it('refreshes only the matching chat receipt on a decision, without a fetch', () => {
  const rootNode = document.createElement('div');
  const root = createRoot(rootNode);
  const paymentRequest = { payerId: 'b', payerName: '小满' };
  const decide = (id: string) => window.dispatchEvent(new CustomEvent('shiji-orders-changed', {
    detail: { ...order, id, paymentRequest: { ...paymentRequest, decision: 'accept' } },
  }));
  const fetch = vi.fn();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetch);
  try {
    act(() => root.render(React.createElement(ShijiOrderCard, { order: { ...order, paymentRequest } })));
    expect(rootNode.textContent).toContain('待确认代付');
    act(() => { decide('other'); });
    expect(rootNode.textContent).toContain('待确认代付');
    act(() => { decide(order.id); });
    expect(rootNode.textContent).toContain('已同意代付');
    expect(rootNode.textContent).not.toContain('已付款');
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
