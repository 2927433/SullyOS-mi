// @vitest-environment jsdom
import React, { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BankShopState, BankTransaction, CharacterProfile, SavingsGoal } from '../types';
import PresetApp from '../apps/PresetApp';
import { DB } from './db';
import { MemoryNodeDB } from './memoryPalace/db';
import type { MemoryNode } from './memoryPalace/types';
import {
    openBankPresets, requestBankAnalysis, requestBankGoal, requestBankMonth, requestBankReview,
    requestBankVisit, type BankAiOptions,
} from './bankAi';
import {
    consumeBankPresetTarget, deletePromptPreset, exportPromptPresets, importPromptPresets, listPromptPresets,
    savePromptPreset,
} from './presetStore';
import { buildEnabledPresetBlockSync } from './promptPresetBridge';
import { PURCHASE_APPROVAL_STORAGE_KEY } from './purchaseApproval';

const opts: BankAiOptions = {
    user: { name: '小时', bio: '小时的人设', avatar: '' }, apiPresetId: 'bank',
    apiPresets: [
        { id: 'chat', name: '其他', config: { model: 'chat', baseUrl: 'https://chat.invalid', apiKey: 'chat' } },
        { id: 'bank', name: '喵喵', config: { model: ' pig ', baseUrl: ' https://pig.invalid/v1/chat/completions/ ', apiKey: ' Bearer token ', stream: true } },
    ],
};
const a: CharacterProfile = {
    id: 'a', name: '晓风', avatar: 'avatar-a', description: '', systemPrompt: '晓风的人设',
    memories: [], refinedMemories: { '2026-09': '很爱这件外套。' },
    memoryPalaceEnabled: true, memoryPalaceInjection: '不复用缓存', roomPlatesInjection: '过期门牌',
    mountedWorldbooks: [{ id: 'm', title: '港口', content: '{{char}}的雨衣', constant: false, key: ['外套'] }],
};
const b: CharacterProfile = { ...a, id: 'b', name: '早雨', memoryPalaceEnabled: false };
const tx: BankTransaction = { id: 'coat', dateStr: '2026-10-18', timestamp: 10, amount: 459, category: '购物', note: '外套', source: 'purchase', sourceId: 'receipt-id' };
const secret: BankTransaction = {
    ...tx, id: 'hidden', amount: 1234, note: '隐藏奶茶', hiddenFrom: ['a'],
    review: { charId: 'b', text: '保密评论' },
};
const income: BankTransaction = { ...tx, id: 'income', note: '一次兼职', amount: 888, source: undefined, kind: 'income' };
const shop = {
    shopName: '第七杯', guestbook: [
        { isChar: true, charId: 'b', content: '别人的来访' }, { isChar: true, charId: 'a', content: '上次点了茶' },
    ],
} as BankShopState;
const goal: SavingsGoal = {
    id: 'g', name: '旅行', currentAmount: 150, targetAmount: 300, buddyId: a.id, isCompleted: false, icon: '',
    notes: { '25': { charId: 'b', text: '别人留过的话' } },
};

const os = { characters: [a, b], activeCharacterId: a.id, addToast: vi.fn(), closeApp: vi.fn() };
vi.mock('../context/OSContext', () => ({ useOS: () => os }));

const output = (value: unknown) => Response.json({
    choices: [{ message: { content: JSON.stringify(value), reasoning_content: '{"text":"不显示推理"}' } }],
});
const body = (i = 0) => JSON.parse(String(vi.mocked(fetch).mock.calls[i][1]?.body));
const prompt = (i = 0) => body(i).messages.map((m: { content: string }) => m.content).join('\n');
const facts = (i = 0) => JSON.parse(body(i).messages.find((m: { role: string }) => m.role === 'user').content);

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.spyOn(DB, 'getAllTransactions').mockResolvedValue([tx, secret, income]);
    vi.spyOn(DB, 'getAssetRaw').mockImplementation(async key => key === PURCHASE_APPROVAL_STORAGE_KEY ? {
        version: 1, items: [{
            id: tx.sourceId, createdAt: 1, outcome: 'bought', item: tx.note, price: 699,
            reason: '不展开展示', reviews: [
                { characterId: 'a', status: 'done', result: { decision: 'conditional', comment: '等换季' } },
                { characterId: 'b', status: 'done', result: { decision: 'reject', comment: '另一份意见' } },
            ],
        }],
    } : null);
    vi.spyOn(MemoryNodeDB, 'getByCharId').mockResolvedValue([
        { charId: 'a', content: '外套掉了颗扣子', embedded: true },
        { charId: 'a', content: '外套已归档', embedded: true, archived: true },
        { charId: 'a', groupId: 'g', content: '群里外套', embedded: true },
        { charId: 'b', content: '别人外套', embedded: true },
    ] as MemoryNode[]);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => output({ text: 'You waited!', translation: '你等到啦！' }));
});
afterEach(async () => {
    for (const p of await listPromptPresets()) await deletePromptPreset(p.id);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
});

