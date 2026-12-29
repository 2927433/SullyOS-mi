import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import { DB } from './db';
import {
    PURCHASE_APPROVAL_STORAGE_KEY, deletePurchaseApproval, listPurchaseApprovals, loadPurchaseApproval,
    savePurchaseApproval, type PurchaseApproval, type PurchaseReview,
} from './purchaseApproval';
import { monthSummary, reviewsOf, sharePurchaseReview, tallyReviews } from './purchaseTicket';

const alice: PurchaseReview = {
    characterId: 'a', characterName: '阿月', status: 'done',
    result: { decision: 'reject', comment: '月底再看吧', score: 33 },
};
const bob: PurchaseReview = {
    characterId: 'b', characterName: '小星', status: 'done',
    result: { decision: 'approve', comment: '这个颜色特别适合你', score: 98 },
};
const old: PurchaseApproval = {
    id: 'old', item: '帽子', price: 20.1, reason: '遮阳', status: 'rejected',
    characterId: 'a', characterName: '阿月', result: alice.result,
    createdAt: new Date(2026, 10, 1, 0, 1).getTime(), updatedAt: new Date(2026, 11, 2).getTime(),
};
const ticket: PurchaseApproval = {
    ...old, id: 'new', price: 90.2, result: undefined, status: 'reviewed', reviews: [alice, bob],
    createdAt: new Date(2026, 10, 30, 23, 59).getTime(), updatedAt: new Date(2026, 11, 1).getTime(),
};

