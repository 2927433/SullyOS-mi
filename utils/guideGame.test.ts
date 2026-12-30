import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GuidebookSession as Game, GuideStyle, GuideTurn } from '../types';
import {
    castIds, closeGame, gameType, readableGame, isSolo, newGame, openGame, opening, parseTurn, priorFindings,
    resolveRound, rewind, setStudies, standings, studies, task, trophies,
} from './guideGame';
import { assistPrompt, endPrompt, roundPrompt, startPrompt } from './guidebookPrompts';

const names = ['小玉'];
const cast = ['jade', 'pine', 'cherry'];
const party = ['小玉', '小松', '小樱'];
const actions = ['讲道理', '抱一抱', '买水果捞'];
const question = { scene: '加班回来心情不好', options: actions };
const turn = (scores = [-19, 17, 43]): GuideTurn => ({
    scene: question.scene, options: actions.map((text, i) => ({ text, affinity: scores[i] })),
});
const game = (style: GuideStyle = 'reverse', score = 50) =>
    newGame(style === 'rivals' ? cast : ['jade'], style, score, 5, ' 雨夜 ');
const answer = (choice: string, seat = 1) =>
    ({ seat, choice, line: '给你', thought: '想逗你开心', hit: '猜对了', miss: '猜错了' });
const card = { title: '雨停了', verdict: '下次还来', insight: '爱吃水果', note: '明天试试芒果', highlights: ['抬头'] };

afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('攻略本 · 盲选与六种玩法', () => {
    it('保留交替开场的顺序和发言人，读回旧档的多段内容，不重复追加旧格式台词', () => {
        const segments = [
            { speaker: 'gm', text: '影院门口，雨停了。' },
            { speaker: 'char', text: '我怎么一上来就欠了六十七分？' },
            { speaker: 'gm', text: '你晃了晃空掉的爆米花桶。' },
            { speaker: 'char', text: '爆米花的钱我出！' },
        ];
        const g = openGame(game('reverse', -67), {
            segments, opening: '重复旁白', line: '重复台词', turn: question,
        });
        expect(opening(g)).toEqual(segments);
        expect(g.turn?.scene).toEqual(question.scene);
        expect(g.currentAffinity).toBe(-67);
        const longer = [...segments, ...segments];
        expect(opening({ ...g, playStyle: undefined, openingSequence: JSON.stringify(longer) })).toEqual(longer);
        expect(opening({ ...g, openingSequence: 'not-json' })).toEqual([]);
    });

    it('跳过不合法片段，限制新开场长度，多人局只接受公共旁白', () => {
        const segments = [null, { speaker: 'user', text: '替你发言' }, { speaker: 'char', text: {} },
            { role: 'char', content: '打岔' }, { speaker: 'gm', text: '雨'.repeat(1000) },
            ...Array.from({ length: 10 }, () => ({ speaker: 'gm', text: '风起' }))];
        const g = openGame(game(), { segments, turn: question });
        expect(opening(g)).toHaveLength(6);
        expect(opening(g)[0]).toEqual({ speaker: 'char', text: '打岔' });
        expect(opening(g)[1].text).toHaveLength(800);
        const group = openGame(game('rivals'), { segments, turn: question });
        expect(opening(group).every(s => s.speaker === 'gm')).toBe(true);
        const single = openGame(game('rivals'), { segments: [{ speaker: 'char', text: '单人台词' }], line: '单人台词', turn: question });
        expect(opening(single)).toEqual([{ speaker: 'gm', text: question.scene }]);
    });

    it('首题异常保留已收到的开场，只有首题时用场景开场，两者都无效才提示失败', () => {
        const segments = [{ speaker: 'gm', text: '屋檐下' }];
        for (const firstTurn of [undefined, {}, { scene: '雨夜', options: ['A', 'A', 'B'] }]) {
            const g = openGame(game(), { segments, turn: firstTurn });
            expect(g.turn).toBeUndefined();
            expect(opening(g)).toEqual(segments);
            expect(readableGame(g)).toBe(true);
        }
        expect(opening(openGame(game(), question))).toEqual([{ speaker: 'gm', text: question.scene }]);
        expect(() => openGame(game(), { segments: [{ speaker: 'char', text: ' ' }] })).toThrow();
    });

    it('开场和首题一起解析，AI 建议的分值不采用', () => {
        const g = openGame(game(), {
            opening: '雨刚停', line: '等我一下',
            turn: { scene: '等车', options: actions.map(text => ({ text, affinity: 999 })) },
        });
        expect(opening(g).map(x => x.text)).toEqual(['雨刚停', '等我一下']);
        expect(g.turn?.options.map(x => x.affinity).sort((a, b) => a - b)).toEqual([-5, 5, 15]);
        expect(() => parseTurn({ scene: '', options: actions }, g)).toThrow();
        expect(() => parseTurn({ ...question, options: ['a', ' a', 'b'] }, g)).toThrow();
        expect(() => parseTurn(null, g)).toThrow();
    });

    it.each(['reverse', 'first', 'duet', 'rivals'] as const)('%s 更改本地分值不改变任何出题或选择请求', style => {
        const a = { ...game(style), turn: turn() }, b = { ...a, turn: turn([372, -684, 913]) };
        const actors = style === 'rivals' ? party : names;
        const prompts = (s: typeof a) => [
            startPrompt(s, actors, []), assistPrompt(s, actors, '去湖边'),
            roundPrompt(s, actors, s.turn, undefined, '去湖边'),
        ];
        expect(prompts(a)).toEqual(prompts(b));
        const prompt = prompts(b)[2];
        expect(prompt).not.toMatch(/372|684|913/);
        for (const action of actions) expect(prompt).toContain(action);
    });

    it('用户亲手确认过的评分只在揭晓后交给复盘，随机分不视为偏好',()=>{
        const original=game(), t=turn();
        t.options[2].rated=true;
        const question=roundPrompt(original,names,t,undefined,'');
        expect(question).not.toContain('43');
        const g=resolveRound(original,t,undefined,answer('B'));
        expect(endPrompt(g,names,true)).toContain('"ratedByUser":[["买水果捞",43]]');
        expect(readableGame(g)).toBe(true);
        expect(readableGame({...g,participantIds:['pine']})).toBe(false);
        expect(readableGame({...g,turn:{scene:'x',options:[]}})).toBe(false);
    });

    it('反向攻略本地揭晓，只显示对应感言，下一回合才能看到已选分数', () => {
        const g = game();
        const first = resolveRound(g, turn(), undefined, { picks: [answer('b')], delta: 812, next: question });
        expect(first.currentAffinity).toBe(67);
        expect(first.rounds[0]).toMatchObject({ charChoice: 1, charReaction: '给你\n猜错了' });
        expect(first.rounds[0].picks?.[0].feedback).toBe('猜错了');
        expect(readableGame(first)).toBe(true);
        const damaged = structuredClone(first);
        Object.assign(damaged.rounds[0].picks![0], { feedback: {} });
        expect(readableGame(damaged)).toBe(false);
        expect(first.turn?.scene).toBe(question.scene);
        const next = roundPrompt(first, names, turn([71, 72, 73]), undefined, '');
        expect(next).toContain('17');
        expect(next).not.toMatch(/71|72|73/);
        expect(resolveRound(g, turn(), undefined, answer('C')).rounds[0].charReaction).toBe('给你\n猜对了');
        expect(g.rounds).toEqual([]);
    });

    it('兼容原版回合文案字段，忽略旧脚本建议的分数，保留本机盲选结果', () => {
        const g = resolveRound(game(), turn(), undefined, {
            gm_narration: '屋檐下', choice: 1, inner_thought: '会选拥抱吧', reaction: '抱一下',
            char_insight: '你要的是陪伴', exploration: '再来一次？', affinity: 666,
            next_options: { scenario: '回家', options: actions.map(text => ({ text, affinity: 666 })) },
        });
        expect(g.rounds[0]).toMatchObject({
            gmNarration: '屋檐下', charChoice: 1, charInnerThought: '会选拥抱吧', charReaction: '抱一下',
            charInsight: '你要的是陪伴', charExploration: '再来一次？', affinityAfter: 67,
        });
        expect(g.turn?.options.map(o => o.affinity).sort((a,b)=>a-b)).toEqual([-5, 5, 15]);
        expect(g.rounds[0].picks?.[0].feedback).toBeUndefined();
    });

    it('默契挑战对任一玩家答案发出相同请求，相同加十分，否则不加分', () => {
        const g = game('sync');
        expect(task(g)).toBe('both');
        const prompts = [0, 1, 2].map(i => roundPrompt(g, names, turn(), i, ''));
        expect(new Set(prompts).size).toBe(1);
        const results = [0, 1, 2].map(i => resolveRound(g, turn(), i, answer('B')));
        expect(results.map(s => s.currentAffinity)).toEqual([50, 60, 50]);
        expect(results.map(s => s.rounds[0].playerChoice)).toEqual([0, 1, 2]);
        expect(() => resolveRound(g, turn(), undefined, answer('B'))).toThrow();
    });

    it('双向攻略交替出题，角色上一轮已选定的偏好不随本轮请求发回，不能临时改答案', () => {
        const a = resolveRound(game('duet'), turn(), undefined, {
            ...answer('B'), next: { ...question, favorite: 'C' },
        });
        expect(task(a)).toBe('user');
        expect(a.turn?.favorite).toBe(2);
        const prompts = [0, 1, 2].map(favorite => {
            const t = { ...turn(), favorite };
            return roundPrompt({ ...a, turn: t }, names, t, 1, '');
        });
        expect(new Set(prompts).size).toBe(1);
        expect(prompts[0]).toContain('用户行动：抱一抱');
        const match = resolveRound(a, a.turn!, 2, answer('A'));
        expect(match.currentAffinity).toBe(82);
        expect(task(match)).toBe('char');
        expect(resolveRound(a, a.turn!, 1, answer('B')).currentAffinity).toBe(62);
        expect(() => parseTurn({ ...question, favorite: 'D' }, a)).toThrow();
        expect(rewind(match, 1)).toMatchObject({ turn: a.turn, currentAffinity: 67, rounds: a.rounds });
    });

    it('恋爱模拟器按用户实际选择推进，变动限于正负二十，拒绝无效分数', () => {
        const g = game('story');
        expect(roundPrompt(g, names, turn(), 2, '')).toContain('用户已选择：买水果捞');
        const play = (delta: unknown) => resolveRound(g, turn(), 2, { ...answer('A'), delta });
        expect(play(900).rounds[0]).toMatchObject({ charChoice: 2, playerChoice: 2, affinityAfter: 70 });
        expect(play(-900).currentAffinity).toBe(30);
        for (const invalid of [undefined, '10', Infinity]) expect(() => play(invalid)).toThrow();
    });

    it('平行初遇、修罗场不带入单人心得，普通单人开场可回顾', () => {
        const insights = ['上次送过苹果'];
        expect(startPrompt(game(), names, insights)).toContain(insights[0]);
        expect(startPrompt(game('first'), names, insights)).not.toContain(insights[0]);
        expect(startPrompt(game('rivals'), party, insights)).not.toContain(insights[0]);
        expect(startPrompt(game('reverse'),names,insights,'尝试芒果')).toContain('尝试芒果');
        expect(startPrompt(game('first'),names,insights,'尝试芒果')).not.toContain('尝试芒果');
        expect(startPrompt(game('rivals'),party,insights,'尝试芒果')).not.toContain('尝试芒果');
    });
});

