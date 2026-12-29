import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIConfig, CharacterProfile } from '../types';
import { ActiveMsgClient } from './activeMsgClient';
import { dispatchAmsgResult } from './amsgResults';
import { receiveCloudMeal } from './mealRuntime';
import { syncMealCloud, trackedMealCloudIds } from './mealCloud';

const setup = vi.hoisted(() => ({ mode: 'C', slots: {} as Record<string, { state: string }> }));
vi.mock('./meals', async importOriginal => ({
  ...await importOriginal<typeof import('./meals')>(),
  getMealPresetId: () => 'cheap',
  readMealBook: async () => ({ slots: setup.slots }),
  getMealPreferences: () => ({ mode: setup.mode }),
}));
vi.mock('./activeMsgStore', () => ({ ActiveMsgStore: {
  getGlobalConfig: async () => ({ workerUrl: 'https://test.invalid', userId: 'user', llmCredentialsSupported: true }),
} }));
vi.mock('./activeMsgClient', () => ({
  mayHaveCreatedBackgroundJob: () => false,
  ActiveMsgClient: {
    probeBackgroundJobSupportDetailed: vi.fn(async () => 'supported'),
    getRemotePushSubscription: vi.fn(async () => ({ exists: true })),
    syncBackgroundJobInputs: vi.fn(),
    cancelTask: vi.fn(),
    putLlmCredentials: vi.fn(),
    deleteLlmCredentials: vi.fn(),
    scheduleBackgroundJob: vi.fn(async (body) => ({ uuid: 't-' + body.jobId })),
  },
}));
vi.mock('./activeMsgRuntime', () => ({ catchUpMissedPushes: vi.fn() }));
vi.mock('./mealRuntime', () => ({ receiveCloudMeal: vi.fn() }));
const char = { id: 'm1', name: '小满', customTimezoneEnabled: true, customTimezone: 'Asia/Shanghai' } as CharacterProfile;
const api = { baseUrl: 'https://cheap.example/v1', model: 'cheap', apiKey: 'independent-key' } as APIConfig;
const sync = () => syncMealCloud(char, api, 'private-context');
const schedule = vi.mocked(ActiveMsgClient.scheduleBackgroundJob);
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime('2026-12-28T17:00:00Z'); // 上海 29 日凌晨 1 点
  setup.mode = 'C';
  setup.slots = {};
  localStorage.clear();
});
afterEach(() => { vi.useRealTimers(); localStorage.clear(); });

describe('吃咩离线预约', () => {
  it('凌晨预约当天五餐，相同背景并发重复同步不重传，角色上下文与独立凭据不落底账', async () => {
    const [slots] = await Promise.all([sync(), sync()]);
    expect(slots).toEqual(['06', '11', '15', '18', '22'].map(h => '2026-12-29@' + h));
    expect(schedule).toHaveBeenCalledTimes(5);
    expect(schedule.mock.calls[0][0]).toMatchObject({
      kind: 'meal-journal', firstSendTime: '2026-12-28T22:30:00.000Z',
      credRow: { credId: 'char:m1/meal', value: { apiKey: 'independent-key', primaryModel: 'cheap' } },
    });
    expect(ActiveMsgClient.syncBackgroundJobInputs).toHaveBeenCalledTimes(1);
    expect(trackedMealCloudIds()).toEqual(['m1']);
    expect(localStorage.getItem('sully:meal-jobs:m1')).not.toMatch(/private-context|independent-key/);
    await syncMealCloud(char, api, 'hidden');
    expect(ActiveMsgClient.syncBackgroundJobInputs).toHaveBeenCalledTimes(2);
    expect(schedule).toHaveBeenCalledTimes(5);
  });
  it('已到时段保留云端窗口，超时让本地兜底；后续只补新时段', async () => {
    await sync();
    vi.setSystemTime('2026-12-28T22:32:00Z');
    expect(await sync()).toContain('2026-12-29@06');
    vi.setSystemTime('2026-12-28T22:46:00Z');
    expect(await sync()).not.toContain('2026-12-29@06');
    expect(schedule).toHaveBeenCalledTimes(6);
    expect(schedule.mock.calls.at(-1)?.[0].firstSendTime).toBe('2026-12-29T22:30:00.000Z');
  });
  it('手动已记的当前餐撤销预约', async () => {
    await sync();
    vi.setSystemTime('2026-12-28T22:05:00Z');
    setup.slots['m1/2026-12-29@06'] = { state: 'done' };
    expect(await sync()).not.toContain('2026-12-29@06');
    expect(ActiveMsgClient.cancelTask).toHaveBeenCalledWith(expect.stringContaining('2026-12-29@06'));
  });
  it('换时区后按当地时间重排，不接受旧任务的回执', async () => {
    await sync();
    const oldEpoch = schedule.mock.calls[0][0].jobId.split('/')[0];
    const payload = { resultKind: 'meal-journal', charId: 'm1', slotKey: '2026-12-29@06',
      epoch: oldEpoch, time: '06:31', rawText: '{"meals":[]}' };
    expect(await dispatchAmsgResult(payload)).toBe(true);
    expect(receiveCloudMeal).toHaveBeenCalledWith('m1', payload.slotKey, '06:31', payload.rawText);
    const next = await syncMealCloud({ ...char, customTimezone: 'America/New_York' }, api, 'new');
    expect(next[0]).toBe('2026-12-28@15');
    expect(ActiveMsgClient.cancelTask).toHaveBeenCalledTimes(5);
    await dispatchAmsgResult(payload);
    expect(receiveCloudMeal).toHaveBeenCalledTimes(1);
  });
  it('旧 Worker、未登记订阅或无独立凭据不交云端', async () => {
    vi.mocked(ActiveMsgClient.probeBackgroundJobSupportDetailed).mockResolvedValueOnce('unsupported');
    expect(await sync()).toEqual([]);
    expect(await syncMealCloud(char, { ...api, model: '' }, 'hidden')).toEqual([]);
    vi.setSystemTime('2026-12-29T11:00:00Z');
    vi.mocked(ActiveMsgClient.getRemotePushSubscription).mockResolvedValueOnce({ exists: false, endpoint: null, updatedAt: null });
    expect(await sync()).toEqual([]);
    expect(ActiveMsgClient.syncBackgroundJobInputs).not.toHaveBeenCalled();
    expect(ActiveMsgClient.putLlmCredentials).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });
  it('退出 C 后只清吃咩任务、输入和凭据，失败保留记号直到清理成功', async () => {
    await sync();
    setup.mode = 'A';
    vi.mocked(ActiveMsgClient.cancelTask).mockRejectedValueOnce(new Error('offline'));
    await syncMealCloud(char, null, '');
    expect(trackedMealCloudIds()).toEqual(['m1']);
    expect(ActiveMsgClient.deleteLlmCredentials).toHaveBeenCalledWith({ credIds: ['char:m1/meal'] });
    expect(ActiveMsgClient.syncBackgroundJobInputs).toHaveBeenLastCalledWith('m1', [
      { key: 'meal:m1', input: null }, { key: 'meal-history:m1', input: null },
    ]);
    await syncMealCloud(char, null, '');
    expect(trackedMealCloudIds()).toEqual([]);
  });
});
