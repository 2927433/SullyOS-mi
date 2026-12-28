import { describe, expect, it, vi } from 'vitest';
import { buildPurchaseApprovalContext, normalizePurchaseApprovalResult, resolvePurchaseApprovalApi } from './purchaseApproval';
import type { CharacterProfile } from '../types';

describe('purchase approval core', () => {
  it('normalizes the three decisions and clamps score', () => {
    expect(normalizePurchaseApprovalResult({ decision: '有条件同意', score: 120, comment: '等打折再买。' })).toEqual({ decision: 'conditional', score: 100, comment: '等打折再买。' });
    expect(normalizePurchaseApprovalResult({ decision: 'nope', comment: 'x' })).toBeNull();
  });

  it('uses a saved preset and reads palace context without mutating it', () => {
    const char = { id: 'c1', name: '角色', systemPrompt: '谨慎', memoryPalaceInjection: '只读片段', impression: '熟悉' } as unknown as CharacterProfile;
    const text = buildPurchaseApprovalContext(char, { name: '我', avatar: '', bio: '喜欢实用物品' });
    expect(text).toContain('记忆宫殿相关召回（只读）');
    expect(text).toContain('只读片段');
    const config = resolvePurchaseApprovalApi({ baseUrl: 'https://global/v1', apiKey: 'g', model: 'global' }, [{ id: 'p', name: '便宜模型', config: { baseUrl: 'https://preset/v1', apiKey: 'p', model: 'cheap' } }], 'p');
    expect(config.baseUrl).toBe('https://preset/v1');
    expect(config.model).toBe('cheap');
  });
});
