import { DB } from './db';
import { getLocalDateKey } from './localDate';
import {
    reviewsOf, updatePurchaseApproval,
    type PurchaseApproval, type PurchaseApprovalDecision, type PurchaseReview,
} from './purchaseApproval';

export { reviewsOf };

export function tallyReviews(reviews: PurchaseReview[]): Record<PurchaseApprovalDecision, number> {
    const totals = { approve: 0, reject: 0, conditional: 0 };
    for (const review of reviews) {
        if (review.status === 'done' && review.result) totals[review.result.decision]++;
    }
    return totals;
}

/** Group by the owner's local application date. Each receipt counts once, even with several reviewers. */
export function monthSummary(items: PurchaseApproval[], month: string, characterId?: string) {
    const seen = new Set<string>();
    let requested = 0, spent = 0, bought = 0, dissuaded = 0;
    for (const item of items) {
        if (!item?.id || seen.has(item.id) || !Number.isFinite(item.createdAt)
            || getLocalDateKey(new Date(item.createdAt)).slice(0, 7) !== month) continue;
        const reviews = reviewsOf(item).filter(review => !characterId || review.characterId === characterId);
        if (characterId && !reviews.length) continue;
        seen.add(item.id);
        const price = Number.isFinite(item.price) && item.price > 0 ? item.price : 0;
        requested += Math.round(price * 100);
        if (item.outcome === 'bought') {
            bought++;
            const paid = item.paidPrice;
            spent += Math.round((typeof paid === 'number' && Number.isFinite(paid) && paid >= 0 ? paid : price) * 100);
        } else if (item.outcome === 'skipped' && reviews.some(r => r.result?.decision === 'reject')) {
            dissuaded++;
        }
    }
    return { count: seen.size, requested: requested / 100, spent: spent / 100, bought, dissuaded };
}

const labels = { approve: '同意', reject: '不建议', conditional: '有条件同意' };

/** Only a manual share can put an opinion in chat. Re-read the stored receipt before delivery. */
export function sharePurchaseReview(item: PurchaseApproval, characterId: string): Promise<PurchaseApproval> {
    return updatePurchaseApproval(item.id, async current => {
        if (!current) throw new Error('这张小票已不存在');
        const reviews = reviewsOf(current);
        const review = reviews.find(r => r.characterId === characterId);
        if (!review?.result) throw new Error('还没有这位角色的意见');
        if (review.sharedMessageId) return current;
        const character = await DB.getCharacter(characterId);
        if (!character || character.id !== characterId) throw new Error('找不到这位角色');

        // Whitelist both payloads. Never serialize the ticket, other reviewers, images or API settings.
        const { decision, score, comment, reason, alternative } = review.result;
        const card = {
            type: 'purchase_approval_card', item: current.item, price: current.price,
            reason: typeof current.reason === 'string' ? current.reason : '',
            alternative: typeof current.alternative === 'string' ? current.alternative : '',
            characterName: typeof character.name === 'string' ? character.name : review.characterName,
            decision, score, comment,
            resultReason: reason, resultAlternative: alternative,
        };
        const content = `我想买「${card.item}」，价格 ¥${card.price.toFixed(2)}。${card.characterName}的意见：${labels[decision]}（${score}分）\n${comment}`;
        // Stable delivery ID also covers retries if the chat write committed but the receipt write failed.
        const sharedMessageId = await DB.saveMessageOnce(`purchase-review:${current.id}:${characterId}`, {
            charId: characterId, role: 'user', type: 'score_card', content,
            metadata: {
                scoreCard: card,
                purchaseApproval: { id: current.id, characterId, senderRole: 'user', sharedBy: 'user' },
            },
        });
        review.sharedMessageId = sharedMessageId;
        const single = reviews.length === 1 && current.characterId === characterId;
        return { ...current, reviews, ...(single ? { sharedMessageId } : {}) };
    });
}
