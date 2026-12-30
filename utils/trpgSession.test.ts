import { describe, expect, it } from 'vitest';
import type { CharacterProfile, GameLog, GameSession, Message } from '../types';
import {
  compactLogs, gamePrompt, initialSession, readScene, recapWindow, replayPoint,
  rollFlavor, sessionPlayers, trimSession,
} from './trpgSession';
import { makeSecretPlan, type PlayKind } from './trpgStories';
import { rollAction } from './trpgDice';
import { trpgArchivePrompt, trpgPlayerContext } from './trpgPrompts';

const players = [{ id: 'a', name: '小雨' }, { id: 'b', name: '小晴' }] as CharacterProfile[];
const name = '小白';
const session = (kind?: PlayKind) => initialSession(
  '庭院', '暴雨将至。', 'modern', players, true, 'manual', kind,
  kind ? kind + '-1' : undefined, kind ? makeSecretPlan(kind, players, name) : undefined,
);
const logs = (count: number): GameLog[] => Array.from({ length: count }, (_, i) => ({
  id: 'l' + i, role: i === count - 1 ? 'player' : 'gm', content: '第' + (i + 1) + '幕', timestamp: i,
}));
const prompt = (game: GameSession, initial = false, roll?: number) => gamePrompt({
  setup: game, players, name, context: '', disableDice: !!game.diceDisabled,
  turn: initial ? undefined : { game, logs: game.logs, roll },
});
const scene = {
  gm_narrative: '雨停了。',
  characters: [{ charId: 'a', dialogue: '看那里。' }, { charId: '小晴', action: '捡起钥匙' }],
};

describe('剧本馆 · 原版 GM', () => {
  it('开场先展开世界，续局恢复独立队友、自驱剧情、环境变化和三种选项', () => {
    const game = { ...session(), diceDisabled: false };
    const opening = prompt(game, true);
    expect(opening).toContain('先有世界，再有人');
    expect(opening).toContain('小晴 (ID: b)');
    expect(opening).toContain('自己的性格与目的');
    expect(opening).not.toContain('冒险记录 (Recent Log)');
    expect(opening).toContain('"startLocation"');
    const next = prompt(game, false, 1);
    expect(next).not.toContain('Game Start');
    for (const phrase of ['拒绝修罗场', '各有所图', '队内互动', '即使玩家什么都不做', '光影、气味、声音',
      '防止"串台"', '3. **小晴** (ID: b)', 'D20 1 · 大失败', '骰得低就要有真实代价']) {
      expect(next).toContain(phrase);
    }
    for (const request of [opening, next]) {
      const schema = JSON.parse(request.slice(request.lastIndexOf('\n') + 1));
      expect(schema.suggested_actions).toMatchObject([
        {type: 'neutral', attribute: '体质'}, {type: 'chaotic', attribute: '感知'}, {type: 'evil', attribute: '敏捷'},
      ]);
    }
  });

  it('不把危机、骰点或其他玩法规则塞给无骰的生活本，零理智照实显示', () => {
    const daily = session('life');
    const next = prompt(daily, false, 1);
    expect(next).toContain('默认视为顺利成功');
    expect(next).toContain('早中晚分段');
    expect(next).not.toMatch(/D20|突发战斗|邪恶|LOW HP|LOW SAN/);
    const game = session('infinite');
    game.status = {...game.status, health: 30, sanity: 0 };
    const ending = prompt(game);
    expect(ending).toContain('SAN: 0%');
    expect(ending).toContain('WARNING: LOW HP');
    expect(ending).toContain('WARNING: LOW SAN');
    expect(ending).toContain('GAME OVER TRIGGER');
    expect(ending).toContain('"suggested_actions":[]');
    expect(ending).not.toContain('3 个可选');
  });

  it('前情只总结指定公开段，手动归档另用原版短句，不带真相和暗牌', () => {
    const game = session('murder');
    game.logs = logs(17);
    game.secretPlan = '不要向玩家透露的动机';
    game.caseTruth = '密封证据链';
    const turn = prompt(game);
    expect(turn).toContain('第1至第13条');
    expect(turn).toContain('起因 → 经过 → 结果');
    expect(turn).toContain('200~350 字');
    game.logs[0].archived = true;
    game.summaries = [{id: 's', content: '旧档梗概', createdAt: 1, logCount: 1}];
    const archive = trpgArchivePrompt(game);
    expect(archive).toContain('into a short clause');
    expect(archive).toContain('旧档梗概');
    expect(archive).toContain('第17幕');
    expect(archive).not.toMatch(/第1幕|不要向玩家透露的动机|密封证据链/);
  });

  it('神经链接按每位队友独立判断，过滤其他人、群聊、隐藏内容及邀请', () => {
    const me = players[0];
    const msg: Message = { charId: me.id, id: 11, timestamp: 5000, role: 'assistant', type: 'text', content: '暗号是汽水' };
    const hidden = { ...msg, id: 12, content: '不应出现在档案里', timestamp: 86405000 };
    const history: Message[] = [
      msg, { ...hidden, role: 'system' }, { ...hidden, metadata: { trpgInvite: {} } },
      { ...hidden, groupId: 'group' }, { ...hidden, type: 'secret_note' }, { ...hidden, metadata: { hidden: true } },
      { ...hidden, charId: players[1].id },
    ];
    const link = trpgPlayerContext(me, '档案', history, 86405000);
    expect(link).toContain('1天前');
    expect(link).toContain('疏远 (Cold)');
    expect(link).toContain('[小雨]: 暗号是汽水');
    expect(link).not.toContain(hidden.content);
    expect(trpgPlayerContext(me, '', [msg], 5000)).toContain('熟络 (Hot)');
    expect(trpgPlayerContext(me, '', [msg], 3605000)).toContain('正常 (Normal)');
    expect(trpgPlayerContext({ ...me, timeAwarenessEnabled: false }, '', [msg], 86405000)).not.toMatch(/天前|分钟前|疏远 \(Cold\)/);
    expect(trpgPlayerContext(me, '', undefined)).not.toContain('你们是老相识');
  });
});