describe('攻略本 · 修罗场独立计分', () => {
    it('限定 2–3 位不同参与者，拒绝重复、丢失或越界的座次', () => {
        for (const ids of [[], ['jade'], ['jade', ' '], ['jade', 'jade'], [...cast, 'fourth']]) {
            expect(() => newGame(ids, 'rivals', 50, 3, '')).toThrow();
        }
        expect(() => newGame(cast, 'reverse', 50, 3, '')).toThrow();
        const g = newGame(cast.slice(0, 2), 'rivals', 50, 3, '');
        for (const seats of [[1], [1, 1], [1, 3], [1, 2, 3]]) {
            expect(() => resolveRound(g, turn(), undefined, { picks: seats.map(i => answer('A', i)) })).toThrow();
        }
        expect(standings(g).map(x => x.points)).toEqual([50, 50]);
        expect(g.currentRound).toBe(0);
    });

    it('乱序回复按身份入账，下一回合按原座次展示，撤回会还原所有角色的分数', () => {
        const play = (g: Game) => resolveRound(g, turn(), undefined, {
            observation: '多余单人观察', ask: '多余单人追问',
            picks: [answer('C', 2), answer('B', 3), answer('A', 1)],
        });
        const first = play(game('rivals'));
        expect(first.rounds[0].charInsight).toBeUndefined();
        expect(first.rounds[0].charExploration).toBeUndefined();
        expect(first.rounds[0].picks?.map(p => p.charId)).toEqual(cast);
        expect(standings(first)).toEqual([
            { id: 'pine', points: 93 }, { id: 'cherry', points: 67 }, { id: 'jade', points: 31 },
        ]);
        expect(roundPrompt(first, party, turn(), undefined, '')).toContain('[31,93,67]');
        const second = play(first);
        expect(standings(second).map(p => p.points)).toEqual([136, 84, 12]);
        expect(standings(rewind(second, 1))).toEqual(standings(first));
        expect(endPrompt(first, party, true)).not.toMatch(/"note"|"insight"/);
        const ended = closeGame(first, card, true);
        expect(ended.ending).toBe('true');
        expect(ended.currentAffinity).toBe(31);
        expect(ended.endCard?.finalAffinity).toBe(93);
        expect(ended.research).toBeUndefined();
        expect(ended.endCard?.charNewInsight).toBeUndefined();
    });
});