describe('存钱罐只使用指定方案', () => {
    it('缺少方案、失效模型、无效地址或空密钥不发送、不回退', async () => {
        for (const apiPresetId of ['', 'removed']) {
            await expect(requestBankVisit({ ...opts, apiPresetId }, a, shop)).rejects.toThrow('独立 API');
        }
        for (const change of [{ model: ' ' }, { apiKey: 'Bearer ' }, { baseUrl: 'ftp://wrong.invalid' }]) {
            const api = opts.apiPresets[1];
            const apiPresets = [{ ...api, config: { ...api.config, ...change } }];
            await expect(requestBankAnalysis({ ...opts, apiPresets }, [tx])).rejects.toThrow();
        }
        expect(fetch).not.toHaveBeenCalled();
    });

    it('叠加存钱罐全局与对应角色的文风、挂载世界书与本地回忆，不带其他审批意见，一次返回原文和翻译', async () => {
        await savePromptPreset({ modules: ['bank'], text: '少用排比', enabled: true });
        await savePromptPreset({ modules: ['bank'], text: '{{char}}写给{{ user }}', scope: 'character', characterId: a.id, enabled: true });
        await savePromptPreset({ modules: ['bank'], text: '另一人的文风', scope: 'character', characterId: b.id, enabled: true });
        await savePromptPreset({ modules: ['chat'], text: '私聊文风', enabled: true });
        const saved = await exportPromptPresets();
        for (const p of saved.presets) await deletePromptPreset(p.id);
        await importPromptPresets(saved);
        expect(buildEnabledPresetBlockSync('chat', a.id)).toBe('\n\n### 用户预设\n私聊文风');
        expect(await requestBankReview(opts, a, tx, [tx, secret])).toEqual({ charId: 'a', text: 'You waited!', translation: '你等到啦！' });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith('https://pig.invalid/v1/chat/completions', expect.objectContaining({
            headers: expect.objectContaining({ Authorization: 'Bearer token' }),
        }));
        expect(body()).toMatchObject({ stream: false, model: 'pig' });
        for (const s of ['少用排比\n\n晓风写给小时', '晓风的雨衣', '很爱这件外套', '外套掉了颗扣子', '等换季', '699', '459', '晓风的人设', '小时的人设']) {
            expect(prompt()).toContain(s);
        }
        expect(prompt()).not.toMatch(/另一人|私聊文风|另一份意见|不展开展示|已归档|群里外套|别人外套|不复用缓存|过期门牌|隐藏奶茶|保密评论|receipt-id/);
        await requestBankReview(opts, { ...b, id: 'stranger' }, tx, [tx]);
        expect(prompt(1)).not.toMatch(/等换季|699|另一份意见|另一人|隐藏奶茶|保密评论/);
    });

    it('并发拦截、无译文和网络错误都不二次请求', async () => {
        vi.mocked(fetch).mockResolvedValueOnce(output({ text: 'おめでとう！' }));
        const results = await Promise.allSettled([requestBankVisit(opts, a, shop), requestBankVisit(opts, b, shop)]);
        expect(results.map(r => r.status)).toEqual(['rejected', 'rejected']);
        expect(fetch).toHaveBeenCalledTimes(1);
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({}, { status: 503 }));
        await expect(requestBankGoal(opts, a, goal)).rejects.toThrow();
        expect(fetch).toHaveBeenCalledTimes(2);
        vi.mocked(fetch).mockResolvedValueOnce(output(undefined));
        await expect(requestBankAnalysis(opts, [tx])).rejects.toThrow();
        expect(fetch).toHaveBeenCalledTimes(3);
    });
});

