import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import { DB } from './db';
import {
  deletePurchaseApproval, evaluatePurchaseApproval, loadPurchaseApproval, resolvePurchaseApprovalApi, savePurchaseApproval,
  type PurchaseApproval, type PurchaseApprovalResult,
} from './purchaseApproval';
import { pickReviewers, runningPurchaseId, runPurchaseReviews, watchPurchases } from './purchaseRun';

vi.mock('./db', () => ({ DB: { getAssetRaw: vi.fn(), saveAssetRaw: vi.fn() } }));
vi.mock('./purchaseApproval', async importOriginal => ({
  ...await importOriginal<typeof import('./purchaseApproval')>(),
  evaluatePurchaseApproval: vi.fn(),
}));

const evaluate = vi.mocked(evaluatePurchaseApproval);
const api = { baseUrl: 'https://approval.invalid/v1', apiKey: 'preset-key', model: 'review' };
const user = { name: '我', avatar: '', bio: '喜欢安静' };
const people = ['阿澈', '小满', '晴'].map((name, i) => ({
  id: String(i), name, memoryPalaceInjection: name + '的独立记忆',
} as CharacterProfile));
const purchase = { item: '耳机', price: 199, reason: '通勤', alternative: '等折扣', images: ['图一'] };
const approve: PurchaseApprovalResult = { decision: 'approve', comment: '路上用得着。', score: 92 };
const reject: PurchaseApprovalResult = { decision: 'reject', comment: '家里还有一副。', score: 20 };

function ticket(...reviewers: CharacterProfile[]): PurchaseApproval {
  return {
    id: 't1', ...purchase, characterId: reviewers[0].id, status: 'pending', createdAt: 1, updatedAt: 1,
    reviews: reviewers.map(({ id, name }) => ({ characterId: id, characterName: name, status: 'pending' })),
  };
}

beforeEach(() => {
  // Keep the real receipt normalization, locking and read/write path.
  const assets = new Map<string, unknown>();
  vi.mocked(DB.getAssetRaw).mockReset().mockImplementation(async key => structuredClone(assets.get(key)));
  vi.mocked(DB.saveAssetRaw).mockReset().mockImplementation(async (key, data) => {
    assets.set(key, structuredClone(data));
  });
  evaluate.mockReset().mockResolvedValue(approve);
});

