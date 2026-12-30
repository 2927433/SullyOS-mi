// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppID } from '../types';
import MealApp from '../apps/MealApp';
import { addLocalDays } from './localDate';
import { handleLocalBack } from './localBackHandlers';
import { getMealPreferences, getMealPresetId, setMealPresetId, setMealPreferences, mealClock, MEAL_EVENT, MEAL_LIBRARY_EVENT, type Meal } from './meals';

const fixtures = vi.hoisted(() => ({
  entries: [] as Meal[],
  os: {
    characters: [{ id: 'aa', name: '原野' }, { id: 'bb', name: '初夏' }],
    activeCharacterId: 'aa', userProfile: { name: '阿音' },
    apiPresets: [{ id: 'saved', name: '独立方案', config: { model: 'saved-model' } }],
    addToast: vi.fn(), closeApp: vi.fn(), openApp: vi.fn(), setActiveCharacterId: vi.fn(),
  },
  request: vi.fn().mockResolvedValue(0), share: vi.fn().mockResolvedValue(undefined),
  links: vi.fn(),
  photo: vi.fn(async (key: string) => 'data:image/jpeg;base64,' + key),
}));

vi.mock('../context/OSContext', () => ({ useOS: () => fixtures.os }));
vi.mock('./mealRuntime', () => ({ requestMeals: fixtures.request, shareMyMeal: fixtures.share }));
vi.mock('./db', () => ({ DB: { getAllTransactions: async () => [] } }));
vi.mock('../components/os/TokenImg', () => ({ default: ({ value }: {value: string}) => React.createElement('img', { src: value }) }));
vi.mock('./meals', async original => {
  const meals = await original<typeof import('./meals')>();
  return {
    ...meals,
    loadMeals: async () => fixtures.entries.slice(),
    loadMealPhoto: fixtures.photo,
    loadFavoriteMeals: async () => fixtures.entries.filter(m => m.favorite),
    setMealFavorite: async (id: string, favorite: boolean) => {
      fixtures.entries = fixtures.entries.map(m => m.id === id ? { ...m, favorite } : m);
      window.dispatchEvent(new Event(meals.MEAL_LIBRARY_EVENT));
    },
    saveMyMeal: async (value: Meal, link?: unknown) => {
      if (link) fixtures.links(link);
      fixtures.entries = [{ ...value, id: value.id || 'new' }, ...fixtures.entries.filter(m => m.id !== value.id)];
      window.dispatchEvent(new Event(meals.MEAL_EVENT));
    },
    deleteMeal: async (id: string) => {
      fixtures.entries = fixtures.entries.filter(m => m.id !== id);
      window.dispatchEvent(new Event(meals.MEAL_EVENT));
    },
  };
});

