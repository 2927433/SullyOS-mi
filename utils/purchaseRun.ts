import type { APIConfig, CharacterProfile, UserProfile } from '../types';
import {
  evaluatePurchaseApproval, loadPurchaseApproval, updatePurchaseApproval, type PurchaseApproval, type PurchaseReview,
} from './purchaseApproval';
import { reviewsOf } from './purchaseTicket';

// Keep the in-flight receipt visible even if the phone switches apps.
// Pending rows on disk are never automatically replayed after a reload.
let running = '';
const listeners = new Set<(ticket?: PurchaseApproval) => void>();
export const runningPurchaseId = () => running;
export function watchPurchases(onChange: (ticket?: PurchaseApproval) => void) {
  listeners.add(onChange);
  return () => { listeners.delete(onChange); };
}

export function pickReviewers(ids: string[], characters: CharacterProfile[]) {
  const byId = new Map(characters.map(c => [c.id, c]));
  if (!ids.length) throw new Error('请先选择审批人');
  return [...new Set(ids)].map(id => {
    const char = byId.get(id);
    if (!char) throw new Error('审批人已不在通讯录，请重新选择');
    return char;
  });
}

export async function runPurchaseReviews(
  ticket: PurchaseApproval, characters: CharacterProfile[], api: APIConfig,
  user?: UserProfile, retryId?: string,
) {
  if (running) throw new Error('还有一张小票正在审批');
  if (!api.baseUrl || !api.model) throw new Error('请选择完整的审批方案');
  const publish = (saved?: PurchaseApproval) => listeners.forEach(fn => fn(saved));
  const perform = async () => {
    if (retryId !== undefined) {
      // Another window might have received the answer since this row was displayed.
      const latest = await loadPurchaseApproval(ticket.id);
      if (!latest) throw new Error('这张小票已删除');
      publish(latest);
      ticket = latest;
    }
    return processReviews(ticket, characters, api, publish, user, retryId);
  };
  running = ticket.id;
  try {
    publish();
    if (typeof navigator !== 'undefined' && navigator.locks) {
      // Separate from the short book-write lock so unrelated reads and writes remain available.
      return await navigator.locks.request('purchase:review:' + ticket.id, { ifAvailable: true }, async lock => {
        if (!lock) throw new Error('这张小票正在审批');
        return perform();
      });
    }
    return await perform();
  } finally {
    running = '';
    publish();
  }
}

async function processReviews(
  ticket: PurchaseApproval, characters: CharacterProfile[], api: APIConfig,
  publish: (saved: PurchaseApproval) => void, user?: UserProfile, retryId?: string,
) {
  const rows = reviewsOf(ticket);
  const queue = rows.filter(r => retryId === undefined ? r.status === 'pending' : r.characterId === retryId && r.status !== 'done');
  if (!queue.length) throw new Error('这张小票已经签过啦');
  const people = pickReviewers(queue.map(r => r.characterId), characters);
  const { item, price, reason, alternative, images } = ticket;
  let current = ticket;
  async function persist(target?: string, update?: Partial<PurchaseReview>) {
    current = await updatePurchaseApproval(ticket.id, old => {
      if (target !== undefined && !old) throw new Error('这张小票已删除');
      if (target === undefined && old) throw new Error('这张小票已经提交');
      const latest = old || ticket;
      const reviews = reviewsOf(latest).map(r => r.characterId === target ? { ...r, ...update } : r);
      const single = reviews.length === 1 ? reviews[0] : undefined;
      const result = single?.result;
      return {
        ...latest, reviews, result,
        status: reviews.some(r => r.status !== 'done') ? 'pending' :
          !single ? 'reviewed' : result?.decision === 'approve' ? 'approved' :
          result?.decision === 'reject' ? 'rejected' : 'conditional',
      };
    });
    publish(current);
  }

  await persist(retryId, { status: 'pending', error: undefined });
  for (const character of people) {
    // Whitelist the purchase fields. Never forward the ticket, other reviewers or their votes.
    let update: Partial<PurchaseReview>;
    try {
      const result = await evaluatePurchaseApproval({ api, character, user, item, price, reason, alternative, images });
      update = { status: 'done', result, error: undefined };
    } catch {
      update = { status: 'failed', error: '这次没收到回复' };
    }
    await persist(character.id, update);
  }
  return current;
}
