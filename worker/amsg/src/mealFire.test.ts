import { describe, expect, it, vi } from 'vitest';
import { amsgHooks } from './index';
import { packStateValue } from '../../../utils/amsgFirePack';
import { resolveSullyCloudOwnership } from './cloudDataOwnership';

async function fixture() {
  const state = new Map([['meal:c', await packStateValue(JSON.stringify({
    charId: 'c', tzId: 'Asia/Shanghai', epoch: 'epoch',
    slots: ['2026-12-29@06', '2026-12-29@11'], background: '生活记录',
  }))]]);
  const ctx = {
    task: { id: 12, uuid: 't', metadata: { charId: 'c', amsgKind: 'meal-journal', amsgJobId: 'epoch/2026-12-29@06' },
      credRefs: { chat: 'char:c/meal' } },
    userId: 'u', now: new Date('2026-12-28T22:31:00Z'), scratch: {},
    readState: async () => Array.from(state, ([key, value]) => ({ key, value })),
    writeState: async (_namespace: string, rows: Array<{ key: string; value: string | null }>) => {
      for (const r of rows) if (r.value) state.set(r.key, r.value);
      return { upserted: 1, skipped: 0, deleted: 0 };
    },
  };
  return { state, ctx };
}
describe('吃咩后台任务', () => {
  it('按真实当地时间填写上下文，静默回传已吃的餐次，下一餐能看到上一条记录', async () => {
    const { state, ctx } = await fixture();
    const prompt = JSON.stringify(await amsgHooks.onBeforeFire(ctx));
    expect(prompt).toContain('2026-12-29 06:31');
    expect(prompt).toContain('水果|甜品|轻食');
    expect(await amsgHooks.onBeforeFire(ctx)).toEqual({ skip: true });
    const emitResult = vi.fn(async () => ({ messageId: 'm', pushed: false }));
    const llmOutputText = JSON.stringify({ meals: [
      { kind: '早餐', time: '06:22', food: '豆浆' }, { kind: '水果', time: '06:30', food: '西瓜' }, { kind: '晚餐', time: '19:00', food: '火锅' },
    ] });
    const decision = await amsgHooks.onLLMOutput({
      ...ctx, sessionId: 's', contactName: 'c', metadata: {}, llmResponse: {}, llmOutputText, emitResult,
    } as any);
    expect(decision).toMatchObject({ decision: 'skip-push' });
    expect(emitResult).toHaveBeenCalledWith(expect.objectContaining({
      slotKey: '2026-12-29@06', rawText: expect.stringContaining('豆浆'), notification: { show: false },
    }));
    expect(JSON.stringify(emitResult.mock.calls)).toContain('西瓜');
    expect(JSON.stringify(emitResult.mock.calls)).not.toContain('火锅');
    ctx.now = new Date('2026-12-29T03:31:00Z');
    ctx.task.metadata.amsgJobId = 'epoch/2026-12-29@11';
    expect(JSON.stringify(await amsgHooks.onBeforeFire(ctx))).toContain('豆浆');
    for (const [key, value] of state) {
      expect(await resolveSullyCloudOwnership({ type: 'state', namespace: 'amsg:job', key, value }))
        .toMatchObject({ owner: { id: 'c' }, kind: 'job-input' });
    }
  });
  it('拒绝聊天凭据、提前触发、超时执行和撤回的输入', async () => {
    const { ctx, state } = await fixture();
    ctx.task.credRefs.chat = 'char:c/chat';
    expect(await amsgHooks.onBeforeFire(ctx)).toEqual({ skip: true });
    ctx.task.credRefs.chat = 'char:c/meal';
    ctx.now = new Date('2026-12-28T22:29:00Z');
    expect(await amsgHooks.onBeforeFire(ctx)).toEqual({ skip: true });
    ctx.now = new Date('2026-12-28T22:45:00Z');
    expect(await amsgHooks.onBeforeFire(ctx)).toEqual({ skip: true });
    state.clear();
    ctx.now = new Date('2026-12-28T22:33:00Z');
    expect(await amsgHooks.onBeforeFire(ctx)).toEqual({ skip: true });
  });
});