describe('攻略本 · 私人复盘、存档与旧版兼容', () => {
    it('分别开关，读失败默认关闭，拒收未开启或空白的复盘，不另外发请求', () => {
        const network = vi.fn();
        vi.stubGlobal('fetch', network);
        const g = resolveRound(game(), turn(), undefined, answer('C'));
        expect(studies('jade')).toBe(false);
        setStudies('jade', true);
        expect(studies('jade')).toBe(true);
        expect(studies('pine')).toBe(false);
        expect(endPrompt(g, names, studies('jade'))).toContain('"note"');
        expect(closeGame(g, card, true).research).toBe(card.note);
        expect(closeGame(g, { ...card, note: '   ' }, true).research).toBeUndefined();
        setStudies('jade', false);
        expect(endPrompt(g, names, studies('jade'))).not.toContain('"note"');
        expect(closeGame(g, card, false).research).toBeUndefined();
        expect(network).not.toHaveBeenCalled();
        vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw Error('blocked'); });
        expect(studies('jade')).toBe(false);
    });

    it('异常答复不计分，只有附带的下一题出错时保留已完成回合', () => {
        const g = game();
        for (const response of [null, {}, answer('D'), answer('BAD'), { choice: 'C', line: ' ' }]) {
            expect(() => resolveRound(g, turn(), undefined, response)).toThrow();
        }
        expect(() => resolveRound(g, turn([0, NaN, 5]), undefined, answer('B'))).toThrow();
        expect(() => closeGame(g, card, false)).toThrow();
        const next = resolveRound(g, turn(), undefined, { ...answer('B'), next: { options: [] } });
        expect(next.turn).toBeUndefined();
        expect(next.currentRound).toBe(1);
        expect(next.currentAffinity).toBe(67);
        expect(() => closeGame(next, { title: '未完成' }, true)).toThrow();
        expect(next.status).toBe('playing');
    });

    it.each([[29, 'bad'], [30, 'normal'], [79, 'normal'], [80, 'true']] as const)(
        '本机按最终好感 %i 结算为 %s，归档后不能回退', (score, ending) => {
            const g = resolveRound(game(), turn([score - 50, 2, 3]), undefined, answer('A'));
            const saved = closeGame(g, { ...card, ending: 'wrong', finalAffinity: 1234 }, false);
            expect(saved).toMatchObject({ status: 'ended', ending, endCard: { finalAffinity: score } });
            expect(() => rewind(saved, 0)).toThrow();
            expect(() => closeGame(saved, card, true)).toThrow();
            expect(() => resolveRound(saved, turn(), undefined, answer('A'))).toThrow();
        },
    );

    it('旧手动存档没有 playStyle、participantIds、turn 或 picks，仍能继续、归档和复原', () => {
        const old: Game = {
            id: 'old', charId: 'jade', mode: 'manual', status: 'playing',
            initialAffinity: 30, currentAffinity: 47, maxRounds: 5, currentRound: 1, createdAt: 1, lastPlayedAt: 2,
            openingSequence: '[{"speaker":"gm","text":"小雨"}]',
            rounds: [{
                id: 'old-1', roundNumber: 1, scenario: question.scene, options: turn().options,
                gmNarration: '屋檐下', charInnerThought: '想陪她', charChoice: 1, charReaction: '抱一下',
                affinityBefore: 30, affinityAfter: 47, timestamp: 2,
            }],
        };
        expect(gameType(old.playStyle).id).toBe('reverse');
        expect(isSolo(old)).toBe(true);
        expect(castIds(old)).toEqual(['jade']);
        expect(standings(old)[0].points).toBe(47);
        expect(assistPrompt(old, names, '雨停')).toContain('抱一抱');
        expect(opening({ ...old, openingSequence: 'bad' })).toEqual([]);
        expect(rewind(old, 0)).toMatchObject({ currentRound: 0, currentAffinity: 30, turn: turn(), rounds: [] });
        const next = resolveRound(old, turn(), undefined, answer('C'));
        const saved = closeGame(next, card, true);
        expect(saved.endCard?.finalAffinity).toBe(90);
        expect(old.currentRound).toBe(1);
    });

    it('发现只从本角色已结算的单人局合并，排除私下手记，去重并保留最近八条', () => {
        const saved = closeGame(resolveRound(game(), turn(), undefined, answer('B')), card, true);
        const list = Array.from({ length: 10 }, (_, i) => ({
            ...saved, id: String(i), lastPlayedAt: i, endCard: { ...saved.endCard!, charNewInsight: '发现' + i },
        })).reverse();
        const foreign = { ...saved, charId: 'pine', participantIds: ['pine'] };
        const multi: Game = { ...saved, playStyle: 'rivals', participantIds: cast };
        expect(priorFindings([foreign, multi, { ...saved, status: 'playing' }], 'jade')).toEqual([]);
        expect(priorFindings([saved], 'jade', ['喜欢花', card.insight])).toEqual(['喜欢花', card.insight]);
        expect(priorFindings(list, 'jade')).toEqual(Array.from({ length: 8 }, (_, i) => '发现' + (i + 2)));
        expect(list[0].id).toBe('9');
    });

    it('五种成就按连续记录解锁，并列不计为唯一最高', () => {
        const play = (g: Game, choice: string) => resolveRound(g, turn(), undefined, answer(choice));
        const lows = ['A', 'A', 'A'].reduce(play, game('reverse', -100));
        const highs = ['C', 'C', 'C', 'C', 'C'].reduce(play, game());
        expect(trophies([lows, highs])).toEqual(new Set([0, 1, 2, 3, 4]));
        const tied = resolveRound(rewind(highs, 4), turn([0, 15, 15]), undefined, answer('B'));
        expect(trophies([tied]).has(2)).toBe(false);
        const broken = ['C', 'C', 'C', 'C', 'A', 'C'].reduce(play, game());
        expect(trophies([broken]).has(2)).toBe(false);
    });
});
