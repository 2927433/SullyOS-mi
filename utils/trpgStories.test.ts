import { describe, expect, it, vi } from 'vitest';
import { buildPlayRules, makeSecretPlan, partySizeError, PLAY_KINDS, STORIES, type PlayKind } from './trpgStories';

const kinds = Object.keys(PLAY_KINDS) as PlayKind[];
const players = [{ id: 'a', name: '小雨' }, { id: 'b', name: '小晴' }];

describe('剧本馆片单', () => {
  it('每类至少三本，编号唯一，邀请函可凭编号复用本地剧本', () => {
    expect(kinds).toEqual(['romance', 'mystery', 'life', 'murder', 'infinite', 'party']);
    expect(new Set(STORIES.map(story => story.id)).size).toBe(STORIES.length);
    expect(new Set(STORIES.map(story => story.lore)).size).toBe(STORIES.length);
    for (const kind of kinds) {
      const group = STORIES.filter(story => story.kind === kind);
      expect(group.length).toBeGreaterThanOrEqual(3);
      for (const story of group) {
        expect(story.id.startsWith(kind + '-')).toBe(true);
        expect(story.hook.trim()).toBeTruthy();
        expect(story.title.length).toBeLessThanOrEqual(9);
        expect(story.minutes).toBeGreaterThan(0);
        expect(story.lore).not.toContain('队友暗牌');
      }
    }
    expect(STORIES.find(s => s.id === 'mystery-1')?.title).toBe('第十三层');
    expect(STORIES.find(s => s.id === 'mystery-2')?.title).toBe('消失的第七位乘客');
  });

  it('人数校验按队友数计算，双人恋爱只带一位，剧本杀至少两位', () => {
    for (const kind of kinds) {
      expect(partySizeError(kind, 0)).toBeTruthy();
      expect(partySizeError(kind, PLAY_KINDS[kind].min)).toBe('');
      if (kind !== 'romance') expect(partySizeError(kind, 4)).toBe('');
    }
    expect(partySizeError('romance', 2)).toBeTruthy();
    expect(partySizeError('murder', 1)).toBeTruthy();
  });

  it('单场只给当前玩法的规则，不把整库剧本或密封底稿带到普通对局', () => {
    const rules = kinds.map(kind => buildPlayRules(kind, players.slice(0, PLAY_KINDS[kind].min), '小白'));
    expect(new Set(rules).size).toBe(kinds.length);
    expect(rules[0]).toContain('小雨');
    expect(rules[0]).toContain('小白');
    for (const [index, kind] of kinds.entries()) {
      expect(rules[index]).toContain(PLAY_KINDS[kind].label);
      expect(rules[index].length).toBeLessThan(180);
      if (kind !== 'murder') expect(makeSecretPlan(kind, players, '小白')).toBe('');
    }
    expect(makeSecretPlan('murder', players.slice(0, 1), '小白')).toBe('');
  });

  it('剧本杀只在本机抽签，固定每人身份、秘密和目标，重名队友按 ID 区分', () => {
    const party = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: '同名' }));
    const before = JSON.stringify(party);
    const random = vi.spyOn(Math, 'random');
    try {
      random.mockReturnValue(0);
      const plan = makeSecretPlan('murder', party, '小白');
      expect(plan).toContain('小白');
      expect(plan).toContain('受邀记录人');
      const cards: string[][] = JSON.parse(plan.slice(plan.indexOf('[[')));
      expect(cards.map(c => c[0])).toEqual(party.map(p => p.id));
      expect(cards.filter(c => c[2].startsWith('动手者'))).toHaveLength(1);
      expect(new Set(cards.map(c => c[2])).size).toBe(party.length);
      random.mockReturnValue(0.99);
      expect(makeSecretPlan('murder', party, '小白')).not.toEqual(plan);
      expect(JSON.stringify(party)).toBe(before);
    } finally {
      random.mockRestore();
    }
  });
});