describe('剧本馆 · 同轮前情', () => {
  it('按尚未折叠的条数与实际队友数预留摘要，满 20 条才收录，保留四条近况与本轮新剧情', () => {
    const game = session('life');
    const old = { id: 'old', role: 'gm' as const, archived: true, content: '旧原文', timestamp: -1 };
    game.logs = [old, ...logs(17)];
    game.summaries = [{ id: 'prev', content: '旧摘要', logIds: [old.id], logCount: 1, createdAt: -1 }];
    expect(recapWindow(game.logs, 1)).toEqual([]);
    expect(recapWindow(game.logs, 2)).toEqual(game.logs.slice(1, 14));
    expect(prompt(game)).toContain('"recap"');
    expect(prompt(game)).toContain('旧摘要');
    expect(prompt(game)).not.toContain('旧原文');
    const short = readScene(JSON.stringify({ ...scene, characters: [], recap: '抢先总结' }), players, game);
    expect(short.summary).toBeUndefined();
    expect(short.next.summaries).toEqual(game.summaries);
    const { next, summary } = readScene(JSON.stringify({ ...scene, recap: '前十三幕' }), players, game);
    expect(summary).toMatchObject({ content: '前十三幕', logCount: 13, logIds: game.logs.slice(1, 14).map(l => l.id) });
    expect(next.summaries).toEqual([...game.summaries, summary]);
    expect(next.logs.filter(l => l.archived).map(l => l.id)).toEqual(game.logs.slice(0, 14).map(l => l.id));
    expect(next.logs.slice(-7, -3)).toEqual(game.logs.slice(-4));
    expect(next.logs.slice(-3).map(l => l.speakerName)).toEqual([undefined, '小雨', '小晴']);
    expect(prompt(next)).toContain('前十三幕');
    expect(prompt(next)).not.toContain('"recap"');
    expect(game.logs.filter(l => l.archived)).toEqual([old]);
  });

  it('缺少摘要时只压缩覆盖范围内的公开原文，忽略本轮行动、密封字段和新场景', () => {
    const game = session('murder');
    game.logs = logs(17);
    game.logs[0].content = '### **钟声**\n响起';
    game.logs[1] = { ...game.logs[1], role: 'character', speakerName: '小晴', content: '*抬手*' };
    const { summary } = readScene(JSON.stringify({ ...scene, case_truth: '暗藏的解答' }), players, game);
    expect(summary?.content).toContain('钟声 响起');
    expect(summary?.content).toContain('小晴·抬手');
    expect(summary?.content).not.toMatch(/第14幕|第17幕|雨停了|暗藏的解答|队友暗牌/);
    expect(compactLogs([{ ...game.logs[0], content: '甲'.repeat(400) }]).length).toBeLessThan(100);
  });
});