let host: HTMLDivElement;
let root: Root;
const render = () => act(async () => { root.render(React.createElement(MealApp)); });
const control = (label: string) => host.querySelector<HTMLInputElement>('[aria-label="' + label + '"]')!;
const click = async (label: string) => {
  const button = [...host.querySelectorAll('button')].find(el => el.textContent?.trim() === label || el.getAttribute('aria-label') === label);
  expect(button, '未找到按钮 ' + label).toBeDefined();
  await act(async () => { button!.click(); });
};
const change = (element: HTMLInputElement | HTMLSelectElement, text: string) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, text);
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
});
const back = () => act(async () => { expect(handleLocalBack()).toBe(true); });
const today = mealClock().date;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fixtures.entries = [];
  vi.clearAllMocks();
  localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('吃咩餐桌', () => {
  it('我的餐点按需同步，未勾选隐藏对象不保存，金额和可见性不写进分享字段', async () => {
    await render();
    await click('记一笔');
    await change(host.querySelector('input[placeholder]')!, '水果捞');
    const toggle = (name: string) => act(async () => {
      const label = [...host.querySelectorAll('.source-ledger label')].find(e => e.textContent?.includes(name));
      label!.querySelector<HTMLInputElement>('input')!.click();
    });
    await toggle('顺手记到存钱罐');
    await change(control('花了多少钱'), '23.50');
    await toggle('偷偷花钱');
    await click('保存记录');
    expect(fixtures.entries).toHaveLength(0);
    expect(host.textContent).toContain('想瞒着谁');
    await toggle('初夏');
    await click('保存记录');
    expect(fixtures.entries).toHaveLength(1);
    expect(fixtures.links).toHaveBeenCalledWith(expect.objectContaining({ amount: 23.5, hiddenFrom: ['bb'] }));
    expect(JSON.stringify(fixtures.entries)).not.toMatch(/hiddenFrom|amount/);
    expect(fixtures.request).not.toHaveBeenCalled();
  });
  it.each(['iPhone', 'Android'])('%s 记餐表单随可视区移动，键盘上方能输入、滚动和保存', async device => {
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(device);
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    try {
      await render();
      await click('记一笔');
      const dialog = host.querySelector('dialog')!;
      const body = dialog.querySelector<HTMLElement>('.meal-dialog-body')!;
      const food = dialog.querySelector<HTMLInputElement>('input[placeholder]')!;
      const note = dialog.querySelector('textarea')!;
      // The global keyboard touch lock allows gestures inside overflow-y-auto.
      expect(body.classList.contains('overflow-y-auto')).toBe(true);
      expect(body.contains(dialog.querySelector('button[type=submit]'))).toBe(false);
      vi.spyOn(body, 'getBoundingClientRect').mockReturnValue({ top: 70, bottom: 400, height: 330 } as DOMRect);
      vi.spyOn(food, 'getBoundingClientRect').mockReturnValue({ top: 330, bottom: 378, height: 48 } as DOMRect);
      vi.spyOn(note, 'getBoundingClientRect').mockReturnValue({ top: 440, bottom: 512, height: 72 } as DOMRect);
      food.focus();
      await frame();
      expect(dialog.style.getPropertyValue('--meal-toolbar')).toBe('0px');
      document.body.classList.add('ios-keyboard-open');
      viewport.height = 490;
      viewport.dispatchEvent(new Event('resize'));
      await frame();
      expect(dialog.style.getPropertyValue('--meal-height')).toBe('490px');
      expect(dialog.style.getPropertyValue('--meal-toolbar')).toBe(device === 'iPhone' ? '56px' : '0px');
      expect(body.scrollTop).toBe(0);
      viewport.offsetTop = 40;
      viewport.dispatchEvent(new Event('scroll'));
      await frame();
      expect(dialog.style.getPropertyValue('--meal-bottom')).toBe('530px');
      await change(food, '糖醋鸡柳');
      note.focus();
      await frame();
      expect(body.scrollTop).toBe(120);
      viewport.height = 270;
      viewport.dispatchEvent(new Event('resize'));
      await frame();
      expect(dialog.hasAttribute('data-compact')).toBe(true);
      viewport.height = 490;
      viewport.dispatchEvent(new Event('resize'));
      await frame();
      expect(dialog.hasAttribute('data-compact')).toBe(false);
      await click('保存记录');
      expect(fixtures.entries[0].food).toBe('糖醋鸡柳');
      document.body.classList.remove('ios-keyboard-open');
      viewport.height = 844;
      viewport.offsetTop = 0;
      viewport.dispatchEvent(new Event('resize'));
      await frame();
      expect(dialog.style.getPropertyValue('--meal-height')).toBe('490px');
    } finally {
      document.body.classList.remove('ios-keyboard-open');
      agent.mockRestore();
    }
  });

  it('只在主动点击时调用手动模式，独立预设、角色习惯和可见权限分别保存', async () => {
    await render();
    await click('TA 的餐桌');
    await click('设置独立 API');
    const api = host.querySelector<HTMLSelectElement>('.meal-paper select')!;
    await change(api, 'saved');
    expect(getMealPresetId()).toBe('saved');
    await act(async () => { control('惦记我').click(); control('聊天时记录').click(); });
    expect(getMealPreferences('aa')).toMatchObject({ mode: 'B', care: true, visible: true });
    await act(async () => control('看见我的餐桌').click());
    expect(getMealPreferences('aa')).toMatchObject({ care: false, visible: false });
    expect(control('惦记我').disabled).toBe(true);
    await change(control('选择角色'), 'bb');
    expect(getMealPreferences('bb')).toMatchObject({ mode: 'A', visible: true, care: false });
    await act(async () => control('自主记录').click());
    expect(host.textContent).toContain('主动消息 2.0');
    expect(host.textContent).toContain('推送订阅');
    await act(async () => control('手动记录').click());
    await click('完成');
    expect(fixtures.request).not.toHaveBeenCalled();
    await click('看看 TA 吃了什么');
    expect(fixtures.request).toHaveBeenCalledTimes(1);
    expect(fixtures.request).toHaveBeenCalledWith(fixtures.os.characters[1], fixtures.os.userProfile, fixtures.os.apiPresets, 'manual');
  });

  it('收藏本人和角色的餐点，按食物、日期及餐桌筛选，月度食记回看原记录', async () => {
    const date = addLocalDays(today, -45);
    const mine: Meal = { id: 'me', date: today, time: '00:00', kind: '饮品', milkTea: true, food: '椰椰奶茶' };
    fixtures.entries = [mine, { ...mine, id: 'aa', date, charId: 'aa', favorite: true, food: '古早奶茶' }];
    await render();
    await click('收藏 · 椰椰奶茶');
    await click('美味收藏');
    expect(host.querySelectorAll('.meal-record')).toHaveLength(2);
    await change(control('搜索收藏的食物'), '古早');
    expect(host.querySelector('.meal-record')?.textContent).toContain('原野');
    await change(control('按日期筛选收藏'), today);
    expect(host.querySelectorAll('.meal-record')).toHaveLength(0);
    await click('清除筛选');
    await change(control('按餐桌筛选收藏'), 'aa');
    await act(async () => host.querySelector<HTMLButtonElement>('.meal-record')!.click());
    expect(host.querySelector('.meal-actions')?.textContent).not.toContain('编辑');
    expect(host.querySelector('.meal-actions button')).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('dialog .meal-heart')!.click());
    expect(host.querySelector('dialog')).toBeNull();
    await back();
    await click('月度食记');
    expect(host.querySelector('.food-story-paper')?.textContent).toContain('椰椰奶茶');
    await act(async () => host.querySelector<HTMLButtonElement>('.food-story-paper button')!.click());
    expect(host.querySelector('dialog')?.textContent).toContain('椰椰奶茶');
    await back();
    await back();
    expect(host.querySelector('.meal-hero')).toBeTruthy();
    expect(fixtures.request).not.toHaveBeenCalled();
  });

  it.each([['水果', '西瓜'], ['甜品', '水果捞'], ['轻食', '蔬菜沙拉']])('新分类 %s 可以记录，只有水果进水果篮', async (kind, food) => {
    await render();
    await click('记一笔');
    await click(kind);
    await change(host.querySelector('input[placeholder]')!, food);
    await click('保存记录');
    expect(fixtures.entries[0]).toMatchObject({ kind, food });
    await click('月度食记');
    const basket = host.querySelector('.food-story-basket');
    expect(basket?.textContent).toContain(kind === '水果' ? '吃了 1 次水果，最爱 西瓜' : '小羊在等第一颗水果');
    if (kind === '水果') {
      await act(async () => basket!.querySelector('button')!.click());
      expect(host.querySelector('dialog')?.textContent).toContain(food);
    }
    expect(fixtures.request).not.toHaveBeenCalled();
  });

  it('手填奶茶、阻止未来时间，分享至所选角色，编辑和删除不调用生成', async () => {
    await render();
    await click('记一杯');
    await change(host.querySelector('input[placeholder]')!, '乌龙奶茶');
    await change(host.querySelector('input[type=date]')!, addLocalDays(today, 1));
    await click('保存记录');
    expect(fixtures.entries).toHaveLength(0);
    await change(host.querySelector('input[type=date]')!, today);
    await click('保存记录');
    expect(fixtures.entries[0]).toMatchObject({ food: '乌龙奶茶', kind: '饮品', cups: 1, milkTea: true });
    expect(host.querySelector('.meal-stats')?.textContent).toContain('乌龙奶茶');
    await act(async () => host.querySelector<HTMLButtonElement>('.meal-record')!.click());
    await click('发给 TA');
    await change(control('选择角色'), 'bb');
    expect(fixtures.share).not.toHaveBeenCalled();
    await click('发送这张餐点卡');
    expect(fixtures.share).toHaveBeenCalledWith(fixtures.entries[0], fixtures.os.characters[1]);
    expect(fixtures.os.setActiveCharacterId).toHaveBeenCalledWith('bb');
    expect(fixtures.os.openApp).toHaveBeenCalledWith(AppID.Chat);
    await act(async () => host.querySelector<HTMLButtonElement>('.meal-record')!.click());
    await click('编辑');
    await change(host.querySelector('input[placeholder]')!, '茉莉奶茶');
    await click('保存记录');
    expect(fixtures.entries).toHaveLength(1);
    expect(fixtures.entries[0].food).toBe('茉莉奶茶');
    await act(async () => host.querySelector<HTMLButtonElement>('.meal-record')!.click());
    await click('删除');
    await click('确认删除');
    expect(fixtures.entries).toHaveLength(0);
    expect(fixtures.request).not.toHaveBeenCalled();
  });

  it('聊天卡进入对应角色和日期，仅按需加载照片，角色记录无法编辑或代发', async () => {
    const date = addLocalDays(today, -2);
    const record: Meal = { id: 'one', date, time: '07:09', kind: '早餐', food: '烤吐司', charId: 'bb', photo: 'de01' };
    fixtures.entries = [record, { ...record, id: 'two', charId: 'aa', food: '煎蛋', photo: 'de02' }];
    localStorage.setItem('sully:meal-focus', JSON.stringify({ id: record.id, charId: record.charId, date }));
    await render();
    expect(localStorage.getItem('sully:meal-focus')).toBeNull();
    expect(host.querySelector('dialog')?.textContent).toContain('烤吐司');
    expect(host.textContent).not.toMatch(/煎蛋|编辑|发给 TA/);
    expect(fixtures.photo).toHaveBeenCalledWith('de01');
    expect(fixtures.photo).not.toHaveBeenCalledWith('de02');
    await click('放大照片');
    expect(host.querySelectorAll('dialog')).toHaveLength(2);
    await back();
    await back();
    expect(host.querySelector('dialog')).toBeNull();
    expect(control('查看谁的日历').value).toBe('bb');
    await act(async () => { fixtures.entries = []; window.dispatchEvent(new Event(MEAL_EVENT)); });
    expect(host.textContent).not.toContain('烤吐司');
  });
});

