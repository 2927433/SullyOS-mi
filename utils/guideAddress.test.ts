// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Prefs } from '../components/guidebook/Setup';
import { Book, Challenge } from '../components/guidebook/Play';
import { getGuideAddress, GUIDE_ADDRESS_LIMIT, readGuideAddress, setGuideAddress } from './guideAddress';
import { newGame, openGame, resolveRound } from './guideGame';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
});

const people = ['甲', '乙'].map(id => ({ id, name: id, avatar: '', description: '', systemPrompt: '', memories: [] }));
const noop = () => {};
const game = newGame(['甲'], 'reverse', -67, 3, '');
const turn = { scene: '下雨了', options: [
    { text: '等人', affinity: -5, rated: true },
    { text: '淋雨', affinity: 5 },
    { text: '撑伞', affinity: 15 },
] };

describe('攻略本 · 角色专属称呼', () => {
    it('区分角色，留空可清除，拒绝多行或超长值', () => {
        setGuideAddress('甲', ' 猫猫 ');
        setGuideAddress('乙', '阿梨');
        expect(getGuideAddress('甲')).toBe('猫猫');
        expect(() => setGuideAddress('', '小熊')).toThrow();
        expect(() => setGuideAddress('甲', 'a\nb')).toThrow();
        expect(() => setGuideAddress('甲', '茶'.repeat(GUIDE_ADDRESS_LIMIT + 1))).toThrow();
        expect(getGuideAddress('甲')).toBe('猫猫');
        setGuideAddress('甲', ' ');
        expect(getGuideAddress('甲')).toBe('');
        expect(getGuideAddress('乙')).toBe('阿梨');
    });

    it('读失败和格式错误均跳过注入，不改原值', () => {
        setGuideAddress('甲', '小熊');
        const read = vi.spyOn(Storage.prototype, 'getItem');
        read.mockReturnValueOnce('原\n文');
        expect(readGuideAddress('甲').warning).toMatch(/格式/);
        read.mockImplementationOnce(() => { throw new Error(); });
        expect(getGuideAddress('甲')).toBe('');
        expect(getGuideAddress('甲')).toBe('小熊');
    });

    it('显式保存，写失败可重试，切换角色不沿用上个输入框', () => {
        const host = document.createElement('div');
        const root = createRoot(host);
        const show = (index: number) => act(() => root.render(createElement(Prefs, {
            people, person: people[index], choose: noop, apiId: '', presets: [], issue: '',
            changeApi: noop, preset: noop, refresh: noop, error: noop,
        })));
        try {
            show(0);
            const input = host.querySelector('input')!;
            act(() => {
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '小草莓');
                input.dispatchEvent(new Event('input', { bubbles: true }));
            });
            expect(getGuideAddress('甲')).toBe('');
            const save = () => act(() => host.querySelector('form')!.requestSubmit());
            vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error(); });
            save();
            expect(host.textContent).toContain('称呼未保存');
            expect(input.value).toBe('小草莓');
            save();
            expect(getGuideAddress('甲')).toBe('小草莓');
            show(1);
            expect(host.querySelector('input')!.value).toBe('');
            expect(getGuideAddress('乙')).toBe('');
        } finally { act(() => root.unmount()); }
    });
});

it('攻略本 · 回合内直接展示内心 OS 和正确分支，兼容旧版多行回复', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
        act(() => root.render(createElement(Challenge, {
            g: game, turn, select: noop, edit: noop, direction: '', submit: noop, assist: noop, end: noop,
        })));
        expect(host.textContent).toContain('本轮选项分值保密');
        expect(Array.from(host.querySelectorAll('.gb-option small'), n => n.textContent)).toEqual(['你打的分', '预填', '预填']);
        const intro = openGame(game, {
            segments: [
                { speaker: 'gm', text: '雨落下来。' }, { speaker: 'char', text: '等等！' },
                { speaker: 'gm', text: '你抬起头。' }, { speaker: 'char', text: '我有伞。' },
            ],
            turn: { scene: turn.scene, options: turn.options.map(o => o.text) },
        });
        act(() => root.render(createElement(Book, { game: intro, people, edit: noop })));
        expect(Array.from(host.querySelectorAll('.gb-intro p'), n => n.textContent))
            .toEqual(['雨落下来。', '甲等等！', '你抬起头。', '甲我有伞。']);
        const played = resolveRound(intro, turn, undefined, {
            choice: 'A', thought: '等一等', line: '再等一会', hit: '猜对啦', miss: '猜错啦', observation: '想一起走',
        });
        act(() => root.render(createElement(Book, { game: played, people, edit: noop })));
        expect(host.querySelector('.gb-thought')?.textContent).toContain('等一等');
        expect(host.querySelector('.gb-reveal')?.textContent).toContain('猜错啦');
        expect(host.textContent?.split('猜错啦')).toHaveLength(2);
        expect(host.textContent).not.toContain('猜对啦');
        expect(host.querySelector('.gb-round')?.textContent).toContain('想一起走');
        expect(host.querySelector('.gb-round details')?.textContent).not.toContain('想一起走');
        const legacy = { ...played, rounds: [{ ...played.rounds[0], picks: undefined, charReaction: '第一句\n第二句' }] };
        act(() => root.render(createElement(Book, { game: legacy, people, edit: noop })));
        expect(host.querySelector('.gb-answer')?.textContent).toContain('第一句\n第二句');
    } finally { act(() => root.unmount()); }
});
