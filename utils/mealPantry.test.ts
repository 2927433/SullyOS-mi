// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MealPantry from '../apps/MealPantry';
import type { CharacterProfile } from '../types';
import { handleLocalBack } from './localBackHandlers';

const storage = vi.hoisted(() => ({
  mealStorageUsage: vi.fn(async () => [
    { owner: '', bytes: 300, count: 3, photos: 2, favorites: 1 },
    { owner: 'a', bytes: 80, count: 2, photos: 1, favorites: 0 },
  ]),
  getMealArchivePolicy: vi.fn(() => 'keep'),
  setMealArchivePolicy: vi.fn(),
  mealArchiveCutoff: vi.fn(() => '2025-06-01'),
  formatMealBytes: (n: number) => n + ' B',
  previewMealCleanup: vi.fn(),
  runMealArchive: vi.fn().mockResolvedValue(1),
  applyMealCleanup: vi.fn().mockResolvedValue(1),
  exportMeals: vi.fn().mockResolvedValue({ count: 3, missing: 1, cancelled: false }),
}));
vi.mock('./mealStorage', () => storage);
vi.mock('./mealExport', () => ({ exportMeals: storage.exportMeals }));
vi.mock('./meals', () => ({ MEAL_EVENT: 'meals-changed', MEAL_LIBRARY_EVENT: 'library-changed' }));

const characters = [{ id: 'a', name: '沐晴' }, { id: 'b', name: '林野' }] as CharacterProfile[];
const preview = { count: 1, photos: 1, favorites: 1, bytes: 88, targets: new Map([['a', 'v1']]) };
let host: HTMLDivElement;
let root: Root;
const button = (text: string) => {
  const node = [...host.querySelectorAll('button')].find(el => el.textContent?.trim() === text);
  expect(node, text).toBeDefined();
  return node!;
};
const click = (text: string) => act(async () => { button(text).click(); });
const input = (label: string) => host.querySelector<HTMLInputElement>('[aria-label="' + label + '"]')!;
const change = (label: string, value: string) => act(async () => {
  const element = input(label);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
});

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  storage.previewMealCleanup.mockResolvedValue(preview);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root.render(React.createElement(MealPantry, { characters })); });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('小羊的储藏室', () => {
  it('默认完整保留，切换餐桌独立统计，无记录不能清理', async () => {
    expect(host.textContent).toContain('380 B');
    expect(host.textContent).toContain('3 条 · 2 张照片 · 1 条收藏');
    expect(button('完整保留').getAttribute('aria-pressed')).toBe('true');
    await change('整理哪张餐桌', 'a');
    expect(host.textContent).toContain('2 条 · 1 张照片 · 0 条收藏');
    await change('整理哪张餐桌', 'b');
    expect(button('预览清理范围').disabled).toBe(true);
    expect(storage.setMealArchivePolicy).not.toHaveBeenCalled();
    expect(storage.runMealArchive).not.toHaveBeenCalled();
    expect(storage.applyMealCleanup).not.toHaveBeenCalled();
  });

  it('更改自动归档需确认，返回取消，确认时只处理当前餐桌及预览范围', async () => {
    await change('整理哪张餐桌', 'a');
    await click('压缩照片');
    expect(host.querySelector('dialog')?.open).toBe(true);
    await act(async () => { expect(handleLocalBack()).toBe(true); });
    expect(host.querySelector('dialog')).toBeNull();
    expect(storage.setMealArchivePolicy).not.toHaveBeenCalled();
    await click('只留文字');
    expect(storage.mealArchiveCutoff).toHaveBeenCalledWith(characters[0]);
    expect(storage.previewMealCleanup).toHaveBeenCalledWith({ owner: 'a', to: '2025-06-01' }, 'photos');
    expect(host.querySelector('dialog')?.textContent).toContain('今后满 90 天的照片');
    await click('确认开启');
    expect(storage.setMealArchivePolicy).toHaveBeenCalledWith('a', 'text');
    expect(storage.runMealArchive).toHaveBeenCalledWith(characters, expect.any(Date), 'a', preview);
    await click('完整保留');
    expect(storage.setMealArchivePolicy).toHaveBeenLastCalledWith('a', 'keep');
    expect(storage.runMealArchive).toHaveBeenCalledTimes(1);
  });

  it('指定日期，检查日期倒置，先展示预计释放量与收藏，再确认删除', async () => {
    await act(async () => input('指定日期').click());
    await change('开始日期', '2024-05-09');
    await change('结束日期', '2024-05-01');
    expect(button('预览清理范围').disabled).toBe(true);
    expect(button('导出记录与照片（含收藏）').disabled).toBe(true);
    await change('结束日期', '2024-05-20');
    await click('删除记录和照片');
    await click('预览清理范围');
    expect(storage.previewMealCleanup).toHaveBeenCalledWith({ owner: '', from: '2024-05-09', to: '2024-05-20' }, 'records');
    const summary = host.querySelector('dialog')?.textContent;
    expect(summary).toContain('预计释放 88 B');
    expect(summary).toContain('跳过 1 条收藏');
    await click('取消');
    expect(storage.applyMealCleanup).not.toHaveBeenCalled();
    await click('预览清理范围');
    await click('确认删除');
    expect(storage.applyMealCleanup).toHaveBeenCalledTimes(1);
    expect(storage.applyMealCleanup).toHaveBeenCalledWith(preview);
    expect(storage.runMealArchive).not.toHaveBeenCalled();
  });

  it('只有收藏照片时不允许继续清理', async () => {
    storage.previewMealCleanup.mockResolvedValueOnce({ count: 0, photos: 0, favorites: 2, bytes: 0 });
    await click('预览清理范围');
    expect(storage.previewMealCleanup).toHaveBeenCalledWith({ owner: '' }, 'photos');
    expect(host.querySelector('dialog')).toBeNull();
    expect(host.textContent).toContain('已跳过 2 条收藏');
    expect(storage.applyMealCleanup).not.toHaveBeenCalled();
  });

  it('单独导出不清理，有缺失图片明确提示，取消导出不提示成功', async () => {
    await click('导出记录与照片（含收藏）');
    expect(storage.exportMeals).toHaveBeenCalledWith({ owner: '' }, '我的餐桌');
    expect(host.textContent).toContain('有 1 张照片未找到');
    storage.exportMeals.mockResolvedValueOnce({ count: 0, missing: 0, cancelled: true });
    await change('整理哪张餐桌', 'a');
    await click('导出记录与照片（含收藏）');
    expect(storage.exportMeals).toHaveBeenLastCalledWith({ owner: 'a' }, '沐晴 的餐桌');
    expect(host.querySelector('[role=status]')).toBeNull();
    expect(storage.applyMealCleanup).not.toHaveBeenCalled();
  });
});