describe('吃咩 · 往日补记入口', () => {
  it('昨天先展示已存记录，明确点击才补记，然后选日期保留当前角色和昨天', async () => {
    const yesterday = addLocalDays(today, -1);
    setMealPresetId('saved');
    setMealPreferences('aa', { ...getMealPreferences('aa'), mode: 'C' });
    const old: Meal = { id: 'old', charId: 'aa', date: yesterday, time: '08:00', kind: '早餐', food: '栗子包' };
    fixtures.entries = [old, { ...old, id: 'current', date: today, food: '今天的豆浆' }];
    await render();
    await click('TA 的餐桌');
    expect(host.textContent).toContain('今天的豆浆');
    await click('昨天');
    expect(host.textContent).toContain('栗子包');
    expect(host.textContent).not.toContain('今天的豆浆');
    expect(fixtures.request).not.toHaveBeenCalled();
    fixtures.request.mockImplementationOnce(async () => {
      fixtures.entries.push({ ...old, id: 'late', time: '18:00', kind: '晚餐', food: '炖鱼' });
      window.dispatchEvent(new Event(MEAL_LIBRARY_EVENT));
      return 1;
    });
    await click('请 TA 补记昨天');
    expect(fixtures.request).toHaveBeenCalledWith(fixtures.os.characters[0], fixtures.os.userProfile,
      fixtures.os.apiPresets, 'manual', yesterday);
    expect(host.textContent).toContain('炖鱼');
    await click('选日期');
    expect(control('查看谁的日历').value).toBe('aa');
    expect(host.textContent).toContain('炖鱼');
    await click('上个月');
    expect(fixtures.request).toHaveBeenCalledTimes(1);
    await click('请 TA 补记');
    expect(fixtures.request).toHaveBeenLastCalledWith(fixtures.os.characters[0], fixtures.os.userProfile,
      fixtures.os.apiPresets, 'manual', addLocalDays(yesterday.slice(0, 7) + '-01', -1));
    await change(control('查看谁的日历'), '');
    expect(host.textContent).not.toContain('请 TA 补记');
    expect(fixtures.share).not.toHaveBeenCalled();
  });

  it('从日历切换角色后，补记使用日历所选角色，独立方案缺失只进设置', async () => {
    await render();
    await click('饮食日历');
    await change(control('查看谁的日历'), 'bb');
    await click('上个月');
    await click('设置独立 API');
    expect(fixtures.request).not.toHaveBeenCalled();
    expect(control('选择角色').value).toBe('bb');
    await change(host.querySelector<HTMLSelectElement>('.meal-paper select')!, 'saved');
    await click('完成');
    await click('请 TA 补记');
    expect(fixtures.request).toHaveBeenCalledWith(fixtures.os.characters[1], fixtures.os.userProfile,
      fixtures.os.apiPresets, 'manual', addLocalDays(today.slice(0, 7) + '-01', -1));
  });
});
