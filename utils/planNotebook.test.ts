// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Agreement, CharacterProfile } from '../types';
import AgreementApp from '../apps/AgreementApp';
import { executeAgreementTool } from './agreementTools';
import { getLocalDateKey } from './localDate';

const fixtures = vi.hoisted(() => ({
  os: {
    characters: [{ id: 'a', name: '青禾' }, { id: 'b', name: '初夏' }],
    activeCharacterId: 'a', closeApp: vi.fn(), addToast: vi.fn(),
  },
  rows: [] as Agreement[],
}));
vi.mock('../context/OSContext', () => ({ useOS: () => fixtures.os }));
vi.mock('./db', () => ({
  DB: {
    getAgreementsByCharId: async (id: string) => fixtures.rows.filter(row => row.charId === id),
    saveAgreement: async (value: Agreement) => {
      fixtures.rows = [value, ...fixtures.rows.filter(row => row.id !== value.id)];
    },
    deleteAgreement: async (id: string) => { fixtures.rows = fixtures.rows.filter(row => row.id !== id); },
  },
}));

const plan: Agreement = {
  id: 'sketch', charId: 'a', kind: 'plan', title: '画一组风景', status: 'active', progress: 35,
  checkins: [{ id: 'one', date: '2026-12-27', note: '第一张线稿', progress: 35 }],
  createdAt: 1000, updatedAt: 2000,
};
let host: HTMLDivElement;
let root: Root;
const render = () => act(async () => { root.render(React.createElement(AgreementApp)); });
const detail = () => host.querySelector('dialog[open]')!;
const click = async (text: string) => {
  const button = [...host.querySelectorAll('button')].find(b => b.textContent?.includes(text));
  expect(button, text).toBeDefined();
  await act(async () => { button!.click(); });
};
const progress = (value: number) => expect(host.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe(String(value));
const advance = (index: number, id: string) => act(async () => {
  await executeAgreementTool('checkin_agreement', {
    agreement_id: id, progress: 60, note: '完成上色',
  }, fixtures.os.characters[index] as CharacterProfile);
});

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  fixtures.rows = [plan];
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('opens a stale chat shortcut on the current archive page with every check-in', async () => {
  fixtures.rows = [{ ...plan, status: 'archived', progress: 100, checkins: [
    ...plan.checkins!, { id: 'two', date: '2026-12-29', note: '交稿', progress: 100 },
  ] }];
  localStorage.setItem('sully:agreement-focus', JSON.stringify({ id: plan.id, tab: 'active' }));
  await render();
  expect(localStorage.getItem('sully:agreement-focus')).toBeNull();
  expect(host.querySelector('nav [aria-current=page]')?.textContent).toBe('归档');
  expect(detail().textContent).toContain(plan.title);
  expect([...detail().querySelectorAll('li p')].map(el => el.textContent)).toEqual(['第一张线稿', '交稿']);
  await click('恢复进行');
  progress(99);
  expect(fixtures.rows[0].checkins).toHaveLength(2);
});

it('changes notebooks and only refreshes the open detail for its owner’s chat updates', async () => {
  fixtures.rows.push({ ...plan, id: 'book', charId: 'b', title: '画一本童书' });
  await render();
  expect(host.textContent).not.toContain('画一本童书');
  await act(async () => {
    const select = host.querySelector('select')!;
    select.value = 'b';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(host.textContent).not.toContain(plan.title);
  await click('画一本童书');
  await advance(0, plan.id);
  expect(detail().textContent).not.toContain('完成上色');
  await advance(1, 'book');
  expect(detail().textContent).toContain('完成上色');
  progress(60);
});

it('allows title edits while leaving progress and recorded work to the character', async () => {
  await render();
  await click(plan.title);
  expect(detail().textContent).not.toContain('打卡');
  await click('编辑');
  expect(detail().querySelector('input[type=number],input[type=range]')).toBeNull();
  await act(async () => {
    const title = detail().querySelector('input[placeholder]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(title, '海边写生');
    title.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click('保存计划');
  expect(fixtures.rows).toMatchObject([{ ...plan, title: '海边写生', updatedAt: expect.any(Number) }]);
  expect(host.textContent).toContain('海边写生');
});

it('cannot overwrite a newer chat check-in by saving an old draft', async () => {
  await render();
  await click(plan.title);
  await click('编辑');
  await advance(0, plan.id);
  await click('保存计划');
  expect(fixtures.os.addToast).toHaveBeenCalledWith(expect.stringContaining('有变化'), 'info');
  progress(60);
  expect(fixtures.rows[0].checkins).toHaveLength(2);
});

it('separates an early stop from completion and resumes with unchanged progress', async () => {
  await render();
  await click(plan.title);
  await click('结束计划');
  expect(fixtures.rows[0]).toMatchObject({ status: 'completed', progress: 35, completedAt: expect.any(Number) });
  expect(host.textContent).toContain('已结束');
  expect(host.textContent).not.toContain('DONE');
  await click(plan.title);
  await click('恢复进行');
  expect(fixtures.rows[0]).toMatchObject({ status: 'active', completedAt: undefined, checkins: plan.checkins });
  progress(35);
});

it('keeps today in time order and leaves other dates and unscheduled entries accessible', async () => {
  const today = getLocalDateKey();
  fixtures.rows = ['18:00', '10:30', '8:15', '23:00', '待定', '次日'].map((title, index) => ({
    ...plan, id: title, title: '预约' + title, kind: 'schedule', checkins: [], progress: 0,
    date: index < 4 ? today : index === 5 ? '2099-01-01' : undefined,
    plannedTime: index < 4 ? title : undefined,
  }));
  await render();
  const times = () => [...host.querySelectorAll('time')].map(el => el.textContent);
  expect(times()).toEqual(['8:15', '10:30', '18:00']);
  expect(host.textContent).toContain('还有 1 条今日安排');
  await click('全部日程');
  expect(times()).toEqual(['8:15', '10:30', '18:00', '23:00', '待定', '待定']);
  expect(host.textContent).toContain('预约次日');
  expect(host.textContent).toContain('日期待定');
});

it('retains the uploaded cover and real check-ins until deletion is confirmed', async () => {
  fixtures.rows = [{ ...plan, cover: 'data:image/png;base64,AAAA' }];
  await render();
  expect(host.querySelector('.plan-photo img')?.getAttribute('src')).toBe(fixtures.rows[0].cover);
  await click(plan.title);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  try {
    const remove = () => act(async () => detail().querySelector<HTMLButtonElement>('[aria-label="删除"]')!.click());
    await remove();
    expect(fixtures.rows[0].checkins).toEqual(plan.checkins);
    await remove();
    expect(fixtures.rows).toEqual([]);
    expect(host.textContent).not.toContain(plan.title);
  } finally { confirm.mockRestore(); }
});
