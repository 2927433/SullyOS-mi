// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MealReclassify from '../apps/MealReclassify';
import { handleLocalBack } from './localBackHandlers';
import * as meals from './meals';

const photo = 'data:image/png;base64,YQ==';
const sample = (id: string, patch?: Partial<meals.Meal>): meals.Meal => ({
  id, date: '2026-12-30', time: '16:20', kind: '零食', food: '水果捞', ...patch,
});
const archive = sample('old', { date: '2025-08-03', food: '酸奶水果捞', favorite: true, photo, note: '加芒果' });
const seed = [
  archive, sample('recent'), sample('other', { food: '西瓜' }),
  sample('char', { charId: 'c', food: 'TA 的水果捞' }), sample('lunch', { kind: '午餐', food: '午间水果捞' }),
];

let host: HTMLDivElement;
let root: Root;
const button = (text: string) => {
  const el = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === text);
  expect(el, text).toBeDefined();
  return el!;
};
const click = (text: string) => act(async () => { button(text).click(); });
const checkboxes = () => [...host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
const waitForRows = () => act(async () => { await vi.mocked(meals.loadMeals).mock.results.at(-1)!.value; });
const submit = () => act(async () => {
  button('确认更改').click();
  await vi.mocked(meals.reclassifySnacks).mock.results.at(-1)!.value.catch(() => {});
});

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  await meals.updateMealBook((book, store) => {
    for (const month of Object.keys(book.archives || {})) store.delete('meal_archive:' + month);
    book.archives = {};
    book.favoriteMonths = [];
    book.entries = [];
    for (const meal of seed) meals.storeMeal(book, store, meal);
  });
  await meals.archiveMealHistory([], new Date(2026, 11, 31, 10));
  vi.spyOn(meals, 'loadMeals');
  vi.spyOn(meals, 'reclassifySnacks');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root.render(React.createElement(MealReclassify)); });
  await waitForRows();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('吃咩 · 整理旧分类', () => {
  it('只预览本人零食，跨月全选后仍需确认，只改分类并保留照片和收藏', async () => {
    expect(meals.loadMeals).toHaveBeenCalledWith(false);
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('input')!.value).toBe('水果捞');
    expect(checkboxes()).toHaveLength(2);
    expect(host.textContent).toContain('加芒果');
    expect(host.textContent).not.toContain('TA 的水果捞');
    expect(host.textContent).not.toContain('午间水果捞');
    expect(button('勾选要整理的零食').disabled).toBe(true);
    await click('全选');
    await click('将 2 条改为「甜品」');
    expect(host.querySelector('dialog')?.open).toBe(true);
    await act(async () => { expect(handleLocalBack()).toBe(true); });
    expect(host.querySelector('dialog')).toBeNull();
    expect(meals.reclassifySnacks).not.toHaveBeenCalled();
    const network = vi.fn(), refresh = vi.fn();
    window.addEventListener(meals.MEAL_EVENT, network);
    window.addEventListener(meals.MEAL_LIBRARY_EVENT, refresh);
    try {
      await click('水果');
      await click('将 2 条改为「水果」');
      await submit();
      await waitForRows();
      expect(refresh).toHaveBeenCalledOnce();
      expect(network).not.toHaveBeenCalled();
      expect(checkboxes()).toHaveLength(0);
      expect(host.textContent).toContain('已将 2 条改为「水果」');
      expect(await meals.loadMeals()).toEqual(expect.arrayContaining(seed.map(m =>
        ['old', 'recent'].includes(m.id) ? expect.objectContaining({ ...m, kind: '水果' }) : m)));
      expect(await meals.loadFavoriteMeals()).toMatchObject([{ id: 'old', photo: 'meal_photo:old', kind: '水果' }]);
    } finally {
      window.removeEventListener(meals.MEAL_EVENT, network);
      window.removeEventListener(meals.MEAL_LIBRARY_EVENT, refresh);
    }
  });

  it('清空或修改搜索后不保留隐藏勾选，单条可重试', async () => {
    await click('全选');
    await act(async () => { host.querySelector<HTMLButtonElement>('[aria-label="清空搜索"]')!.click(); });
    expect(checkboxes()).toHaveLength(3);
    expect(checkboxes().some(el => el.checked)).toBe(false);
    await click('全选');
    await act(async () => {
      const input = host.querySelector('input')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, ' 西瓜 ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(checkboxes()).toHaveLength(1);
    expect(checkboxes()[0].checked).toBe(false);
    await act(async () => { checkboxes()[0].click(); });
    await click('轻食');
    await click('将 1 条改为「轻食」');
    vi.mocked(meals.reclassifySnacks).mockRejectedValueOnce(new Error('write failed'));
    await submit();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(checkboxes()[0].checked).toBe(true);
    await click('将 1 条改为「轻食」');
    await submit();
    await waitForRows();
    expect(await meals.findMeal('other')).toMatchObject({ kind: '轻食' });
    expect(await meals.findMeal('recent')).toMatchObject({ kind: '零食' });
  });

  it('写入时再校验归属、分类与预览快照，跳过已被编辑的记录', async () => {
    const rows = await meals.loadMeals(false);
    await meals.mutateMeal('recent', m => ({ ...m, food: '改过名字' }));
    expect(await meals.reclassifySnacks(rows, '甜品')).toBe(2);
    expect(await meals.findMeal('recent')).toMatchObject({ food: '改过名字', kind: '零食' });
    expect(await meals.findMeal('lunch')).toMatchObject({ kind: '午餐' });
    expect(await meals.findMeal('char')).toMatchObject({ kind: '零食' });
    expect(await meals.reclassifySnacks(rows, '甜品')).toBe(0);
  });
});
