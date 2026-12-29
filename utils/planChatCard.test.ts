// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Agreement, CharacterProfile, Message } from '../types';
import MessageItem from '../components/chat/MessageItem';
import { DB } from './db';
import { executeAgreementTool } from './agreementTools';

const char = { id: 'writer', name: '青禾' } as CharacterProfile;
const entry: Agreement = {
  id: 'journal-card', charId: char.id, title: '带泡沫胶带去封窗缝，一起跨年',
  kind: 'schedule', date: '2026-12-31', plannedTime: '19:00', description: '带好吃的过去。',
  createdAt: 1, updatedAt: 1, progress: 0, status: 'active',
};
let root: Root;
let host: HTMLElement;
const open = vi.fn();
const select = vi.fn();
const render = (snapshot: Partial<Agreement>, selectionMode = false, preview = false) => act(async () => {
  const msg: Message = {
    id: 3, charId: char.id, role: 'assistant', type: 'agreement_card', content: '', timestamp: 2,
    metadata: { agreement: snapshot },
  };
  root.render(React.createElement(MessageItem, {
    msg, selectionMode, isSelected: false, onToggleSelect: select,
    activeTheme: { id: 'test', name: 'test', user: {}, ai: {} } as any,
    charAvatar: '', userAvatar: '', charName: char.name, isFirstInGroup: true, isLastInGroup: true,
    onLongPress: vi.fn(), onReply: vi.fn(), onOpenAgreement: preview ? undefined : open,
  }));
});
const card = () => host.querySelector<HTMLButtonElement>('[data-card-kind=agreement_card] .plan-chat-note')!;
const waitText = (text: string) => vi.waitFor(async () => {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(card().textContent).toContain(text);
});

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Chat cards must stay local'));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  await DB.deleteAgreement(entry.id);
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('shows the bear, date and time for a schedule without a percentage, and opens the record', async () => {
  await DB.saveAgreement(entry);
  await render(entry);
  expect(card().querySelector('.plan-chat-bear svg')).toBeTruthy();
  expect(card().textContent).toContain('2026年12月31日 · 19:00');
  expect(card().textContent).toContain(entry.title);
  expect(card().textContent).not.toContain('%');
  expect(card().querySelector('[role=progressbar]')).toBeNull();
  card().click();
  expect(open).toHaveBeenCalledWith(entry.id, 'active');
  expect(fetch).not.toHaveBeenCalled();
});

it('refreshes the illustrated plan from its own local record and follows real chat check-ins without rewriting the snapshot', async () => {
  const old = { ...entry, kind: 'plan' as const, title: '旅行' };
  await DB.saveAgreement({ ...old, title: '旅行手帐', progress: 35 });
  await render(old);
  await waitText('35%');
  expect(card().querySelector('.plan-photo svg')).toBeTruthy();
  expect(card().textContent).toContain('旅行手帐');
  await act(async () => {
    await executeAgreementTool('checkin_agreement', { agreement_id: entry.id, progress: 100, note: '装订好了' }, char);
  });
  await waitText('100%');
  expect(card().textContent).toContain('已完成');
  card().click();
  expect(open).toHaveBeenCalledWith(entry.id, 'archived');
  expect(old.progress).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
});

it('never reads another character’s record or opens a deleted entry', async () => {
  await DB.saveAgreement({ ...entry, title: '隔壁的日程', charId: 'other' });
  await render(entry);
  await waitText('已删除');
  expect(card().textContent).toContain(entry.title);
  expect(card().textContent).not.toContain('隔壁');
  card().click();
  expect(open).not.toHaveBeenCalled();
});

it('keeps preview local and honors the chat selection mode', async () => {
  const read = vi.spyOn(DB, 'getAgreementById');
  await render({ kind: 'schedule', id: 'preview', title: '待办' }, false, true);
  expect(card().textContent).not.toContain('%');
  expect(card().textContent).not.toContain('undefined');
  expect(read).not.toHaveBeenCalled();
  await render(entry, true);
  card().click();
  expect(open).not.toHaveBeenCalled();
});
