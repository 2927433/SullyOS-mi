import { describe, expect, it, vi } from 'vitest';
import type { GameAtmosphere } from '../types';
import { actionDetails, attributeNames, attributePoints, formatRoll, readAction, rollAction } from './trpgDice';

const ink = { atmosphere: 'ink' as const, attributes: [2, 3, 1] };
const face = (n: number) => () => (n - .5) / 20;

describe('属性与行动卡', () => {
    it('每种场景有三项属性，旧档有默认分配，额外点数或恶意值不能改判定', () => {
        const scenes: GameAtmosphere[] = ['daily','shade','love','cyber','fantasy','case','ink'];
        for (const a of scenes) expect(new Set(attributeNames(a)).size).toBe(3);
        expect(attributeNames('love')).toEqual(['魅力','共情','勇气']);
        expect(attributeNames()).toEqual(['体质','感知','敏捷']);
        for (const p of [undefined, [], [3,3,3], [3,2,1,1000], [1,2,NaN]]) {
            expect(attributePoints(p)).toEqual([2,3,1]);
        }
        expect(attributePoints([1,3,2])).toEqual([1,3,2]);
    });

    it('旧存档中写在标签里的属性能映射至本局，长行动也保留全文', () => {
        const label = '借细索在雪中设伏，等追兵走进松林后再绕回客栈。';
        expect(actionDetails({ label:'【敏捷/陷阱】' + label, type:'chaotic' },0,'ink'))
            .toEqual({label, skill:'陷阱', attribute:2});
        expect(actionDetails({ label:'查看', type:'neutral' },1,'case'))
            .toEqual({label:'查看', skill:'稳妥', attribute:1});
        expect(readAction('【体质／抗寒】护火种')).toMatchObject({label:'护火种', skill:'抗寒', attribute:0});
    });

    it('只收合法的属性和短标签，忽略模型提供的数值和额外字段', () => {
        expect(readAction({label:'看', attribute:'洞察', skill:'搜查', type:'chaotic', bonus:12, total:99},'ink'))
            .toEqual({label:'看', attribute:1, skill:'搜查', type:'chaotic'});
        expect(readAction({label:'看', attribute:88, skill:'主持人密封底稿', type:'unknown'}))
            .toEqual({label:'看', type:'neutral'});
        expect(readAction({label:'   '})).toBeUndefined();
    });
});

describe('本地 D20', () => {
    it('同骰面使用不同的加值，可改变成败等级', () => {
        const weak = rollAction(ink,2,face(6))!;
        const strong = rollAction(ink,1,face(6))!;
        expect(weak.success).toBe(false);
        expect(strong.success).toBe(true);
        expect(formatRoll(weak)).toBe('D20 6 + 轻功 1 = 7 · 失败');
        expect(formatRoll(strong)).toBe('D20 6 + 洞察 3 = 9 · 勉强成功');
        expect(formatRoll(rollAction(ink,1,face(12))!)).toBe('D20 12 + 洞察 3 = 15 · 成功');
    });

    it('只有骰面本身为1或20才触发大失败或大成功', () => {
        for (const [n, verdict] of [[1,'大失败'],[17,'成功'],[19,'成功'],[20,'大成功']] as const) {
            const d = rollAction(ink,1,face(n))!;
            expect(d).toMatchObject({result:n, total:n+3, bonus:3, check:'洞察'});
            expect(formatRoll(d).split(' · ').at(-1)).toBe(verdict);
        }
    });

    it('自由输入可不加属性，禁用骰子不消耗随机数，旧骰面按原规则显示', () => {
        const random = vi.fn(face(7));
        expect(rollAction({...ink,diceDisabled:true},1,random)).toBeUndefined();
        expect(random).not.toHaveBeenCalled();
        expect(formatRoll(rollAction(ink,undefined,random)!)).toBe('D20 7 · 失败');
        expect(random).toHaveBeenCalledTimes(1);
        expect(rollAction(ink,-1,face(8))).toMatchObject({total:8,bonus:0});
        expect(formatRoll({result:20,max:20})).toBe('D20 20 · 大成功');
    });
});