describe('账单可见范围与其他玩法', () => {
    it('发送前检查旧快照、隐藏、删除和已有评价，空月不开请求', async () => {
        const stale = { ...secret, hiddenFrom: [] };
        await expect(requestBankReview(opts, a, stale, [stale])).rejects.toThrow();
        await expect(requestBankReview(opts, a, secret, [secret])).rejects.toThrow();
        await expect(requestBankMonth(opts, a, '2026-10', [stale])).rejects.toThrow();
        await expect(requestBankReview(opts, a, { ...tx, id: 'deleted' }, [tx])).rejects.toThrow();
        vi.mocked(DB.getAllTransactions).mockResolvedValueOnce([{ ...tx, review: { charId: 'a', text: '已回复' } }]);
        await expect(requestBankReview(opts, a, tx, [tx])).rejects.toThrow();
        expect(fetch).not.toHaveBeenCalled();
    });

    it('检索回忆期间改了可见范围会中止；同名消费只计当月可见且非未来的支出', async () => {
        vi.mocked(MemoryNodeDB.getByCharId).mockImplementationOnce(async () => {
            vi.mocked(DB.getAllTransactions).mockResolvedValueOnce([{ ...tx, hiddenFrom: ['a'] }]);
            return [];
        });
        await expect(requestBankReview(opts, a, tx, [tx])).rejects.toThrow('变化');
        expect(fetch).not.toHaveBeenCalled();
        const rows = [
            tx, { ...tx, id: 'first', timestamp: 1 },
            { ...tx, id: 'future', timestamp: 11 }, { ...tx, id: 'hidden', timestamp: 1, hiddenFrom: ['a'] },
            { ...tx, id: 'prior-month', dateStr: '2026-09-05' }, { ...income, note: tx.note },
        ];
        vi.mocked(DB.getAllTransactions).mockResolvedValue(rows);
        await requestBankReview(opts, a, tx, rows);
        expect(facts().本月截至这笔的同名支出笔数).toBe(2);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('先按角色过滤整月收支，再计算奶茶、分类和最常买的项目。对其他人可见。收入可单独点评', async () => {
        const hiddenIncome = { ...income, id: 'cash', hiddenFrom: ['a'], amount: 3000 };
        const rows = [tx, secret, income, hiddenIncome, { ...secret, id: 'another-month', dateStr: '2026-11-01' }];
        vi.mocked(DB.getAllTransactions).mockResolvedValue(rows);
        await requestBankMonth(opts, a, '2026-10', rows);
        expect(facts()).toMatchObject({ 支出: 459, 支出笔数: 1, 收入: 888, 奶茶: 0 });
        expect(prompt()).not.toMatch(/隐藏奶茶|保密评论|1234|3000|receipt-id/);
        await requestBankMonth(opts, b, '2026-10', rows);
        expect(facts(1)).toMatchObject({ 支出: 1693, 支出笔数: 2, 收入: 3888, 奶茶: 1234 });
        expect(prompt(1)).not.toMatch(/保密评论|hiddenFrom|receipt-id/);
        await requestBankReview(opts, a, income, rows);
        expect(facts(2)).toMatchObject({ 收入: 888 });
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it('只有指定对象能写心愿，来访只保留本人旧留言，陌生客人不能指定角色身份', async () => {
        await expect(requestBankGoal(opts, b, goal)).rejects.toThrow();
        await requestBankGoal(opts, a, goal);
        expect(facts()).toMatchObject({ 百分比: 50, 已存: 150 });
        expect(prompt()).not.toContain('别人留过的话');
        vi.mocked(fetch).mockResolvedValueOnce(output({
            text: 'こんにちは', translation: '你好', guests: [
                { name: '路人甲', text: '喝到了' }, { name: '伪造', charId: 'b', text: '想冒名' },
            ],
        }));
        const entries = await requestBankVisit(opts, { ...a, refinedMemories: { '2026-09': '工资不公开' } }, shop);
        expect(entries).toMatchObject([
            { charId: 'a', content: 'こんにちは', translation: '你好', isChar: true },
            { authorName: '路人甲', content: '喝到了', isChar: false },
        ]);
        expect(prompt(1)).toContain('上次点了茶');
        expect(prompt(1)).not.toMatch(/别人的来访|工资不公开/);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('独立分析只含本人汇总，无角色、意见、身份、凭据或私聊内容', async () => {
        vi.mocked(fetch).mockResolvedValueOnce(output({ summary: '两笔支出。' }));
        await expect(requestBankAnalysis(opts, [tx, secret])).resolves.toBe('两笔支出。');
        expect(prompt()).not.toMatch(/晓风|小时|隐藏奶茶|保密评论|receipt-id|token/);
        expect(facts()).toMatchObject({ 支出: 1693 });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(MemoryNodeDB.getByCharId).not.toHaveBeenCalled();
    });

    it('从存钱罐进入预设，只选中当前角色与存钱罐模块', async () => {
        const host = document.createElement('div');
        const root = createRoot(host);
        openBankPresets(b.id);
        try {
            await act(async () => root.render(React.createElement(StrictMode, null, React.createElement(PresetApp))));
            await act(async () => { await listPromptPresets(); });
            expect(consumeBankPresetTarget()).toBeUndefined();
            expect(host.querySelector('select')?.value).toBe(b.id);
            expect(os.activeCharacterId).toBe(a.id);
            expect([...host.querySelectorAll('input:checked')].map(el => el.parentElement?.textContent)).toEqual(['🐱 存钱罐']);
        } finally { await act(async () => root.unmount()); }
    });
});