describe('purchase review queue', () => {
  it('isolates each character, respects selection order and saves each answer before the next request', async () => {
    const [a, b] = people;
    const selected = pickReviewers([b.id, a.id, b.id], people);
    expect(selected).toEqual([b, a]);
    const events: string[] = [];
    const stop = watchPurchases(saved => {
      if (saved) events.push(saved.reviews!.map(row => row.status).join('/'));
    });
    evaluate.mockImplementation(async ({ character }) => {
      events.push(character.name);
      return character.id === b.id ? reject : approve;
    });
    try {
      const saved = await runPurchaseReviews(ticket(...selected), people, api, user);
      expect(events).toEqual(['pending/pending', b.name, 'done/pending', a.name, 'done/done']);
      expect(evaluate.mock.calls).toStrictEqual([
        [{ api, character: b, user, ...purchase }],
        [{ api, character: a, user, ...purchase }],
      ]);
      expect(saved.status).toBe('reviewed');
      expect(saved.result).toBeUndefined();
      expect(saved.reviews?.map(r => r.result)).toEqual([reject, approve]);
      expect(await loadPurchaseApproval(saved.id)).toEqual(saved);
    } finally {
      stop();
    }
  });

  it('continues after one failure and retries only that character without changing the others', async () => {
    const [a, b, c] = people;
    evaluate.mockResolvedValueOnce(approve).mockRejectedValueOnce(new Error('private request details'))
      .mockResolvedValueOnce(reject);
    const partial = await runPurchaseReviews(ticket(a, b, c), people, api);
    expect(partial.status).toBe('pending');
    expect(partial.reviews?.map(r => r.status)).toEqual(['done', 'failed', 'done']);
    expect(JSON.stringify(await loadPurchaseApproval(partial.id))).not.toContain('private request details');
    const [first, failed, last] = partial.reviews!;
    const previous = { ...first, favorite: true, sharedMessageId: 17 };
    const retryTicket = await savePurchaseApproval({ ...partial, reviews: [previous, failed, last] });
    const completed = await runPurchaseReviews(retryTicket, people, api, user, b.id);
    expect(evaluate.mock.calls.map(([r]) => r.character.id)).toEqual([a.id, b.id, c.id, b.id]);
    expect(completed.reviews).toEqual([previous, { characterId: b.id, characterName: b.name, status: 'done', result: approve }, last]);
    await expect(runPurchaseReviews(completed, people, api, user, b.id)).rejects.toThrow();
    await expect(runPurchaseReviews(partial, people, api, user, b.id)).rejects.toThrow();
    expect(evaluate).toHaveBeenCalledTimes(4);
  });

  it('blocks a second tap during submission and preserves single-review compatibility', async () => {
    const one = ticket(people[0]);
    const first = runPurchaseReviews(one, people, api);
    expect(runningPurchaseId()).toBe(one.id);
    await expect(runPurchaseReviews(one, people, api)).rejects.toThrow(/正在审批/);
    await expect(first).resolves.toMatchObject({ status: 'approved', result: approve });
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(runningPurchaseId()).toBe('');
    await expect(runPurchaseReviews(one, people, api)).rejects.toThrow(/已经提交/);
    expect(evaluate).toHaveBeenCalledTimes(1);
  });

  it('merges changes made elsewhere during an approval and never resurrects a deleted receipt', async () => {
    const pending = ticket(...people);
    evaluate.mockResolvedValueOnce(approve).mockImplementationOnce(async () => {
      const fresh = (await loadPurchaseApproval(pending.id))!;
      fresh.reviews![0].favorite = true;
      await savePurchaseApproval({ ...fresh, outcome: 'thinking' });
      return reject;
    }).mockImplementationOnce(async () => {
      const saved = (await loadPurchaseApproval(pending.id))!;
      expect(saved.outcome).toBe('thinking');
      expect(saved.reviews![0].favorite).toBe(true);
      await deletePurchaseApproval(saved.id);
      return approve;
    });
    await expect(runPurchaseReviews(pending, people, api)).rejects.toThrow(/删除/);
    expect(await loadPurchaseApproval(pending.id)).toBeNull();
  });

  it('rejects an empty selection or a missing reviewer before charging anyone', async () => {
    expect(() => pickReviewers([], people)).toThrow(/选择审批人/);
    await expect(runPurchaseReviews(ticket(...people), people.slice(0, 2), api)).rejects.toThrow(/通讯录/);
    expect(DB.saveAssetRaw).not.toHaveBeenCalled();
    expect(evaluate).not.toHaveBeenCalled();
  });

  it('never silently charges the global model for a removed or incomplete preset', async () => {
    const global = { ...api, model: 'expensive' };
    expect(() => resolvePurchaseApprovalApi(global, [], 'removed')).toThrow(/重新选择/);
    for (const config of [{ ...api, model: ' ' }, { ...api, baseUrl: '' }]) {
      const incomplete = resolvePurchaseApprovalApi(global, [{ id: 'p', name: '独立审批', config }], 'p');
      await expect(runPurchaseReviews(ticket(people[0]), people, incomplete)).rejects.toThrow(/方案/);
    }
    expect(DB.saveAssetRaw).not.toHaveBeenCalled();
    expect(evaluate).not.toHaveBeenCalled();
  });

  it('makes no requests when the initial pending receipt cannot be saved', async () => {
    vi.mocked(DB.saveAssetRaw).mockRejectedValueOnce(new Error('full'));
    await expect(runPurchaseReviews(ticket(...people), people, api)).rejects.toThrow('full');
    expect(evaluate).not.toHaveBeenCalled();
    expect(runningPurchaseId()).toBe('');
  });

  it('preserves earlier answers after an interrupted save and leaves pending rows for manual retry', async () => {
    const [a, b, c] = people;
    evaluate.mockResolvedValueOnce(approve).mockImplementationOnce(async () => {
      vi.mocked(DB.saveAssetRaw).mockRejectedValueOnce(new Error('interrupted'));
      return reject;
    });
    const request = ticket(a, b, c);
    await expect(runPurchaseReviews(request, people, api)).rejects.toThrow('interrupted');
    expect(runningPurchaseId()).toBe('');
    const stored = await loadPurchaseApproval(request.id);
    expect(stored?.reviews?.map(r => r.status)).toEqual(['done', 'pending', 'pending']);
    expect(evaluate).toHaveBeenCalledTimes(2);
    const resumed = await runPurchaseReviews(stored!, people, api, user, c.id);
    expect(evaluate.mock.calls.map(([r]) => r.character.id)).toEqual([a.id, b.id, c.id]);
    expect(resumed.reviews?.map(r => r.status)).toEqual(['done', 'pending', 'done']);
    expect(resumed.reviews?.[0].result).toEqual(approve);
  });
});