describe('剧本馆 · 公开场景与密封真相', () => {
  it.each(['mystery', 'murder'] as const)('%s 在开场索取谜底，后续沿用原解答，转发所用的日志与行动里不出现底稿', kind => {
    const game = session(kind);
    expect(prompt(game, true)).toContain('"case_truth"');
    const { next } = readScene(JSON.stringify({
      ...scene, case_truth: '隐藏答案甲', suggested_actions: ['查看现场'], recap: '无关摘要',
    }), players, game, true);
    expect(next.caseTruth).toBe('隐藏答案甲');
    expect(prompt(next)).toContain('隐藏答案甲');
    expect(prompt(next)).not.toContain('"case_truth"');
    if (kind === 'murder') expect(prompt(next)).toContain(game.secretPlan!);
    const second = readScene(JSON.stringify({ ...scene, case_truth: '新答案乙' }), players, next).next;
    expect(second.caseTruth).toBe('隐藏答案甲');
    expect(JSON.stringify([second.logs, second.summaries, second.suggestedActions, second.status]))
      .not.toMatch(/隐藏答案甲|新答案乙|队友暗牌|无关摘要/);
  });

  it('推理模式下缺失公开叙事时拒绝把原始响应显示成正文', () => {
    for (const raw of ['直接揭晓谜底', '{"case_truth":"失踪的钥匙"}', '{"case_truth":"失踪的钥匙']) {
      expect(() => readScene(raw, players, session('mystery'))).toThrow();
    }
  });

  it('开局拒绝照搬本轮密封真相和整份底稿，短线索仍可展示', () => {
    const game = session('murder');
    const truth = '钥匙在第三排那只蓝色花瓶底下';
    for (const leak of [truth, game.secretPlan!]) {
      const reply = { ...scene, case_truth: truth, gm_narrative: '在这儿。' + leak };
      expect(() => readScene(JSON.stringify(reply), players, game, true)).toThrow();
    }
    const visible = readScene(JSON.stringify({ ...scene, case_truth: truth, gm_narrative: '台上有一只蓝色花瓶。' }), players, game, true);
    expect(visible.next.caseTruth).toBe(truth);
    expect(visible.next.logs[0].content).toBe('台上有一只蓝色花瓶。');
  });

  it('已密封的答案不能被原样抄到角色发言、行动建议、物品、地点或前情', () => {
    const game = session('mystery');
    game.logs = logs(17);
    game.caseTruth = '当晚负责检票的乘务员调换了车票。';
    const leaked = '真相是' + game.caseTruth;
    for (const patch of [
      { characters: [{ charId: 'a', dialogue: leaked }] },
      { suggested_actions: [{ label: leaked, type: 'neutral' }] },
      { newItem: leaked },
      { newLocation: leaked },
      { recap: leaked },
    ]) {
      expect(() => readScene(JSON.stringify({ ...scene, ...patch }), players, game)).toThrow();
    }
    expect(game.logs).toHaveLength(17);
    expect(game.summaries).toBeUndefined();
    expect(game.status.inventory).toEqual([]);
  });

  it('角色按编号去重，存在重名时不能仅凭名字猜测说话人', () => {
    const twins = players.map(p => ({ ...p, name: '同名' }));
    const data = { ...scene, characters: [
      { charId: '同名', dialogue: '身份不明' },
      { charId: 'a', dialogue: '拿到了。' },
      { charId: 'a', dialogue: '又拿到了。' },
      { charId: 'b', dialogue: '我们走吧。' },
    ] };
    const game = readScene(JSON.stringify(data), twins, session('party')).next;
    expect(game.logs.map(l => l.content)).toEqual([scene.gm_narrative, '拿到了。', '我们走吧。']);
  });

  it('忽略非参团角色及空白台词，接收旧地点字段并限制至三项可执行的建议', () => {
    const data = {
      ...scene, startLocation: '忏悔室',
      characters: [...scene.characters, { charId: '外人', dialogue: '串台' }, { charId: 'a', dialogue: ' ' }],
      suggested_actions: [null, '', { label: '开门', type: '未知' }, '等待', { label: '绕路', type: 'chaotic' }, '第四项'],
    };
    const game = readScene(JSON.stringify(data), players, session('life')).next;
    expect(game.status.location).toBe('忏悔室');
    expect(game.logs).toHaveLength(3);
    expect(game.suggestedActions).toEqual([
      { label: '开门', type: 'neutral' }, { label: '等待', type: 'neutral' }, { label: '绕路', type: 'chaotic' },
    ]);
  });
});

