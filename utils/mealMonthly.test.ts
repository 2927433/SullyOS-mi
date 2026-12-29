// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import MealMonthly from '../apps/MealMonthly';
import { type Meal, mealClock } from './meals';
import { matchMealDays, monthlyRows, shiftMealMonth, summarizeMealMonth } from './mealMonthly';

vi.mock('./db', () => ({ DB: {} }));

const meal = (id: string, fields: Partial<Meal> = {}): Meal => ({
    id, food: '小馄饨', kind: '早餐', date: '2024-02-29', time: '08:50', ...fields,
});
const through = { date: '2024-02-29', time: '23:59' };
const character = (id: string, customTimezone: string) => ({
    id, name: id, customTimezone, customTimezoneEnabled: true,
} as CharacterProfile);

describe('月度食记', () => {
    it('翻月跨年，闰日计入当月，不带入其他餐桌或未来记录', () => {
        expect(shiftMealMonth('2024-01', -1)).toBe('2023-12');
        expect(shiftMealMonth('2024-12', 1)).toBe('2025-01');
        const entries = [
            meal('last', { date: '2024-01-31' }), meal('day1', { date: '2024-02-01' }),
            meal('next', { date: '2024-03-01' }), meal('other', { charId: 'a' }),
            meal('leap'), meal('later', { time: '08:51' }),
        ];
        const rows = monthlyRows(entries, '2024-02', '', { ...through, time: '08:50' });
        expect(rows.map(m => m.id)).toEqual(['leap', 'day1']);
        expect(summarizeMealMonth(rows)).toMatchObject({ total: 2, days: 2, cups: 0 });
        expect(summarizeMealMonth([])).toEqual({ total: 0, days: 0, cups: 0,
            fruitCount: 0, favoriteFruit: undefined, favoriteMeal: undefined, favoriteTea: undefined, latest: undefined });
    });

    it('在月界按每个角色自己当地的日期和时刻截取', () => {
        const now = new Date('2024-02-29T18:00:00Z');
        const east = mealClock(character('a', 'Asia/Shanghai'), now);
        const west = mealClock(character('b', 'America/Los_Angeles'), now);
        const entries = [
            meal('a1', { charId: 'a', date: '2024-03-01', time: '02:00' }),
            meal('a2', { charId: 'a', date: '2024-03-01', time: '02:01' }),
            meal('b1', { charId: 'b', time: '10:00' }),
            meal('b2', { charId: 'b', date: '2024-03-01', time: '00:01' }),
        ];
        expect(monthlyRows(entries, '2024-03', 'a', east).map(m => m.id)).toEqual(['a1']);
        expect(monthlyRows(entries, '2024-03', 'b', west)).toEqual([]);
        expect(monthlyRows(entries, '2024-02', 'b', west).map(m => m.id)).toEqual(['b1']);
    });

    it('按杯数选最爱，饮料和零食不算正餐，凌晨夜宵晚于前夜晚饭', () => {
        const entries = [
            meal('tea', { kind: '饮品', food: '芒芒甘露', milkTea: true, cups: 2 }),
            meal('more', { kind: '饮品', food: '芒芒 甘露', milkTea: true, time: '10:00' }),
            meal('other', { kind: '饮品', food: '红茶', milkTea: true, cups: 2 }),
            meal('snack', { kind: '零食', food: '饼干', time: '23:59' }),
            meal('water', { kind: '饮品', food: '奶茶味苏打', milkTea: false, time: '23:58' }),
            meal('meal1'), meal('meal2', { kind: '晚餐', time: '23:00', date: '2024-02-28' }),
            meal('midnight', { kind: '夜宵', food: '小米粥', time: '00:30' }),
        ];
        const summary = summarizeMealMonth(monthlyRows(entries, '2024-02', '', through));
        expect(summary).toMatchObject({
            days: 2, total: 8, cups: 5, latest: { id: 'midnight', date: '2024-02-29' },
            favoriteTea: { sample: { id: 'more' }, count: 3 },
            favoriteMeal: { sample: { id: 'meal1' }, count: 2 },
        });
        const teaOnly = summarizeMealMonth([meal('a', { charId: 'a', kind: '饮品', food: '珍珠奶茶' })]);
        expect(teaOnly).toMatchObject({ cups: 1, favoriteMeal: undefined, latest: undefined });
    });

    it('水果篮只统计标为水果的记录，同款可追溯到最近一笔，轻食计入正餐', () => {
        const entries = [
            meal('first', { kind: '水果', food: '水果捞' }),
            meal('light', { kind: '轻食', food: '金枪鱼沙拉', time: '12:00' }),
            meal('melon', { kind: '水果', food: '西瓜', time: '13:00' }),
            meal('last', { kind: '水果', food: '水果 捞', time: '15:00' }),
            meal('dessert', { kind: '甜品', food: '水果捞', time: '17:00' }),
            meal('snack', { kind: '零食', food: '水果捞', time: '20:00' }),
        ];
        expect(summarizeMealMonth(monthlyRows(entries, '2024-02', '', through))).toMatchObject({
            total: 6, fruitCount: 3, favoriteFruit: { count: 2, sample: { id: 'last' } },
            favoriteMeal: { count: 1, sample: { id: 'light' } }, latest: { id: 'light' },
        });
    });

    it('只匹配同一天同款，忽略空格和全角，去重并保留双方最近一笔', () => {
        const entries = [
            meal('old', { food: 'Matcha' }), meal('new', { time: '20:00', food: 'Ｍatcha' }),
            meal('a1', { charId: 'a', food: ' Matcha ' }), meal('a2', { charId: 'a', food: 'matcha', time: '12:00' }),
            meal('a3', { charId: 'a', date: '2024-02-28' }), meal('notToday'),
            meal('different', { charId: 'a', food: '鲜肉小馄饨' }),
        ];
        expect(matchMealDays(monthlyRows(entries, '2024-02', '', through),
            monthlyRows(entries, '2024-02', 'a', through))).toMatchObject([{ mine: { id: 'new' }, theirs: { id: 'a2' } }]);
    });

    it('可以换月份、换主人、切换同款对象和打开两方明细，无需请求服务', async () => {
        const host = document.createElement('div');
        const root = createRoot(host);
        const onMonth = vi.fn(), onOwner = vi.fn(), onOpen = vi.fn(), request = vi.fn();
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        vi.stubGlobal('fetch', request);
        const props = {
            entries: [
                meal('me'), meal('them', { charId: 'b', time: '11:00' }),
                meal('fruit', { charId: 'b', kind: '水果', food: '桃子', time: '14:00' }),
            ],
            month: '2024-02', owner: '', onMonth, onOwner, onOpen,
            characters: [character('a', 'Asia/Tokyo'), character('b', 'Europe/London')],
        };
        const click = (selector: string) => act(async () => { host.querySelector<HTMLButtonElement>(selector)!.click(); });
        const choose = (label: string) => act(async () => {
            const select = host.querySelector<HTMLSelectElement>('select[aria-label="' + label + '"]')!;
            select.value = 'b';
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        try {
            await act(async () => { root.render(React.createElement(MealMonthly, props)); });
            expect(host.textContent).toContain('还没有吃到同款');
            expect(host.querySelector('.food-story-basket')?.textContent).toContain('小羊在等第一颗水果');
            expect(host.querySelector('.food-story-basket button')).toBeNull();
            await click('[aria-label="上个月"]');
            expect(onMonth).toHaveBeenCalledWith('2024-01');
            await choose('对照哪位角色的餐桌');
            expect(host.querySelector('article')?.textContent).toContain('小馄饨');
            await click('article button:first-child');
            await click('article button:last-child');
            expect(onOpen.mock.calls).toEqual([['me'], ['them']]);
            await choose('查看谁的月度食记');
            expect(onOwner).toHaveBeenCalledWith('b');
            await act(async () => { root.render(React.createElement(MealMonthly, { ...props, owner: 'b' })); });
            expect(host.querySelector('[aria-label="对照哪位角色的餐桌"]')).toBeNull();
            await click('button.food-story-line');
            expect(onOpen).toHaveBeenLastCalledWith('them');
            expect(host.querySelector('.food-story-basket')?.textContent).toContain('吃了 1 次水果，最爱 桃子');
            await click('.food-story-basket button');
            expect(onOpen).toHaveBeenLastCalledWith('fruit');
            expect(request).not.toHaveBeenCalled();
        } finally {
            await act(async () => root.unmount());
            vi.unstubAllGlobals();
        }
    });
});
