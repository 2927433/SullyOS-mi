// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AgreementApp from '../apps/AgreementApp';
import { getPlanLifePreferences, readPlanLifeSettings, savePlanLifePreferences } from './planLife';

const os = vi.hoisted(() => ({
  activeCharacterId: 'a',
  characters: [
    { id: 'a', name: '青禾', scheduleFeatureEnabled: true },
    { id: 'b', name: '初夏', scheduleFeatureEnabled: false },
  ],
  apiPresets: [{ id: 'plan', name: '手帐专用', config: {
    baseUrl: 'https://example.test/v1', model: 'demo', apiKey: 'test-key-only',
  } }],
  addToast: vi.fn(),
}));
vi.mock('../context/OSContext', () => ({ useOS: () => os }));
vi.mock('./db', () => ({ DB: { getAgreementsByCharId: async () => [] } }));

let host: HTMLDivElement;
let root: Root;
const render = () => act(async () => { root.render(React.createElement(AgreementApp)); });
const click = (selector: string) => act(async () => { host.querySelector<HTMLElement>(selector)!.click(); });
const choose = (label: string, value: string) => act(async () => {
  const select = host.querySelector<HTMLSelectElement>('select[aria-label="' + label + '"]')!;
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
});
const save = () => host.querySelector<HTMLButtonElement>('dialog .plan-action')!;

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await render();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('only offers creation in auto mode and keeps each character’s consent separate', async () => {
  const selector = 'input[role="switch"][aria-label="允许自主制定计划"]';
  const toggle = () => host.querySelector<HTMLInputElement>(selector);
  await click('.plan-life-entry');
  expect(toggle()).toBeNull();
  await click('input[value="schedule"]');
  expect(toggle()).toBeNull();
  await click('input[value="auto"]');
  expect(toggle()?.checked).toBe(false);
  await click(selector);
  expect(save().disabled).toBe(true);
  await choose('独立 API 方案', 'plan');
  await click('dialog [aria-label="关闭"]');
  expect(getPlanLifePreferences('a').allowCreate).toBe(false);

  await click('.plan-life-entry');
  await click('input[value="auto"]');
  await choose('独立 API 方案', 'plan');
  await click(selector);
  await click('dialog .plan-action');
  expect(getPlanLifePreferences('a').allowCreate).toBe(true);
  await choose('切换角色手帐', 'b');
  await click('.plan-life-entry');
  await click('input[value="auto"]');
  expect(toggle()?.checked).toBe(false);
  await click('dialog [aria-label="关闭"]');

  await choose('切换角色手帐', 'a');
  await click('.plan-life-entry');
  expect(toggle()?.checked).toBe(true);
  await click('input[value="schedule"]');
  expect(toggle()).toBeNull();
  await click('dialog .plan-action');
  expect(readPlanLifeSettings('a')).toMatchObject({ mode: 'schedule', allowCreate: false, createSince: 0 });
  await click('.plan-life-entry');
  await click('input[value="auto"]');
  expect(toggle()?.checked).toBe(false);
});

it('leaves old notebooks and malformed opt-ins off without changing the review period', () => {
  const old = { mode: 'auto', presetId: 'plan', since: 1000, revision: 'existing' };
  for (const extra of [{}, { allowCreate: 'true', createSince: 1001 }, { allowCreate: true, createSince: null }]) {
    localStorage.setItem('sully:plan-life:a', JSON.stringify({ ...old, ...extra }));
    expect(readPlanLifeSettings('a')).toEqual({ ...old, allowCreate: false, createSince: 0 });
  }
});

it('tracks the latest creation opt-in independently and invalidates in-flight decisions on a change', () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
  const auto = { mode: 'auto', presetId: 'plan', allowCreate: true } as const;
  savePlanLifePreferences('a', { ...auto, allowCreate: false });
  const previous = readPlanLifeSettings('a');
  clock.mockReturnValue(2000);
  savePlanLifePreferences('a', auto);
  const on = readPlanLifeSettings('a');
  expect(on).toMatchObject({ ...auto, since: 1000, createSince: 2000 });
  expect(on.revision).not.toBe(previous.revision);
  clock.mockReturnValue(3000);
  savePlanLifePreferences('a', auto);
  expect(readPlanLifeSettings('a')).toEqual(on);
  savePlanLifePreferences('a', { ...auto, allowCreate: false });
  expect(readPlanLifeSettings('a')).toMatchObject({ since: 1000, createSince: 0, allowCreate: false });
  expect(readPlanLifeSettings('a').revision).not.toBe(on.revision);
  savePlanLifePreferences('a', auto);
  expect(readPlanLifeSettings('a')).toMatchObject({ since: 1000, createSince: 3000 });
  clock.mockReturnValue(4000);
  savePlanLifePreferences('a', { ...auto, presetId: 'other' });
  expect(readPlanLifeSettings('a')).toMatchObject({ since: 4000, createSince: 4000 });
  savePlanLifePreferences('a', { ...auto, mode: 'chat' });
  expect(readPlanLifeSettings('a')).toMatchObject({ allowCreate: false, createSince: 0 });
});

it('keeps mode changes local to a notebook and requires an explicit preset and save', async () => {
  await click('.plan-life-entry');
  expect(host.querySelector('dialog input:checked')?.getAttribute('value')).toBe('chat');
  expect(host.querySelector('dialog select')).toBeNull();
  await click('input[value="schedule"]');
  expect(save().disabled).toBe(true);
  await choose('独立 API 方案', 'plan');
  expect(save().disabled).toBe(false);
  expect(host.innerHTML).not.toContain('test-key-only');
  await click('dialog [aria-label="关闭"]');
  expect(getPlanLifePreferences('a').mode).toBe('chat');
  await click('.plan-life-entry');
  await click('input[value="schedule"]');
  await choose('独立 API 方案', 'plan');
  await click('dialog .plan-action');
  expect(host.querySelector('.plan-life-entry')?.textContent).toContain('日程联动');
  await choose('切换角色手帐', 'b');
  expect(host.querySelector('.plan-life-entry')?.textContent).toContain('聊天推进');
  await click('.plan-life-entry');
  await click('input[value="schedule"]');
  await choose('独立 API 方案', 'plan');
  expect(save().disabled).toBe(true);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('日程/情绪');
  await click('input[value="auto"]');
  await click('dialog .plan-action');
  expect(getPlanLifePreferences('a')).toMatchObject({ mode: 'schedule', presetId: 'plan' });
  expect(getPlanLifePreferences('b')).toMatchObject({ mode: 'auto', presetId: 'plan' });
});

it('never silently switches to another preset and still lets a character return to chat', async () => {
  await click('.plan-life-entry');
  await click('input[value="auto"]');
  await choose('独立 API 方案', 'plan');
  await click('dialog .plan-action');
  const original = os.apiPresets;
  try {
    os.apiPresets = [{ ...original[0], id: 'other' }];
    await render();
    expect(host.querySelector('.plan-life-entry')?.textContent).toContain('待选方案');
    await click('.plan-life-entry');
    expect(save().disabled).toBe(true);
    expect(host.querySelector<HTMLSelectElement>('dialog select')?.value).toBe('');
    await click('input[value="chat"]');
    await click('dialog .plan-action');
    expect(getPlanLifePreferences('a').mode).toBe('chat');
  } finally { os.apiPresets = original; }
});
