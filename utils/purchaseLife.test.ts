import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, Message } from '../types';
import * as contextRange from './chatContextRange';
import * as meals from './meals';
import { MemoryNodeDB } from './memoryPalace/db';
import type { MemoryNode } from './memoryPalace/types';
import { buildPurchaseApprovalContext, evaluatePurchaseApproval } from './purchaseApproval';
import { purchaseLife } from './purchaseLife';

const api = { baseUrl: 'https://review.invalid/v1/', apiKey: 'independent', model: 'review' };
const user = { name: '小米', avatar: '', bio: '喜欢手作' };
const character = (id: string): CharacterProfile => ({
    id, name: '角色' + id, avatar: '', description: '设定' + id, systemPrompt: '口吻' + id,
    memories: [
        { id: 'open', date: '2026-12-20', summary: '一起买了奶茶' + id },
        { id: 'closed', date: '2026-11-20', summary: '已关闭的奶茶' },
    ],
    refinedMemories: { '2026-11': '月度预算' + id + '。无关天气。' },
    activeMemoryMonths: ['2026-12'], memoryPalaceEnabled: true, memoryPalaceInjection: '缓存旧召回',
});
const args = { api, user, item: '奶茶', price: 16, reason: '喜欢这个味道' };
const now = new Date(2026, 11, 29, 13, 30);
const meal: meals.Meal = { id: 'm', date: '2026-12-29', time: '12:32', kind: '饮品', food: '乌龙奶茶' };
const node = (charId: string, content: string, fields: Partial<MemoryNode> = {}) =>
    ({ charId, content, embedded: true, ...fields } as MemoryNode);
const modelReply = () => Response.json({ choices: [{ message: {
    content: JSON.stringify({ decision: 'approve', score: 75, comment: '好呀。' }),
} }] });

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('买吗 · 每位审批人单独了解申请', () => {
    it('isolates the two local contexts, sends one request each, and caps images at four', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(now);
        const defaults = meals.getMealPreferences('a');
        vi.spyOn(meals, 'getMealPreferences').mockImplementation(id => ({ ...defaults, visible: id === 'a' }));
        const read = vi.spyOn(meals, 'readMealWindows').mockResolvedValue([meal]);
        const palace = vi.spyOn(MemoryNodeDB, 'getByCharId').mockImplementation(async id => [
            node(id, '记得奶茶' + id), node('other', '外人奶茶'), node(id, '群聊奶茶', { groupId: 'group' }),
            node(id, '归档奶茶', { archived: true }), node(id, '天气好'),
        ]);
        const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => modelReply());
        for (const id of ['a', 'b']) {
            const reviewer = Object.freeze(character(id));
            await expect(evaluatePurchaseApproval({
                ...args, character: reviewer, images: ['1', '2', '3', '4', '5'],
            })).resolves.toMatchObject({ decision: 'approve', comment: '好呀。' });
        }
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(palace.mock.calls).toEqual([['a'], ['b']]);
        expect(read).toHaveBeenCalledTimes(1);
        fetch.mock.calls.forEach(([url, init], index) => {
            expect(url).toBe('https://review.invalid/v1/chat/completions');
            const { model, messages } = JSON.parse(String(init!.body));
            expect(model).toBe(api.model);
            const [prompt, ...images] = messages[1].content;
            expect(images).toHaveLength(4);
            const [mine, other] = index ? ['b', 'a'] : ['a', 'b'];
            for (const label of ['角色', '口吻', '月度预算', '一起买了奶茶', '记得奶茶']) {
                expect(prompt.text).toContain(label + mine);
                expect(prompt.text).not.toContain(label + other);
            }
            expect(prompt.text).toContain('小米 喜欢手作');
            expect(prompt.text.includes('乌龙奶茶')).toBe(index === 0);
            expect(prompt.text).not.toMatch(/缓存旧召回|天气|已关闭|群聊|归档|外人/);
        });
    });

    it('skips disabled palace and unrelated meal reads even if the reason mentions food', async () => {
        const c = { ...character('a'), memoryPalaceEnabled: false };
        const palace = vi.spyOn(MemoryNodeDB, 'getByCharId');
        const read = vi.spyOn(meals, 'readMealWindows');
        const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => modelReply());
        await evaluatePurchaseApproval({ ...args, character: c, item: '奶茶色耳机', reason: '喝奶茶时听歌' });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(palace).not.toHaveBeenCalled();
        expect(read).not.toHaveBeenCalled();
        expect(buildPurchaseApprovalContext(c, user)).not.toContain('缓存旧召回');
    });

    it('selects only the applicant’s dated, relevant meals and in-range private chat', async () => {
        const c = { ...character('a'), memoryPalaceEnabled: false };
        vi.spyOn(meals, 'readMealWindows').mockResolvedValue([
            { ...meal, food: '芒果水果捞', kind: '零食', note: '备注', photo: '图片' },
            { ...meal, food: '昨天水果捞', date: '2026-12-28' },
            { ...meal, food: '稍后水果捞', time: '13:31' },
            { ...meal, food: '太早水果捞', date: '2026-12-22' },
            { ...meal, food: '他人水果捞', charId: 'b' },
            { ...meal, food: '角色水果捞', charId: 'a' }, meal,
        ]);
        vi.spyOn(contextRange, 'loadCharacterContextMessageIds').mockResolvedValue(new Set([2, 3, 4]));
        const msg = { id: 1, charId: 'a', type: 'text', role: 'user', timestamp: now.getTime(), content: '旧消息' } as Message;
        const { meals: hint, chat } = await purchaseLife(c, '水果捞', [
            msg, { ...msg, id: 2, charId: 'b' }, { ...msg, id: 3, groupId: 'g' }, { ...msg, id: 4, content: '刚聊的' },
        ], now);
        expect(hint).toBe('12-29 12:32 芒果水果捞；12-28 12:32 昨天水果捞');
        expect(chat).toBe('对方：刚聊的');
    });

    it('recognizes drink sizes and toppings but does not look up accessories or unrelated goods', async () => {
        const c = { ...character('a'), memoryPalaceEnabled: false };
        const read = vi.spyOn(meals, 'readMealWindows').mockResolvedValue([meal]);
        for (const item of ['玻璃柜', '咖啡机', '咖啡杯', '水果刀', '蛋糕模具', '奶茶色外套']) {
            expect((await purchaseLife(c, item, [], now)).meals).toBe('');
        }
        expect(read).not.toHaveBeenCalled();
        expect((await purchaseLife(c, '珍珠奶茶（大杯，三分糖，去冰）', [], now)).meals).toContain('乌龙奶茶');
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('never retries failures, uses no fallback model and ignores broken optional stores', async () => {
        vi.spyOn(MemoryNodeDB, 'getByCharId').mockRejectedValue(new Error('offline'));
        vi.spyOn(meals, 'readMealWindows').mockRejectedValue(new Error('offline'));
        const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ error: 'error' }, { status: 503 }));
        await expect(evaluatePurchaseApproval({ ...args, character: character('a') })).rejects.toThrow();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(String(fetch.mock.calls[0][1]?.body)).not.toContain('缓存旧召回');
    });
});
