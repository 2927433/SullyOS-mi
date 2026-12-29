import { unpackStateValue, wallClockPartsInZone } from '../../../utils/amsgFirePack';
import { charCredId } from '../../../utils/amsgLlmCredentials';
import {
  MEAL_END_MINUTE, MEAL_FIRE_MINUTE, MEAL_JOB_KIND, mealHistoryKey, mealInputKey,
  parseMealJobInput, type MealJobResult,
} from '../../../utils/amsgMealJob';
import { AMSG_JOB_ID_KEY, AMSG_JOB_NAMESPACE } from '../../../utils/amsgTaskKinds';
import { mealMessages, parseMealProposal } from '../../../utils/mealPrompt';
import type { FireKindHandler } from './fireKinds';

// 同角色的吃咩任务按 amsgSerializeKey 串行。单独保留极短的餐次摘要，避免离线的后一餐
// 又编一次早餐。不要把旧背景写回去覆盖用户刚更新的可见性或撤回的任务。
type MealFireState = Pick<MealJobResult, 'charId' | 'epoch' | 'slotKey' | 'time'> & {
  history: Record<string, string>;
};
const two = (n: number) => String(n).padStart(2, '0');

export const mealHandler: FireKindHandler = {
  async beforeFire({ ctx, charId, taskMeta }) {
    if (!ctx.writeState || ctx.task.credRefs?.chat !== charCredId(charId, 'meal')) {
      return { skip: true, reason: 'meal-credential-mismatch' };
    }
    const rows = await ctx.readState(AMSG_JOB_NAMESPACE);
    const value = rows.find(r => r.key === mealInputKey(charId))?.value;
    const job = value && parseMealJobInput(await unpackStateValue(value));
    if (!job || job.charId !== charId) return { skip: true, reason: 'meal-disabled' };

    const { year, month, day, hour, minute } = wallClockPartsInZone(ctx.now.getTime(), job);
    const date = [year, two(month), two(day)].join('-');
    const time = two(hour) + ':' + two(minute);
    const slotKey = date + '@' + two(hour);
    if (minute < MEAL_FIRE_MINUTE || minute >= MEAL_END_MINUTE || !job.slots.includes(slotKey)
      || taskMeta[AMSG_JOB_ID_KEY] !== job.epoch + '/' + slotKey) {
      return { skip: true, reason: 'meal-outside-window' };
    }

    const key = mealHistoryKey(charId);
    const summary = JSON.parse(rows.find(r => r.key === key)?.value || '{}');
    const history: Record<string, string> = {};
    if (summary?.epoch === job.epoch && summary.charId === charId) {
      for (const [slot, text] of Object.entries(summary.history || {})) {
        if (slot.startsWith(date + '@') && slot <= slotKey && typeof text === 'string') history[slot] = text;
      }
    }
    if (slotKey in history) return { skip: true, reason: 'meal-already-attempted' };
    const eaten = Object.values(history).filter(Boolean).join('\n');
    const messages = mealMessages(job.background + (eaten ? '\n今天已记过的饮食\n' + eaten : ''), date, time);
    // 先占位，断网重试和重复排队都不再花第二次模型费用。客户端超时后仍可本地补记。
    history[slotKey] = '';
    const valueToWrite = JSON.stringify({ charId, epoch: job.epoch, history });
    const claim = await ctx.writeState(AMSG_JOB_NAMESPACE, [{ key, value: valueToWrite }]);
    if (!claim.upserted) return { skip: true, reason: 'meal-already-attempted' };
    return { messages, totalTimeoutMs: 60_000, state: {
      charId, epoch: job.epoch, slotKey, time, history,
    } satisfies MealFireState };
  },

  async llmOutput({ ctx, state }) {
    const { charId, slotKey, epoch, time, history } = state as MealFireState;
    let proposal;
    try { proposal = parseMealProposal(ctx.llmOutputText, time, slotKey.slice(0, 10)); }
    catch { return { decision: 'skip-push', reason: 'meal-invalid-response' }; }
    const result: MealJobResult = {
      resultKind: MEAL_JOB_KIND, charId, slotKey, epoch, time, rawText: JSON.stringify(proposal),
    };
    try {
      if (!ctx.emitResult) return { decision: 'skip-push', reason: 'meal-outbox-unsupported' };
      // 关心、分享与配图由客户端收到结果后再检查新鲜度、开关和频率，后台一律静默。
      await ctx.emitResult({ ...result, notification: { show: false } });
      history[slotKey] = proposal.meals.map(m => [m.time, m.kind, m.food].join(' ')).join('\n');
      await ctx.writeState?.(AMSG_JOB_NAMESPACE, [{
        key: mealHistoryKey(charId), value: JSON.stringify({ charId, epoch, history }),
      }]);
    } catch {
      return { decision: 'skip-push', reason: 'meal-result-delivery-failed' };
    }
    return { decision: 'skip-push', reason: 'meal-result-emitted' };
  },
};