describe('剧本馆 · 续玩与重推', () => {
  it('生成序章时一次索取行动标签，不附封面，继续和重推时以实际骰面和当时属性为准', () => {
    const base: GameSession = {
      ...session('mystery'), atmosphere:'ink', attributes:[2,3,1], coverToken:'blobref:private-art', diceDisabled:false,
    };
    const open = prompt(base,true);
    expect(open).toContain('内力、洞察、轻功');
    expect(open).toContain('"skill"');
    expect(open).not.toContain(base.coverToken);
    const { next } = readScene(JSON.stringify({...scene, attributes:[99,99,99],
      suggested_actions:[{label:'检查积雪',attribute:'洞察',skill:'搜查'}]}),players,base,true);
    expect(next.attributes).toEqual([2,3,1]);
    expect(next.suggestedActions?.[0]).toMatchObject({attribute:1,skill:'搜查'});
    next.logs.push({...logs(1)[0],diceRoll:rollAction(next,next.suggestedActions?.[0].attribute,()=>.56)});
    expect(prompt(next,false,12)).toContain('D20 12 + 洞察 3 = 15 · 成功');
    const advanced = readScene(JSON.stringify(scene),players,next).next;
    const replay = replayPoint({...advanced,attributes:[3,1,2]})!;
    expect(prompt(replay,false,12)).toContain('D20 12 + 洞察 3 = 15 · 成功');
    expect(prompt(replay,false,12)).not.toContain(base.coverToken);
    expect(prompt({...replay,diceDisabled:true},false,12)).not.toContain('D20');
  });

  it('按原队列恢复仍存在的队友，缺少新字段的旧档依旧能接续纯文本', () => {
    const game = session();
    delete game.archiveMode;
    delete game.diceDisabled;
    game.playerCharIds = ['b', '已删除', 'a'];
    expect(sessionPlayers(game, players).map(p => p.id)).toEqual(['b', 'a']);
    expect(prompt(game)).toContain('旧剧本');
    expect(prompt(game)).not.toContain('case_truth');
    const next = readScene('  花开了。  ', players, game).next;
    expect(next.logs[0].content).toBe('花开了。');
    expect(next.archiveMode).not.toBe('auto');
    expect(replayPoint(next)).toBeNull();
  });

  it('生命或理智为零时不会误回满值，变化量不能越界，并保留理智锁', () => {
    const game = session('infinite');
    game.status.health = game.status.sanity = 0;
    expect(prompt(game)).toContain('落幕');
    const next = readScene(JSON.stringify({ ...scene, hpChange: -1, sanityChange: 4, goldChange: -2 }), players, game).next;
    expect(next.status).toMatchObject({ health: 0, sanity: 4, gold: 0 });
    next.sanityLocked = true;
    const locked = readScene(JSON.stringify({ ...scene, hpChange: 120, sanityChange: -10, goldChange: '15' }), players, next).next;
    expect(locked.status).toMatchObject({ health: 100, sanity: 4, gold: 0 });
  });

  it('重推和回退复原上轮行动前的资源，保留原骰点与谜底，避免二次扣血或物品重复', () => {
    const game = session('mystery');
    game.logs = logs(3);
    game.logs[2].diceRoll = { result: 15, max: 20 };
    game.diceDisabled = false;
    game.previousTurn = { from: 'l2', status: game.status };
    const reply = JSON.stringify({ ...scene, hpChange: -9, newItem: '票根', case_truth: '唯一答案' });
    const next = readScene(reply, players, game).next;
    const point = replayPoint(next)!;
    expect(point.logs).toEqual(game.logs);
    expect(point.status).toEqual(game.status);
    expect(point.caseTruth).toBe('唯一答案');
    expect(prompt(point, false, 15)).toContain('D20');
    expect(readScene(reply, players, point).next.status).toMatchObject({ health: 91, inventory: ['票根'] });
    expect(trimSession(next, 2)).toMatchObject({ status: game.status, logs: game.logs, suggestedActions: [] });
    expect(trimSession(next, 3).status).toEqual(next.status);
    expect(next.status.inventory).toEqual(['票根']);
  });

  it('重推不会使用不匹配的旧快照或跨越已经归档的玩家行动', () => {
    const game = session('party');
    game.logs = logs(3);
    game.previousTurn = { from: 'old', status: { ...game.status, gold: 42 } };
    expect(replayPoint(game)?.status.gold).toBe(0);
    game.logs[2].archived = true;
    expect(replayPoint(game)).toBeNull();
  });

  it('D20 分类保留边界，禁用骰子时不服从残留点数', () => {
    expect([1, 2, 7, 8, 14, 15, 19, 20].map(rollFlavor))
      .toEqual(['大失败', '失败', '失败', '勉强成功', '勉强成功', '成功', '成功', '大成功']);
    expect(prompt(session('romance'), false, 1)).not.toContain('大失败');
  });
});