describe('purchase receipts', () => {
    beforeEach(async () => {
        await DB.deleteAsset(PURCHASE_APPROVAL_STORAGE_KEY);
        for (const char of [alice, bob]) {
            await DB.saveCharacter({ id: char.characterId, name: char.characterName } as CharacterProfile);
            await DB.clearMessages(char.characterId);
        }
    });

    it('keeps single-person history in v1, including prior shares, and filters new tickets by any reviewer', async () => {
        const legacy = { ...old, sharedMessageId: 42 };
        await DB.saveAssetRaw('purchase_approval_v1', { version: 1, items: [legacy] });
        expect(reviewsOf(legacy)).toEqual([{ ...alice, sharedMessageId: 42 }]);
        await Promise.all([savePurchaseApproval(ticket), savePurchaseApproval({ ...old, id: 'other' })]);
        await deletePurchaseApproval('other');
        expect((await listPurchaseApprovals('a')).map(x => x.id)).toEqual(['new', 'old']);
        expect((await listPurchaseApprovals('b')).map(x => x.id)).toEqual(['new']);
        expect(await listPurchaseApprovals('c')).toEqual([]);
        expect(await sharePurchaseReview(legacy, 'a')).toEqual(legacy);
        expect(await DB.getMessagesByCharId('a')).toHaveLength(0);
        expect(await loadPurchaseApproval('old')).toEqual(legacy);
    });

    it('ignores invalid, duplicate and unfinished votes without reviving stale top-level fields', () => {
        const damaged = { ...old, reviews: [
            null, {}, alice, alice, { ...bob, status: 'failed' }, { ...alice, characterId: 'c', status: 'pending' },
            { ...bob, characterId: 'd', result: {} },
            { ...bob, characterId: 'e', result: { ...bob.result, decision: 'conditional' } },
        ] } as unknown as PurchaseApproval;
        const rows = reviewsOf(damaged);
        expect(rows.map(r => r.status)).toEqual(['done', 'failed', 'pending', 'failed', 'done']);
        expect(tallyReviews(rows)).toEqual({ approve: 0, reject: 1, conditional: 1 });
        expect(reviewsOf({ ...old, reviews: [] })).toEqual([]);
        expect(reviewsOf({ ...old, reviews: null } as unknown as PurchaseApproval)).toEqual([]);
    });

    it('counts each application once by local month and distinguishes spending from explicit decisions to skip', () => {
        const items: PurchaseApproval[] = [
            { ...old, outcome: 'bought' }, { ...ticket, outcome: 'bought', paidPrice: 10.2 }, ticket,
            { ...ticket, id: 'skipped', outcome: 'skipped' }, { ...ticket, id: 'maybe', outcome: 'thinking' },
            { ...old, id: 'gift', outcome: 'bought', paidPrice: 0 },
            { ...old, id: 'december', createdAt: new Date(2026, 11, 1).getTime() },
        ];
        expect(monthSummary(items, '2026-11')).toEqual({
            count: 5, requested: 310.8, spent: 30.3, bought: 3, dissuaded: 1,
        });
        expect(monthSummary(items, '2026-11', 'b')).toEqual({
            count: 3, requested: 270.6, spent: 10.2, bought: 1, dissuaded: 0,
        });
        expect(monthSummary(items, '2026-11', 'a').dissuaded).toBe(1);
        expect(monthSummary(items, '2026-12').count).toBe(1);
    });

    it('shares only the selected opinion as a user card even when the caller holds an out-of-date copy', async () => {
        const stored = await savePurchaseApproval({
            ...ticket, images: ['private-photo'], apiPresetId: 'private-key', apiModel: 'private-model',
            reviews: [alice, { ...bob, favorite: true, result: { ...bob.result!, secret: 'private-data' } } as PurchaseReview],
        });
        expect(await DB.getMessagesByCharId('b')).toHaveLength(0);
        const stale = { ...stored, reviews: [{ ...alice, characterId: 'b' }] };
        const [saved, repeated] = await Promise.all([sharePurchaseReview(stale, 'b'), sharePurchaseReview(stored, 'b')]);
        expect(saved).toEqual(repeated);
        expect(saved.reviews?.[0].sharedMessageId).toBeUndefined();
        expect(await DB.getMessagesByCharId('a')).toHaveLength(0);
        const messages = await DB.getMessagesByCharId('b');
        expect(messages).toHaveLength(1);
        expect(messages[0]).toMatchObject({
            role: 'user', type: 'score_card', charId: 'b', id: saved.reviews?.[1].sharedMessageId,
            metadata: { scoreCard: { type: 'purchase_approval_card', item: '帽子', characterName: '小星', ...bob.result } },
        });
        expect(JSON.stringify(messages)).not.toMatch(/private-|阿月|月底再看吧|reviews|favorite/);
        const both = await sharePurchaseReview(ticket, 'a');
        expect(both.reviews?.[1]).toEqual(saved.reviews?.[1]);
        expect(both.reviews?.[0].sharedMessageId).toBeGreaterThan(0);
        expect(await loadPurchaseApproval(ticket.id)).toEqual(both);
    });

    it('does not duplicate a chat message on retry if saving the share marker failed', async () => {
        await savePurchaseApproval(old);
        const write = vi.spyOn(DB, 'saveAssetRaw').mockRejectedValueOnce(new Error('full'));
        try {
            await expect(sharePurchaseReview(old, 'a')).rejects.toThrow('full');
        } finally {
            write.mockRestore();
        }
        const saved = await sharePurchaseReview(old, 'a');
        const messages = await DB.getMessagesByCharId('a');
        expect(messages).toHaveLength(1);
        expect(saved.sharedMessageId).toBe(messages[0].id);
        expect(reviewsOf(saved)[0].sharedMessageId).toBe(messages[0].id);
    });

    it('rejects missing, failed and deleted targets without sending to a fallback character', async () => {
        await savePurchaseApproval({ ...ticket, reviews: [{ ...alice, status: 'failed' }, { ...bob, characterId: 'gone' }] });
        await expect(sharePurchaseReview(ticket, 'a')).rejects.toThrow('意见');
        await expect(sharePurchaseReview(ticket, 'b')).rejects.toThrow('意见');
        await expect(sharePurchaseReview(ticket, 'gone')).rejects.toThrow('找不到');
        await deletePurchaseApproval(ticket.id);
        await expect(sharePurchaseReview(ticket, 'b')).rejects.toThrow('不存在');
        expect(await DB.getMessagesByCharId('a')).toHaveLength(0);
        expect(await DB.getMessagesByCharId('b')).toHaveLength(0);
        expect(await DB.getMessagesByCharId('gone')).toHaveLength(0);
        expect(await listPurchaseApprovals()).toEqual([]);
    });
});
