// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CharacterProfile, UserProfile } from '../types';
import { executeAgreementTool } from './agreementTools';
import { ContextBuilder } from './context';
import { DB } from './db';

const user = { name: '小羽' } as UserProfile;
const writer = {
  id: 'writer', name: '知秋', scheduleFeatureEnabled: true,
  customTimezoneEnabled: true, customTimezone: 'America/New_York',
} as CharacterProfile;
const friend = { ...writer, id: 'friend', name: '小雪' };
const changes: string[] = [];
const changed = (event: Event) => changes.push((event as CustomEvent).detail.charId);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-30T02:00:00Z')); // Still Dec 29 in New York.
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Plan context must stay local'));
  changes.length = 0;
  window.addEventListener('sully:agreements-changed', changed);
});
afterEach(async () => {
  window.removeEventListener('sully:agreements-changed', changed);
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const item of await DB.getAllAgreements()) await DB.deleteAgreement(item.id);
});

it('shares the character’s local-day entries with the schedule and chat exactly once', async () => {
  const item = { kind: 'schedule', title: '整理旅行相册', date: '2026-12-29', planned_time: '21:30' };
  const { agreement } = await executeAgreementTool('create_agreement', item, writer);
  await executeAgreementTool('create_agreement', { ...item, title: '寄出明信片', date: '2026-12-30' }, writer);
  await executeAgreementTool('create_agreement', { ...item, title: '整理胶卷' }, friend);
  expect(await ContextBuilder.buildCurrentScheduleContext(writer)).toContain('整理旅行相册（21:30）');
  const chat = await ContextBuilder.buildCoreContext(writer, user);
  expect(chat.match(/整理旅行相册/g)).toHaveLength(1);
  expect(chat).not.toMatch(/寄出明信片|整理胶卷/);
  await executeAgreementTool('delete_agreement', { agreement_id: agreement!.id }, writer);
  expect(await ContextBuilder.buildCurrentScheduleContext(writer)).not.toContain('整理旅行相册');
  expect(changes).toEqual([writer.id, writer.id, friend.id, writer.id]);
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps the full check-in history private and removes a finished plan from active chat context', async () => {
  const target = { kind: 'plan', title: '绘制街景画册' };
  const { agreement } = await executeAgreementTool('create_agreement', target, writer);
  const id = { agreement_id: agreement!.id };
  const first = { note: '画好草图', progress: 40 };
  const last = { note: '装订成册', progress: 100 };
  await executeAgreementTool('checkin_agreement', { ...id, ...first }, writer);
  expect((await executeAgreementTool('checkin_agreement', { ...id, ...last }, friend)).ok).toBe(false);
  expect(await ContextBuilder.buildCoreContext(writer, user)).toContain('绘制街景画册；进度：40%');
  expect(await ContextBuilder.buildCoreContext(friend, user)).not.toContain(target.title);
  vi.setSystemTime(new Date('2026-12-30T06:00:00Z')); // Cross midnight for the writer, not for UTC.
  await executeAgreementTool('checkin_agreement', { ...id, ...last }, writer);
  expect(await DB.getAgreementsByCharId(writer.id)).toMatchObject([{
    id: agreement!.id, status: 'archived', progress: 100, completedAt: Date.now(),
    checkins: [{ ...first, date: '2026-12-29' }, { ...last, date: '2026-12-30' }],
  }]);
  expect(await ContextBuilder.buildCoreContext(writer, user)).not.toContain(target.title);
  expect(changes).toEqual([writer.id, writer.id, writer.id]);
  expect(fetch).not.toHaveBeenCalled();
});
