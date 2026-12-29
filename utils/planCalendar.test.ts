// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Agreement } from '../types';
import PlanCalendar from '../apps/PlanCalendar';

const today = '2026-12-31';
const schedule: Agreement = {
  id: 'a', charId: 'c', title: '买画笔', kind: 'schedule', date: today, plannedTime: '13:10',
  progress: 0, status: 'active', createdAt: 0, updatedAt: 0,
};
const plan: Agreement = {
  ...schedule, id: 'b', title: '画满一本手帐', kind: 'plan', progress: 100, plannedTime: undefined,
  status: 'archived', checkins: [
    { id: 'c1', date: today, note: '画了两张', progress: 15 },
    { id: 'c2', date: today, note: '又添了一张速写', progress: 20 },
    { id: 'c3', date: '2027-01-04', note: '合上最后一页', progress: 100 },
  ],
};
const open = vi.fn();
let host: HTMLElement;
let root: Root;
const render = (items: Agreement[], day = today) => act(async () => {
  root.render(React.createElement(PlanCalendar, { items, today: day, onOpen: open }));
});
const entries = () => [...host.querySelectorAll<HTMLButtonElement>('.plan-cal-entry')];
const click = (label: string) => act(async () => {
  host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click();
});
const selected = () => host.querySelector('[aria-pressed="true"]')?.getAttribute('aria-label');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  open.mockReset();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('同一天显示全部安排与历史打卡，按时间列出，逐条打开对应原记录', async () => {
  const earlier = { ...schedule, id: 'd', title: '采风', plannedTime: '9:05' };
  const items = [schedule, plan, earlier, { ...schedule, id: 'e', date: undefined, title: '待定' }];
  const original = JSON.stringify(items);
  await render(items);
  expect(selected()).toBe('12月31日，5 条记录');
  expect(host.querySelectorAll('[aria-pressed="true"] i')).toHaveLength(3);
  expect(entries().map(row => row.querySelector('strong')!.textContent)).toEqual(['采风', '买画笔', plan.title, plan.title, plan.title]);
  expect(entries()[3].textContent).toContain('15%');
  expect(entries()[4].textContent).toContain('又添了一张速写');
  entries().forEach(row => row.click());
  expect(open.mock.calls.map(([item]) => item)).toEqual([earlier, schedule, plan, plan, plan]);
  expect(JSON.stringify(items)).toEqual(original);
});

it('跨年翻月，选择历史打卡，返回今天并同步日期与条目变化', async () => {
  await render([schedule, plan]);
  await click('下个月');
  expect(host.querySelector('h2')!.textContent).toContain('2027 年 1 月');
  await click('1月4日，1 条记录');
  expect(entries()[0].textContent).toContain('合上最后一页');
  entries()[0].click();
  expect(open).toHaveBeenCalledWith(plan);
  await click('回到今天');
  expect(entries()).toHaveLength(4);
  await render([schedule]);
  expect(entries()).toHaveLength(1);
  await render([schedule], '2027-01-01');
  expect(selected()).toBe('1月1日');
  expect(entries()).toHaveLength(0);
});

it('上个月落在闰年二月末，星期从周一开始', async () => {
  await render([], '2024-03-31');
  await click('上个月');
  expect(selected()).toBe('2月29日');
  expect(host.querySelectorAll('.plan-cal-days button')).toHaveLength(29);
  expect(host.querySelector<HTMLButtonElement>('[aria-label="2月1日"]')!.style.gridColumnStart).toBe('4');
});

it('左右划动换月，纵向滚动和屏幕边缘返回手势不会换月', async () => {
  await render([]);
  const grid = host.querySelector('.plan-cal-days')!;
  const swipe = (x: number, dx: number, dy: number) => act(async () => {
    grid.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [{ clientX: x, clientY: 200 } as Touch] }));
    grid.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [{ clientX: x + dx, clientY: 200 + dy } as Touch] }));
  });
  await swipe(12, 160, 1);
  await swipe(160, 70, 150);
  expect(selected()).toBe('12月31日');
  await swipe(240, -110, 3);
  expect(selected()).toBe('1月31日');
  await swipe(90, 110, 0);
  expect(selected()).toBe('12月31日');
});
