// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BankFullState, CharacterProfile, SavingsGoal } from '../types';
import { PigBook } from '../components/bank/PigBook';
import { PigWishes } from '../components/bank/PigWishes';
import { getLocalDateKey } from './localDate';

vi.mock('./purchaseApproval', () => ({ listPurchaseApprovals: async () => [], reviewsOf: () => [] }));
vi.mock('./shareExport', () => ({ shareOrDownloadFile: vi.fn() }));
vi.mock('../components/os/TokenImg', () => ({ default: () => null }));

const chars = [{ id:'a', name:'阿桃' }, { id:'b', name:'初夏' }] as CharacterProfile[];
let host: HTMLDivElement;
let root: Root;
const button = (name: string) => Array.from(host.querySelectorAll('button'))
    .find(b => b.textContent?.trim() === name || b.getAttribute('aria-label') === name);
const click = async (name: string) => act(async () => {
    const node = button(name);
    expect(node, '找不到按钮 ' + name).toBeDefined();
    node!.click();
});
const change = async (selector: string, value: string) => act(async () => {
    const field = host.querySelector(selector)!;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true}));
});

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
});

describe('账本与心愿', () => {
    it('仅点击后进行个人分析，按角色限制月末留言，不重复索取已有留言', async () => {
        const state = { config:{ currencySymbol:'¥' }, goals:[] } as unknown as BankFullState;
        const review = vi.fn(async () => {}), analyze = vi.fn(async () => '好喝的一杯');
        const dateStr = getLocalDateKey();
        const rows = [
            { id:'t', category:'饮品', amount:19, note:'茶', timestamp:Date.now(), dateStr, hiddenFrom:['a'] },
            { id:'s', category:'收入', amount:80, note:'工资', timestamp:Date.now(), dateStr, kind:'income' as const },
        ];
        const render = () => act(async () => root.render(React.createElement(PigBook, {
            state, transactions: rows, characters: chars, charId:'a', onEdit:vi.fn(), onMonthNote:review, onAnalyze:analyze,
        })));
        await render();
        expect(button('请 TA 写一封月末留言')).toBeUndefined();
        await click('按日查看');
        await click('按周查看');
        await click('按月查看');
        await change('select','b');
        expect(analyze).not.toHaveBeenCalled();
        expect(review).not.toHaveBeenCalled();
        await click('请 TA 写一封月末留言');
        const month = dateStr.slice(0,7);
        expect(review).toHaveBeenCalledWith(month, 'b');
        state.monthNotes = { [month + ':b']: { charId:'b', text:'see you', translation:'下个月见' } };
        await render();
        expect(host.textContent).toContain('下个月见');
        expect(button('请 TA 写一封月末留言')).toBeUndefined();
        await change('select','a');
        expect(host.textContent).not.toContain('下个月见');
        await click('消费分析');
        expect(analyze).toHaveBeenCalledTimes(1);
        expect(analyze).toHaveBeenCalledWith([rows[0]], expect.any(String));
        expect(host.textContent).toContain('好喝的一杯');
    });

    it('心愿创建、存取、修改、删除不触发留言，只有对应档位手动听一次', async () => {
        const note = vi.fn(async () => {});
        let goals: SavingsGoal[] = [];
        function Wishes() {
            const [values, setValues] = React.useState(goals);
            return React.createElement(PigWishes, { goals:values, characters:chars, onSave:async xs => { goals = xs; setValues(xs); },
                onNote:async (g,m) => {
                    await note();
                    setValues([{ ...g, notes:{ [m + ':a']:{ charId:'a', text:'慢慢来。' } } }]);
                }});
        }
        await act(async () => root.render(React.createElement(Wishes)));
        await click('新建心愿');
        await change('input[placeholder="日本旅行基金"]','周末野餐');
        await change('select','a');
        await change('input[inputmode=decimal]','100');
        await click('保存心愿');
        expect(goals[0]).toMatchObject({ name:'周末野餐', buddyId:'a', targetAmount:100 });
        await click('存入');
        await change('input[inputmode=decimal]', '25');
        await click('确认存入');
        expect(goals[0].currentAmount).toBe(25);
        expect(note).not.toHaveBeenCalled();
        await click('听听 TA 的话');
        expect(host.textContent).toContain('慢慢来。');
        expect(button('听听 TA 的话')).toBeUndefined();
        await click('取出');
        await click('全部取出 ¥25');
        await click('确认取出');
        expect(goals[0].currentAmount).toBe(0);
        await click('编辑心愿 · 周末野餐');
        await change('input[inputmode=decimal]','90');
        await click('保存心愿');
        expect(goals[0].targetAmount).toBe(90);
        await click('编辑心愿 · 周末野餐');
        await click('删除心愿');
        await click('确认删除');
        expect(goals).toHaveLength(0);
        expect(note).toHaveBeenCalledTimes(1);
    });
});
