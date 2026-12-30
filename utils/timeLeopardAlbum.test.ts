// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Anniversary, CharacterProfile } from '../types';
import AnniversarySpace from '../components/schedule/AnniversarySpace';
import { DB } from './db';
import { handleLocalBack } from './localBackHandlers';
import { renderAnniversaryContext } from './sharedAnniversaries';

const people = [{ id: 'a', name: '阿音' }, { id: 'b', name: '小夏' }] as CharacterProfile[];
const first: Anniversary = {
  id: 'a1', charId: 'a', title: '我们的第一场雪', date: '2024-02-29', note: '下课后牵着手一路走回家',
  repeatYearly: true, source: 'character', category: 'relationship', aiThought: '下个冬天也一起走。',
};
const second: Anniversary = { id: 'b1', charId: 'b', title: '旧车站', date: '2027-06-20', category: 'meeting' };
const changed = vi.fn(), thought = vi.fn(), jumped = vi.fn(), error = vi.fn();
function Harness({ fromCalendar = false }) {
  const [selectedId, onSelect] = useState('a');
  const [adding, setAdding] = useState(false);
  const [entries, setEntries] = useState([first, second]);
  const [jumpId, setJumpId] = useState(fromCalendar ? first.id : '');
  return React.createElement('main', {className: 'tp-app'},
    React.createElement('button', {onClick: () => setAdding(true)}, '记一笔'),
    React.createElement(AnniversarySpace, {
      characters: people, entries, selectedId, onSelect, today: '2026-02-27', adding,
      onCloseAdd: () => setAdding(false), onChanged: vi.fn(), onThought: thought, onError: error,
      jumpId, onJumped: () => { jumped(); setJumpId(''); },
      onMutated: (before, after) => {
        changed(before, after);
        setEntries(previous => {
          const remaining = previous.filter(e => e.id !== before?.id);
          return after ? [...remaining, after] : remaining;
        });
      },
    }),
  );
}
let host: HTMLDivElement, root: Root;
const get = (selector: string) => host.querySelector<HTMLElement>(selector)!;
const render = (fromCalendar = false) => act(async () => {root.render(React.createElement(Harness, {fromCalendar}));});
const click = async (text: string) => {
  const candidates = host.querySelector('dialog') ?? host;
  const button = [...candidates.querySelectorAll('button')].find(b => b.textContent?.includes(text) || b.getAttribute('aria-label') === text);
  expect(button, text).toBeDefined();
  await act(async () => {button!.click();});
};
const change = (label: string, value: string) => act(async () => {
  const el = get('[aria-label="' + label + '"]');
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles: true}));
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn());
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => {root.unmount();});
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('按角色和原始日期展示，闰年周年倒计时与相伴天数各自计算，寄语仅点按时请求', async () => {
  await render(true);
  expect(jumped).toHaveBeenCalledTimes(1);
  expect(get('dialog').textContent).toContain('在一起的第 730 天');
  expect(get('dialog').textContent).toContain('2026-02-28');
  expect(get('dialog').textContent).toContain('距 2 周年还有 1 天');
  expect(get('dialog').textContent).toContain(first.note);
  expect(get('dialog').textContent).toContain(first.aiThought);
  expect(host.textContent).not.toContain(second.title);
  expect(thought).not.toHaveBeenCalled();
  await click('再写一封');
  expect(thought).toHaveBeenCalledTimes(1);
  expect(thought).toHaveBeenCalledWith(first);
  await act(async () => {handleLocalBack();});
  expect(get('dialog')).toBeNull();
  await change('搜索纪念日', '没有的故事');
  expect(host.textContent).not.toContain(first.title);
  await change('纪念手账角色', 'b');
  expect(host.textContent).toContain(second.title);
  expect(host.textContent).not.toContain(first.title);
  await change('纪念日分类', 'birthday');
  expect(host.textContent).not.toContain(second.title);
  expect(fetch).not.toHaveBeenCalled();
});

it('编辑保存故事和压缩封面，封面不进入生成上下文，移给其他角色时不带走寄语', async () => {
  await render(true);
  const cover = 'data:image/jpeg;base64,SECRET_COVER';
  const blobUrl = vi.fn(() => 'blob:private');
  const revoke = vi.fn();
  vi.stubGlobal('URL', {createObjectURL: blobUrl, revokeObjectURL: revoke});
  vi.stubGlobal('Image', class {
    naturalWidth = 4000;
    naturalHeight = 3000;
    decode() {return Promise.resolve();}
  });
  const draw = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({drawImage: draw, fillRect: vi.fn()} as unknown as ReturnType<HTMLCanvasElement['getContext']>);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(cover);
  const save = vi.spyOn(DB, 'saveAnniversary').mockResolvedValue();
  await click('编辑与补充');
  await change('纪念日备注', '那天带了两把伞');
  const upload = get('input[type=file]');
  await act(async () => {
    Object.defineProperty(upload, 'files', {value: [new File(['photo'], 'memory.png', {type: 'image/png'})]});
    upload.dispatchEvent(new Event('change', {bubbles: true}));
  });
  expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 600);
  expect(revoke).toHaveBeenCalledWith('blob:private');
  await click('保存这一天');
  const saved = save.mock.calls[0][0];
  expect(saved).toMatchObject({id: first.id, note: '那天带了两把伞', cover, aiThought: first.aiThought});
  expect(get('dialog img').getAttribute('src')).toEqual(cover);
  expect(renderAnniversaryContext([saved], 'a')).not.toContain('SECRET_COVER');
  expect(changed).toHaveBeenCalledWith(first, saved);
  await click('编辑与补充');
  await click('移除照片');
  await change('所属角色', 'b');
  await click('保存这一天');
  expect(save.mock.calls[1][0]).toMatchObject({charId: 'b', cover: undefined, aiThought: undefined, source: 'user'});
  expect(get('dialog').textContent).not.toContain(first.aiThought);
  expect(thought).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it('手动新增、失败保留草稿、删除确认与二级返回', async () => {
  const save = vi.spyOn(DB, 'saveAnniversary').mockRejectedValueOnce(new Error('storage')).mockResolvedValue();
  const remove = vi.spyOn(DB, 'deleteAnniversary').mockResolvedValue();
  vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  await render();
  await click('记一笔');
  await click('保存这一天');
  expect(save).not.toHaveBeenCalled();
  await change('纪念日名称', '一起看冰灯');
  await click('保存这一天');
  expect(get('dialog').textContent).toContain('草稿保留');
  await click('保存这一天');
  const saved = save.mock.calls[1][0];
  expect(saved).toMatchObject({title: '一起看冰灯', date: '2026-02-27', charId: 'a', source: 'user'});
  await click('编辑与补充');
  await change('纪念日名称', '未保存的输入');
  await act(async () => {expect(handleLocalBack()).toEqual(true);});
  expect(get('dialog').textContent).toContain('一起看冰灯');
  await click('删除');
  expect(remove).not.toHaveBeenCalled();
  await click('删除');
  expect(remove).toHaveBeenCalledWith(saved.id);
  expect(changed).toHaveBeenCalledWith(saved, null);
  expect(host.textContent).not.toContain(saved.title);
  expect(thought).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
