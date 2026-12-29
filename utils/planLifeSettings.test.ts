// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AgreementApp from '../apps/AgreementApp';
import { getPlanLifePreferences } from './planLife';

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
