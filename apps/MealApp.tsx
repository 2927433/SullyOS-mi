import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BowlFood, Bread, CalendarDots, Camera, CaretDown, CaretLeft, CaretRight, Check,
  Coffee, Cookie, ForkKnife, GearSix, MoonStars, PaperPlaneTilt, PencilSimple,
  Basket, Cake, Heart, Leaf, OrangeSlice, Tag, Notebook, Plus, Trash, Users, X,
} from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import TokenImg from '../components/os/TokenImg';
import { useLocalDateKey } from '../hooks/useLocalDateKey';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { isIOSDevice } from '../utils/iosStandalone';
import { type CharacterProfile, AppID } from '../types';
import { processImage } from '../utils/file';
import { addLocalDays, getLocalDateKey, parseLocalDateKey } from '../utils/localDate';
import { resolveCharTimeZone, tzShortLabel } from '../utils/timezone';
import {
  MEAL_EVENT, MEAL_LIBRARY_EVENT, deleteMeal, loadFavoriteMeals, setMealFavorite, getMealPreferences, getMealPresetId, loadMealPhoto, loadMeals,
  mealClock, saveMyMeal, setMealPreferences, setMealPresetId, teaStats,
  type Meal, type MealPreferences,
} from '../utils/meals';
import { requestMeals, shareMyMeal } from '../utils/mealRuntime';
import './MealApp.css';
import MealMonthly from './MealMonthly';
import MealPantry from './MealPantry';
import MealReclassify from './MealReclassify';

const tabs = [
  { id: 'mine', title: '我的餐桌', Icon: BowlFood },
  { id: 'theirs', title: 'TA 的餐桌', Icon: Users },
  { id: 'calendar', title: '饮食日历', Icon: CalendarDots },
] as const;
const kinds = { 早餐: Bread, 午餐: BowlFood, 晚餐: ForkKnife, 夜宵: MoonStars, 零食: Cookie, 饮品: Coffee, 水果: OrangeSlice, 甜品: Cake, 轻食: Leaf } satisfies Record<Meal['kind'], unknown>;
const examples: Partial<Record<Meal['kind'], string>> = { 饮品: '茉莉鲜奶茶', 水果: '冰镇西瓜', 甜品: '芒果水果捞', 轻食: '鸡胸肉沙拉' };
const modes = {
  A: ['手动记录', '只有点「看看 TA 吃了什么」才会记录。'],
  B: ['聊天时记录', '私聊时顺手记下已经吃过的餐点。'],
  C: ['自主记录', '平时也会按自己的生活节奏记下餐点。'],
} as const;
const weekdays = '一二三四五六日';
type Tab = typeof tabs[number]['id'];
type Draft = Omit<Meal, 'id'> & { id?: string };
type Panel = { page: 'edit'; draft: Draft } | { page: 'detail' | 'send' | 'delete'; id: string };
const focusKey = 'sully:meal-focus';
function getFocus(): Pick<Meal, 'id' | 'charId' | 'date'> | undefined {
  try {
    const entry = JSON.parse(localStorage.getItem(focusKey) || 'null');
    if (entry?.id && parseLocalDateKey(entry.date)) return entry;
  } catch { /* 忽略过期的卡片定位。 */ }
}
const dateLabel = (date: string) => {
  const d = parseLocalDateKey(date)!;
  return d.getMonth() + 1 + ' 月 ' + d.getDate() + ' 日 · 周' + weekdays[(d.getDay() + 6) % 7];
};
const mealKind = (hour: number): Meal['kind'] =>
  hour < 5 ? '夜宵' : hour < 11 ? '早餐' : hour < 15 ? '午餐' : hour < 17 ? '零食' : hour < 22 ? '晚餐' : '夜宵';

function Lamb() {
  return <svg aria-hidden="true" className="meal-lamb" viewBox="0 0 165 143" fill="none" stroke="#815139" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
    <ellipse cx="82" cy="131" rx="66" ry="7" fill="#bc733d" opacity=".16" stroke="none" />
    <path d="M11 67v11m-5-5h10m126-53v12m-6-6h12" stroke="#d99547" />
    <path d="M19 47c-14-10-2-18 3-11 7-9 16 2-3 11Z" fill="#ed925e" stroke="none" />
    <path d="M47 78C17 91 26 132 54 127q7 8 22 2h27c22 8 38-35 11-49" fill="#fffdf2" />
    <path d="M31 57c-8-9-1-23 10-24-3-10 11-19 19-15 2-11 19-14 26-7 7-7 22-3 24 8 14-4 23 8 20 18 11 4 12 16 5 25 6 10 0 23-12 24-5 11-20 13-29 7H66c-10 5-23 1-25-8-13-1-19-17-10-28Z" fill="#fffdf2" />
    <path d="M43 45C28 42 9 55 17 63c9 10 20 0 26-8m82-9c15-4 33 11 25 19-10 9-20-2-25-8" fill="#f4be8b" />
    <path d="M42 58q4-23 23-23h36q20 2 22 25c4 23-14 30-41 30S38 81 42 58Z" fill="#ffe2bf" />
    <path d="M50 33c-8 10 2 20 15 14 5 10 23 8 27-2 7 9 22 6 23-7" fill="#fffdf2" />
    <path d="M72 26q5-8 12-2t-3 8" stroke="#ebd7b8" />
    <path d="M61 60v3m43-3v3" strokeWidth="5.7" stroke="#593724"/>
    <path d="M76 67q2 6 7 0 5 6 7 0" />
    <path d="M53 70h6m48 0h6" stroke="#f29f85" strokeWidth="6" />
    <path d="M52 94c0-9 6-12 12-11 4-10 16-11 20-5 7-5 16-1 18 5q11-1 12 11" fill="#fff" />
    <path d="M68 89q-2-13 12-11 11 1 9 11" stroke="#fff" fill="#fbb741" />
    <path d="m97 85 4 3m6-1-3 2" stroke="#82a36f" />
    <path d="M72 124v7h23v-8m-48-30c1 24 15 34 35 34 23 0 36-12 37-34Z" fill="#ee905b" />
    <path d="M50 99h66m-42 10h.5m8 4h.5m8-4h.5" stroke="#fff1c6" strokeWidth="3" />
    <path d="M43 102c-1-12 12-13 15-4s-10 17-15 4Zm79 0c1-12-12-13-15-4s10 17 15 4Z" fill="#ffe2bf" />
    <path d="m131 127 9-21m-4 5c-4-5 0-19 7-19 10-1 5 21-7 19Z" fill="#fff9dd" />
  </svg>;
}

function TeaCup() {
  return <svg aria-hidden="true" width="40" height="45" viewBox="0 0 40 48" fill="none" stroke="#845537" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
    <path d="M20 16 26 2h4l-6 16" fill="#f3a480"/>
    <path d="m6 13 4 28q0 4 10 4t10-4l4-28Z" fill="#fff8e8"/>
    <path d="M9.5 22c9 3 13-5 21-2l-2.6 20q-8 5-16 0Z" stroke="none" fill="#d9a870"/>
    <rect x="4" y="10" width="32" height="6" rx="3" fill="#fddba1"/>
    <path d="M15 37h.1m5-5h.1m.5 7h.1m4-3h.1" strokeWidth="4.2"/>
    <path d="m13 21 1 7" stroke="#fff"/>
  </svg>;
}

function CharacterPicker({ selected, onSelect, includeMe }: {
  selected?: CharacterProfile; onSelect: (id: string) => void; includeMe?: boolean;
}) {
  const { characters } = useOS();
  return <label className="meal-picker">
    {selected?.avatar ? <TokenImg value={selected.avatar} alt="" /> : <BowlFood size={26} weight="duotone" />}
    <select aria-label={includeMe ? '查看谁的日历' : '选择角色'} value={selected?.id || ''} onChange={e => onSelect(e.target.value)}>
      {includeMe && <option value="">我的餐桌</option>}
      {characters.map(char => <option key={char.id} value={char.id}>{char.name}</option>)}
    </select>
    <CaretDown size={16} weight="bold"/>
  </label>;
}

function MonthGrid({ day, today, rows, select }: {
  day: string; today: string; rows: Meal[]; select: (day: string) => void;
}) {
  const first = day.slice(0, 7) + '-01';
  const date = parseLocalDateKey(first)!;
  const next = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  const count = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const marked = new Set(rows.map(meal => meal.date));
  const boba = new Set(rows.filter(meal => meal.milkTea).map(meal => meal.date));
  return <section className="meal-paper meal-month" aria-label="选择日期">
    <div className="meal-row">
      <h2>{date.getFullYear()} 年 {date.getMonth() + 1} 月</h2>
      <button className="meal-link" onClick={() => select(today)}>今天</button>
      <button aria-label="上个月" onClick={() => select(addLocalDays(first, -1))}><CaretLeft /></button>
      <button aria-label="下个月" disabled={getLocalDateKey(next) > today} onClick={() => select(getLocalDateKey(next))}><CaretRight /></button>
    </div>
    <div className="meal-days">
      {[...weekdays].map(w => <span key={w}>{w}</span>)}
      {Array.from({ length: count }, (_, index) => {
        const key = addLocalDays(first, index);
        return <button key={key} aria-label={key + (marked.has(key) ? ' 有记录' : '') + (boba.has(key) ? ' 有奶茶' : '')}
          style={index ? undefined : { gridColumnStart: (date.getDay() + 6) % 7 + 1 }}
          disabled={key > today} aria-pressed={key === day} aria-current={key === today ? 'date' : undefined}
          onClick={() => select(key)}>{index + 1}
          <span>{marked.has(key) && <i/>}{boba.has(key) && <i/>}</span>
        </button>;
      })}
    </div>
    <div className="meal-legend"><i/> 有记录 <i/> 喝了奶茶</div>
  </section>;
}

const libraryTitles = { favorites: '美味收藏', monthly: '月度食记', pantry: '小羊的储藏室', reclassify: '整理旧分类' };

function MealHeart({ meal }: { meal: Meal }) {
  const { addToast } = useOS();
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (busy) return;
    setBusy(true);
    try { await setMealFavorite(meal.id, !meal.favorite); }
    catch (e) { addToast(e instanceof Error ? e.message : '这次没能保存收藏。', 'error'); }
    finally { setBusy(false); }
  }
  return <button type="button" className="meal-heart" aria-pressed={!!meal.favorite}
    aria-label={(meal.favorite ? '取消收藏 · ' : '收藏 · ') + meal.food} disabled={busy} onClick={toggle}>
    <Heart size={22} weight={meal.favorite ? 'fill' : 'regular'}/>
  </button>;
}

function MealFavorites({ entries, initialOwner, onOpen, onZoom }: {
  entries?: Meal[]; initialOwner?: string; onOpen: (id: string) => void; onZoom: (src: string) => void;
}) {
  const { characters } = useOS();
  const [who, setWho] = useState(initialOwner || '*');
  const [date, setDate] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(12);
  const [images, setImages] = useState(new Map<string, string | undefined>());
  const found = useMemo(() => entries?.filter(m => m.favorite && (who === '*' || (m.charId || '') === who)
    && (!date || date === m.date) && m.food.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)) || [], [entries, who, date, search]);
  const visible = useMemo(() => found.slice(0, limit), [found, limit]);
  useEffect(() => { setLimit(12); }, [who, date, search]);
  useEffect(() => {
    let alive = true;
    const keys = visible.map(m => m.photo).filter((s): s is string => !!s);
    Promise.all(keys.map(async key => [key, await loadMealPhoto(key).catch(() => undefined)] as const))
      .then(pairs => { if (alive) setImages(new Map(pairs)); });
    return () => { alive = false; };
  }, [visible]);
  const filtered = !!(date || search || who !== '*');
  return <>
    <section className="meal-paper meal-stack meal-filters">
      <input type="search" aria-label="搜索收藏的食物" placeholder="找找那天吃过的好味道" value={search} onChange={e => setSearch(e.target.value)} />
      <div className="meal-two">
        <select aria-label="按餐桌筛选收藏" value={who} onChange={e => setWho(e.target.value)}>
          <option value="*">全部餐桌</option><option value="">我的餐桌</option>
          {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input aria-label="按日期筛选收藏" type="date" value={date} onChange={e => setDate(e.target.value)}/>
      </div>
    </section>
    <div className="meal-row">
      <h2>喜欢的味道 · {found.length}</h2>
      {filtered && <button className="meal-link" onClick={() => { setWho('*'); setDate(''); setSearch(''); }}>清除筛选</button>}
    </div>
    <MealList rows={visible.map(m => m.photo ? { ...m, photo: images.get(m.photo) } : m)}
      caption={row => row.date + ' · ' + (row.charId ? characters.find(c => c.id === row.charId)?.name || '往日餐桌' : '我')}
      onOpen={onOpen} onZoom={onZoom}
      empty={!entries ? '正在翻开收藏…' : filtered ? '没有找到这份味道，换个条件试试吧。' : '点一下餐点旁的小爱心，就能把它留在这里。'} />
    {limit < found.length && <button className="meal-link" onClick={() => setLimit(n => n + 12)}>再翻一页</button>}
  </>;
}

function MealList({ rows, onOpen, onZoom, empty, caption }: {
  caption?: (meal: Meal) => string;
  rows: Meal[]; onOpen: (id: string) => void; onZoom: (src: string) => void; empty: string;
}) {
  if (!rows.length) return <div className="meal-empty"><ForkKnife weight="duotone" size={28}/>{empty}</div>;
  return <div className="meal-paper meal-list">{rows.map(row => {
    const Icon = kinds[row.kind] || BowlFood;
    return <article key={row.id}>
      {row.photo ? <button className="meal-thumb" onClick={() => onZoom(row.photo!)} aria-label={'放大照片 · ' + row.food}>
        <TokenImg value={row.photo} alt="" loading="lazy" />
      </button> : <span className="meal-marker"><Icon weight="duotone" size={24}/></span>}
      <button className="meal-record" onClick={() => onOpen(row.id)}>
        {caption && <small>{caption(row)}</small>}
        <span>{row.kind} · {row.time}</span>
        <b>{row.food}</b>
        {row.note && <small>{row.note}</small>}
      </button>
      <MealHeart meal={row} />
    </article>;
  })}</div>;
}

function MealEditor({ initial, onSaved, onZoom, originalPhoto }: {
  originalPhoto?: string;
  initial: Draft; onSaved: (date: string) => void; onZoom: (src: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const change = (patch: Partial<Draft>) => setValue(old => ({ ...old, ...patch }));
  const today = useLocalDateKey();
  const drink = value.kind === '饮品';
  async function readPhoto(file: File | undefined) {
    if (!file) return;
    setError('');
    setReading(true);
    try {
      if (file.type === 'image/gif') throw new Error('请选一张静态照片。');
      change({ photo: await processImage(file, { maxWidth: 1080, forceJpeg: true, quality: .8 }) });
    } catch (e) {
      setError(e instanceof Error ? e.message : '没有读到照片，再试一次吧。');
    } finally { setReading(false); }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (reading || saving) return;
    if (!value.food.trim()) return setError('先写下吃了什么吧。');
    const now = mealClock();
    if (!value.date || !value.time || value.date + value.time > now.date + now.time) {
      return setError('只能记录已经吃过的餐点，请检查日期和时间。');
    }
    setSaving(true);
    try {
      const { kind, date, time, food, note, photo, id, milkTea, sugar, ice, size, cups } = value;
      await saveMyMeal({
        id, kind, date, time, food: food.trim(), note: note?.trim(), photo: id && photo === initial.photo ? originalPhoto : photo,
        ...(drink ? { milkTea: milkTea ?? food.includes('奶茶'), sugar, ice, size, cups: cups || 1 } : {}),
      });
      onSaved(date);
    } catch (e) {
      setError(e instanceof Error ? e.message : '没有保存好，再试一次吧。');
      setSaving(false);
    }
  }
  return <form className="meal-editor" onSubmit={save}>
    <div className="meal-dialog-body meal-stack overflow-y-auto">
      <div className="meal-kinds">{(Object.keys(kinds) as Meal['kind'][]).map(kind => {
        const Icon = kinds[kind];
        return <button key={kind} type="button" aria-pressed={value.kind === kind} onClick={() => change({ kind })}>
          <Icon size={19} weight="duotone"/>{kind}
        </button>;
      })}</div>
      <label>{drink ? '喝了什么' : '吃了什么'}
        <input required maxLength={120} value={value.food} onChange={e => change({ food: e.target.value })}
          placeholder={'比如，' + (examples[value.kind] || '番茄鸡蛋面')} />
      </label>
      <div className="meal-two">
        <label>日期<input required type="date" value={value.date} max={today} onChange={e => change({ date: e.target.value })}/></label>
        <label>时间<input required type="time" value={value.time} onChange={e => change({ time: e.target.value })}/></label>
      </div>
      {drink && <>
        <label className="meal-row">计入奶茶杯数
          <input type="checkbox" checked={value.milkTea ?? value.food.includes('奶茶')} onChange={e => change({ milkTea: e.target.checked })}/>
        </label>
        <div className="meal-two">
          <label>甜度<select value={value.sugar || ''} onChange={e => change({ sugar: e.target.value })}>
            <option value="">不填</option>
            {['无糖', '微糖', '三分糖', '半糖', '七分糖', '全糖'].map(it => <option key={it}>{it}</option>)}
          </select></label>
          <label>温度<select value={value.ice || ''} onChange={e => change({ ice: e.target.value })}>
            <option value="">不填</option>
            {['正常冰', '少冰', '去冰', '常温', '温', '热'].map(it => <option key={it}>{it}</option>)}
          </select></label>
          <label>杯型<select value={value.size || ''} onChange={e => change({ size: e.target.value })}>
            <option value="">不填</option>
            {['小杯', '中杯', '大杯', '超大杯'].map(it => <option key={it}>{it}</option>)}
          </select></label>
          <label>杯数<select value={value.cups || 1} onChange={e => change({ cups: Number(e.target.value) })}>
            {Array.from({ length: 10 }, (_, n) => <option key={n} value={n + 1}>{n + 1} 杯</option>)}
          </select></label>
        </div>
      </>}
      <label>随手记 <small>选填</small>
        <textarea rows={2} maxLength={300} value={value.note || ''} onChange={e => change({ note: e.target.value })} placeholder="味道怎么样，和谁一起吃的……"/>
      </label>
      <div className="meal-row">
        {value.photo && <button type="button" className="meal-thumb" onClick={() => onZoom(value.photo!)} aria-label="放大照片"><TokenImg value={value.photo} alt="食物照片"/></button>}
        <label className="meal-file">
          <Camera size={19} />{reading ? '读取中…' : value.photo ? '换张照片' : '加张照片'}
          <input type="file" accept="image/*" disabled={reading || saving}
            onChange={e => { void readPhoto(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {value.photo && <button type="button" aria-label="移除照片" disabled={reading || saving} className="meal-link" onClick={() => change({ photo: undefined })}><Trash size={20}/></button>}
      </div>
    </div>
    <div className="meal-save">
      {error && <p role="alert">{error}</p>}
      <button className="meal-primary" disabled={reading || saving} type="submit"><Check weight="bold"/>{saving ? '保存中…' : '保存记录'}</button>
    </div>
  </form>;
}

type ToggleField = 'visible' | 'images' | 'share' | 'care';
const toggleOptions: { key: ToggleField; title: string; tip: string; limit?: 'shareLimit' | 'imageLimit' | 'careLimit' }[] = [
  { key: 'visible', title: '看见我的餐桌', tip: '私聊时能看到我今天的餐点、奶茶和水果统计、近七天午餐时间概况，也能按需回看往日记录。' },
  { key: 'care', title: '惦记我', tip: '依照性格和近况，想起时才问问我吃得怎么样。', limit: 'careLimit' },
  { key: 'share', title: '分享自己的餐点', tip: '想分享时，可以给我发一张餐点卡。', limit: 'shareLimit' },
  { key: 'images', title: '给分享的餐点配图', tip: '发餐点卡时，可用系统里的生图服务配图。', limit: 'imageLimit' },
];

function Settings({ character, select, preset, onPresetChange }: {
  character?: CharacterProfile; select: (id: string) => void; preset: string; onPresetChange: (id: string) => void;
}) {
  const { apiPresets } = useOS();
  const active = apiPresets.find(p => p.id === preset);
  return <div className="meal-stack">
    <section className="meal-paper meal-stack">
      <label>吃咩独立 API
        <select value={active?.id || ''} onChange={e => onPresetChange(e.target.value)}>
          <option value="">暂不使用</option>
          {apiPresets.map(p => <option key={p.id} value={p.id}>{p.group ? p.group + ' · ' : ''}{p.name} · {p.config.model}</option>)}
        </select>
      </label>
      <p>{!active && (preset ? '原方案已失效。' : '请选择系统中保存的 API 方案。')}吃咩只用这里选定的文字模型，手动记自己的餐点不调用 API。</p>
    </section>
    {character ? <>
      <h2>每个人的习惯</h2>
      <CharacterPicker selected={character} onSelect={select}/>
      <Preferences key={character.id} charId={character.id}/>
    </> : <p className="meal-empty">添加角色后，就能为 TA 设置记录习惯。</p>}
  </div>;
}

function Preferences({ charId }: {charId: string}) {
  const { addToast } = useOS();
  const [prefs, setPrefs] = useState(() => getMealPreferences(charId));
  const change = (patch: Partial<MealPreferences>) => {
    const next = { ...prefs, ...patch };
    try {
      setMealPreferences(charId, next);
      setPrefs(next);
    } catch { addToast('设置没有保存，请检查本机存储空间。', 'error'); }
  };
  return <>
    <section className="meal-paper meal-stack">
      <h3>怎么记</h3>
      {(Object.keys(modes) as MealPreferences['mode'][]).map(mode =>
        <label className="meal-row" key={mode}>
          <span>{modes[mode][0]}<small>{modes[mode][1]}</small></span>
          <input type="radio" name="meal-mode" aria-label={modes[mode][0]} checked={prefs.mode === mode} onChange={() => change({ mode })} />
        </label>)}
      {prefs.mode === 'C' && <p className="meal-hint">关页后继续记录，需要更新主动消息 2.0 后端并启用推送订阅。每次最多预约接下来 5 个时段，重新打开后续排。未接通时，在小手机打开时记录。</p>}
    </section>
    <section className="meal-paper meal-stack">
      <h3>餐桌互动</h3>
      {toggleOptions.filter(item => item.key !== 'images' || prefs.share).map(({ key, title, tip, limit }) => <div key={key} className="meal-option">
        <label className="meal-row"><span>{title}<small>{tip}</small></span>
          <input type="checkbox" role="switch" checked={prefs[key]} disabled={key === 'care' && !prefs.visible}
            aria-label={title} onChange={e => change(key === 'visible' && !e.target.checked
              ? { visible: false, care: false } : { [key]: e.target.checked })} />
        </label>
        {key === 'care' && !prefs.visible && <small>开启「看见我的餐桌」后可用。</small>}
        {limit && prefs[key] && <label className="meal-row">每天最多
          <select aria-label={title + '每天最多'} value={prefs[limit]} onChange={e => change({ [limit]: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} 次</option>)}
          </select>
        </label>}
        {key === 'images' && prefs.images && <label className="meal-row">生图服务
          <select value={prefs.provider} onChange={e => change({ provider: e.target.value as MealPreferences['provider'] })}>
            <option value="nai">NovelAI</option><option value="gpt">GPT</option>
          </select>
        </label>}
      </div>)}
      {(prefs.share || prefs.care) && <>
        <h3>免打扰时段 <small>按我的时间</small></h3>
        <div className="meal-two">
          <label>开始<input type="time" value={prefs.quietStart} onChange={e => e.target.value && change({ quietStart: e.target.value })} /></label>
          <label>结束<input type="time" value={prefs.quietEnd} onChange={e => e.target.value && change({ quietEnd: e.target.value })} /></label>
        </div>
      </>}
    </section>
  </>;
}

// Modal dialogs live in the browser top layer, outside the phone shell's keyboard resize.
function fitMealEditor(dialog: HTMLDialogElement) {
  const viewport = window.visualViewport;
  const body = dialog.querySelector<HTMLElement>('.meal-dialog-body')!;
  const ios = isIOSDevice();
  let frame = 0;
  const sync = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (viewport && (viewport.scale > 1 || viewport.height <= 150)) return;
      const height = viewport?.height || window.innerHeight;
      const bottom = height + (viewport?.offsetTop || 0);
      dialog.style.setProperty('--meal-height', height + 'px');
      dialog.style.setProperty('--meal-bottom', bottom + 'px');
      dialog.toggleAttribute('data-compact', height < 340);
      // The floating previous/next/done bar can overlay the bottom of the iOS visual viewport.
      dialog.style.setProperty('--meal-toolbar', ios && document.body.classList.contains('ios-keyboard-open') ? '56px' : '0px');
      const field = document.activeElement;
      if (!(field instanceof HTMLElement) || !body.contains(field)) return;
      const area = body.getBoundingClientRect();
      const box = field.getBoundingClientRect();
      const gap = Math.min(8, Math.max(0, (area.height - box.height) / 2));
      if (box.top < area.top + gap || box.height > area.height) body.scrollTop += box.top - area.top - gap;
      else if (box.bottom > area.bottom - gap) body.scrollTop += box.bottom - area.bottom + gap;
    });
  };
  sync();
  dialog.addEventListener('focusin', sync);
  viewport?.addEventListener('resize', sync);
  viewport?.addEventListener('scroll', sync);
  window.addEventListener('resize', sync);
  return () => {
    cancelAnimationFrame(frame);
    dialog.removeEventListener('focusin', sync);
    viewport?.removeEventListener('resize', sync);
    viewport?.removeEventListener('scroll', sync);
    window.removeEventListener('resize', sync);
  };
}

function Modal({ title, close, children, editor }: { title: string; close: () => void; children: React.ReactNode; editor?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    const cleanup = editor ? fitMealEditor(element) : undefined;
    return () => { cleanup?.(); element.close(); };
  }, [editor]);
  return <dialog ref={dialog} className="meal-dialog" aria-label={title} onCancel={e => { e.preventDefault(); close(); }}>
    <div className="meal-dialog-head meal-row"><h2>{title}</h2>
      <button className="meal-icon" aria-label="关闭" onClick={close}><X size={18}/></button>
    </div>
    {editor ? children : <div className="meal-dialog-body overflow-y-auto">{children}</div>}
  </dialog>;
}

function MealDetails({ meal, change, onZoom }: {
  meal: Meal; change: (panel: Panel) => void; onZoom: (src: string) => void;
}) {
  return <div className="meal-stack">
    {meal.photo && <button className="meal-photo" aria-label="放大照片" onClick={() => onZoom(meal.photo!)}>
      <TokenImg value={meal.photo} alt={meal.food}/>
    </button>}
    <div>
      <small>{meal.date}　{meal.time}</small>
      <div className="meal-row"><h2>{meal.food}</h2><MealHeart meal={meal}/></div>
      {meal.kind === '饮品' && <p>{[meal.size, meal.sugar, meal.ice, meal.cups && meal.cups + ' 杯'].filter(Boolean).join(' · ')}</p>}
    </div>
    {meal.note && <p className="meal-note">{meal.note}</p>}
    <div className="meal-row meal-actions">
      {meal.favorite ? <small>已收藏，取消后可删除</small>
        : <button className="meal-link" onClick={() => change({ page: 'delete', id: meal.id })}><Trash size={18}/>删除</button>}
      {!meal.charId && <>
        <button className="meal-link" onClick={() => change({ page: 'edit', draft: meal })}><PencilSimple size={18}/>编辑</button>
        <button className="meal-primary" onClick={() => change({ page: 'send', id: meal.id })}><PaperPlaneTilt size={18}/>发给 TA</button>
      </>}
    </div>
  </div>;
}

export default function MealApp() {
  const { characters, activeCharacterId, apiPresets, userProfile, addToast, closeApp, setActiveCharacterId, openApp } = useOS();
  const [focus] = useState(getFocus);
  const [tab, setTab] = useState<Tab>(focus ? 'calendar' : 'mine');
  const [charId, setCharId] = useState(focus?.charId || activeCharacterId);
  const [owner, setOwner] = useState(focus?.charId || '');
  const [historyDay, setHistoryDay] = useState(focus?.date);
  const [showYesterday, setShowYesterday] = useState(false);
  const [settings, setSettings] = useState(false);
  const [library, setLibrary] = useState<keyof typeof libraryTitles | null>(null);
  const [month, setMonth] = useState('');
  const [storyOwner, setStoryOwner] = useState('');
  const [preset, setPreset] = useState(getMealPresetId);
  const [entries, setEntries] = useState<Meal[]>();
  const [panel, setPanel] = useState<Panel | null>(focus ? { page: 'detail', id: focus.id } : null);
  const [preview, setPreview] = useState('');
  const [checking, setChecking] = useState('');
  const [pending, setPending] = useState(false);
  const [recipientId, setRecipientId] = useState('');
  const content = useRef<HTMLDivElement>(null);
  const character = characters.find(c => c.id === charId) || characters[0];
  const prefs = character && getMealPreferences(character.id);
  const ready = apiPresets.some(p => p.id === preset);
  const recipient = characters.find(c => c.id === recipientId) || character;
  const theirs = tab === 'theirs';
  const calendar = tab === 'calendar';
  const currentOwner = theirs ? character?.id : calendar ? owner || undefined : undefined;
  const tableChar = characters.find(c => c.id === currentOwner);
  const timezone = resolveCharTimeZone(tableChar);
  const today = useLocalDateKey(timezone);
  const yesterday = addLocalDays(today, -1);
  const day = theirs && showYesterday ? yesterday : calendar && historyDay && historyDay <= today ? historyDay : today;
  const past = day < today;
  const dateTitle = (day.slice(0, 4) !== today.slice(0, 4) ? day.slice(0, 4) + ' 年 ' : '') + dateLabel(day);
  const shownMonth = library === 'monthly' ? month : day.slice(0, 7);
  const weekFrom = !library && tab === 'mine' && today.slice(-2) < '07' ? addLocalDays(today, -6) : undefined;
  const rows = useMemo(() => entries?.filter(m => m.charId === currentOwner) || [], [entries, currentOwner]);
  const stats = useMemo(() => teaStats(rows, today), [rows, today]);
  const current = useMemo(() => rows.filter(m => m.date === day).sort((a, b) => a.time.localeCompare(b.time)), [rows, day]);
  const target = panel && panel.page !== 'edit' ? entries?.find(m => m.id === panel.id) : undefined;
  const [photos, setPhotos] = useState<Map<string, string | undefined>>(new Map());
  useEffect(() => {
    let alive = true;
    const keys = new Set(library || settings ? [] : current.map(m => m.photo));
    keys.add(target?.photo);
    const requested = [...keys].filter((key): key is string => !!key);
    Promise.all(requested.map(async key => [key, await loadMealPhoto(key).catch(() => undefined)] as const))
      .then(pairs => { if (alive) setPhotos(new Map(pairs)); });
    return () => { alive = false; };
  }, [current, target?.photo, library, settings]);
  const resolvePhoto = (m: Meal) => m.photo ? { ...m, photo: photos.get(m.photo) } : m;
  const daily = current.map(resolvePhoto);
  const loadingPhoto = target?.photo && !photos.has(target.photo);
  const selected = target && resolvePhoto(target);

  useEffect(() => {
    localStorage.removeItem(focusKey);
    setEntries(undefined);
    if (settings) return;
    let seq = 0;
    const refresh = async () => {
      const request = ++seq;
      try {
        const all = library === 'favorites' ? await loadFavoriteMeals() : await loadMeals(false, shownMonth, weekFrom);
        if (request === seq) setEntries(all);
      } catch {
        if (request === seq) { setEntries([]); addToast('餐桌暂时打不开，请稍后再试。', 'error'); }
      }
    };
    void refresh();
    window.addEventListener(MEAL_EVENT, refresh);
    window.addEventListener(MEAL_LIBRARY_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      seq++;
      window.removeEventListener(MEAL_EVENT, refresh);
      window.removeEventListener(MEAL_LIBRARY_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [library, shownMonth, weekFrom, settings]);

  useEffect(() => {
    if (library === 'favorites' && entries && panel?.page === 'detail' && !target) setPanel(null);
  }, [library, entries, panel, target]);

  function closePanel() {
    if (pending) return;
    if (panel?.page === 'send' || panel?.page === 'delete') setPanel({ page: 'detail', id: panel.id });
    else setPanel(null);
  }

  useLocalBackHandler(() => { setSettings(false); return true; }, 20, settings);
  useLocalBackHandler(() => { setLibrary(null); return true; }, 23, !!library);
  useLocalBackHandler(() => { closePanel(); return true; }, 30, !!panel);
  useLocalBackHandler(() => { setPreview(''); return true; }, 40, !!preview);
  useEffect(() => { if (content.current) content.current.scrollTop = 0; }, [tab, settings, library]);

  function navigate(next: Tab) {
    if (next === 'calendar' && tab !== next) {
      setOwner(currentOwner || '');
      setHistoryDay(theirs && past ? day : undefined);
    } else if (next === 'theirs' && !theirs) {
      setShowYesterday(false);
    }
    setTab(next);
  }

  function compose(tea = false) {
    const now = mealClock();
    setPanel({ page: 'edit', draft: {
      food: '', date: day, time: now.time, kind: tea ? '饮品' : mealKind(Number(now.time.slice(0, 2))),
      milkTea: tea || undefined,
    } });
  }

  async function checkMeals() {
    if (!tableChar || checking) return;
    if (!ready) { otherSettings(); return; }
    setChecking(tableChar.id + '/' + day);
    try {
      const count = past
        ? await requestMeals(tableChar, userProfile, apiPresets, 'manual', day)
        : await requestMeals(tableChar, userProfile, apiPresets, 'manual');
      const label = past ? dateTitle + ' · ' + tableChar.name : tableChar.name;
      addToast(count ? label + ' 记下了 ' + count + ' 笔' : past ? label + ' 没有更多餐点了。' : '这会儿还没有新餐点。', 'info');
    } catch (e) {
      addToast(e instanceof Error ? e.message : '暂时没能更新餐桌。', 'error');
    } finally { setChecking(''); }
  }

  async function removeOrSend(action: 'send' | 'delete') {
    if (!selected || pending || (action === 'send' && (!recipient || selected.charId))) return;
    setPending(true);
    try {
      if (action === 'delete') {
        await deleteMeal(selected.id);
        addToast('已删除这条记录', 'info');
      } else {
        await shareMyMeal(selected, recipient);
        setActiveCharacterId(recipient.id);
        openApp(AppID.Chat);
      }
      setPanel(null);
    } catch (e) {
      addToast(e instanceof Error ? e.message : '没能完成，请再试一次。', 'error');
    } finally { setPending(false); }
  }

  const missing = !selected && panel?.page !== 'edit';
  const title = panel?.page === 'edit' ? panel.draft.id ? '编辑记录' : '记一笔'
    : missing ? '餐桌记录' : panel?.page === 'delete' ? '删除这条记录？' : panel?.page === 'send' ? '发送到私聊' : selected?.kind || '';
  const otherSettings = () => {
    setSettings(true);
    if (currentOwner) setCharId(currentOwner);
  };

  const backfill = tableChar && past && <button className={calendar ? 'meal-link' : 'meal-primary'}
    disabled={!!checking || !entries} onClick={checkMeals}>
    {!ready ? '设置独立 API' : checking === tableChar.id + '/' + day ? '正在补记…'
      : theirs ? '请 TA 补记昨天' : '请 TA 补记'}
  </button>;

  return <div className="meal-app">
    <header className="meal-header">
      <button className="meal-icon" aria-label="返回" onClick={library ? () => setLibrary(null) : settings ? () => setSettings(false) : closeApp}>
        <CaretLeft size={21} weight="bold"/>
      </button>
      <h1>{library ? libraryTitles[library] : settings ? '餐桌设置' : '吃咩'}</h1>
      {library ? <span/> : settings ? <button className="meal-link" onClick={() => setSettings(false)}>完成</button>
        : <button className="meal-icon" aria-label="餐桌设置" onClick={otherSettings}><GearSix size={23}/></button>}
    </header>
    <main ref={content} className="meal-scroll overflow-y-auto">
      <div className="meal-page">
        {library === 'pantry' ? <MealPantry characters={characters}/> : library === 'reclassify' ? <MealReclassify/> : library === 'monthly' ?
          <MealMonthly entries={entries || []} month={month} owner={storyOwner} characters={characters}
            onMonth={setMonth} onOwner={setStoryOwner} onOpen={id => setPanel({ page: 'detail', id })}/>
          : library === 'favorites' ? <MealFavorites entries={entries} initialOwner={currentOwner}
            onOpen={id => setPanel({ page: 'detail', id })} onZoom={setPreview}/>
          : settings ? <>
          <button className="meal-pantry-link" onClick={() => setLibrary('pantry')}>
            <Basket weight="duotone" size={26}/><b>小羊的储藏室</b><small>归档 · 清理 · 导出</small><CaretRight size={15}/>
          </button>
          <button className="meal-pantry-link" onClick={() => setLibrary('reclassify')}>
            <Tag weight="duotone" size={26}/><b>整理旧分类</b><small>从零食里找水果捞</small><CaretRight size={15}/>
          </button>
          <Settings character={character} select={setCharId} preset={preset} onPresetChange={id => {
          try { setMealPresetId(id); setPreset(id); }
          catch { addToast('没有保存好 API 方案。', 'error'); }
        }} /></> : <>
          {tab === 'mine' && <>
            <section className="meal-hero">
              <div>
                <p>{dateLabel(today)}</p>
                <h2>{daily.length ? '今天的好味道' : '今天吃点咩？'}</h2>
                <button className="meal-primary" onClick={() => compose()}><Plus weight="bold" size={18}/>记一笔</button>
              </div>
              <Lamb/>
            </section>
            <section className="meal-paper meal-tea">
              <div><TeaCup/><h2>奶茶小记</h2>
                <button className="meal-link" onClick={() => compose(true)}><Plus size={15} weight="bold"/>记一杯</button>
              </div>
              <div className="meal-stats">
                <span>本周<b>{stats.week} <em>杯</em></b></span>
                <span>本月<b>{stats.month} <em>杯</em></b></span>
                <span>本月最爱<b>{stats.favorite || '还没尝过'}</b></span>
              </div>
            </section>
          </>}
          {theirs && (character ? <>
            <CharacterPicker selected={character} onSelect={id => { setCharId(id); setShowYesterday(false); }}/>
            <div role="group" aria-label="查看 TA 的餐桌日期" className="meal-day-switch">
              <button aria-pressed={!past} onClick={() => setShowYesterday(false)}>今天</button>
              <button aria-pressed={past} onClick={() => setShowYesterday(true)}>昨天</button>
              <button onClick={() => navigate('calendar')}><CalendarDots size={17}/>选日期</button>
            </div>
            <section className="meal-hero">
              <div>
                <p>{dateTitle}{timezone ? ' · ' + tzShortLabel(timezone) : ''}</p>
                <h2>{modes[prefs.mode][0]}</h2>
                <button className="meal-link" onClick={otherSettings}>调整习惯<CaretRight/></button>
              </div>
              <Lamb/>
            </section>
            {past ? backfill : !ready || prefs.mode === 'A' ? <button className="meal-primary" disabled={!!checking} onClick={checkMeals}>
              {!ready ? '设置独立 API' : checking === character.id + '/' + day ? '正在看看…' : '看看 TA 吃了什么'}
            </button> : <p className="meal-hint">{modes[prefs.mode][1]}</p>}
          </> : <p className="meal-empty">等添加了角色，再来看看 TA 吃了什么吧。</p>)}
          {calendar && <>
            <CharacterPicker includeMe selected={characters.find(c => c.id === owner)} onSelect={id => { setOwner(id); setHistoryDay(undefined); }}/>
            <MonthGrid day={day} today={today} rows={rows} select={setHistoryDay}/>
          </>}
          {(!theirs || character) && <div className="meal-two meal-shortcuts">
            <button onClick={() => setLibrary('favorites')}><Heart weight="duotone" size={21}/>美味收藏</button>
            <button onClick={() => {
              setMonth(day.slice(0, 7)); setStoryOwner(currentOwner || ''); setLibrary('monthly');
            }}><Notebook weight="duotone" size={21}/>月度食记</button>
          </div>}
          {(!theirs || character) && <section>
            <div className="meal-row meal-heading">
              <h2>{calendar ? dateTitle : past ? '昨天的餐桌' : '今天的餐桌'}</h2>
              {calendar && (owner ? backfill : <button className="meal-link" onClick={() => compose()}><Plus size={16}/>补记</button>)}
              {tab === 'mine' && <button className="meal-link" onClick={() => navigate('calendar')}>往日记录<CaretRight size={14}/></button>}
            </div>
            <MealList rows={daily} onOpen={id => setPanel({ page: 'detail', id })} onZoom={setPreview}
              empty={!entries ? '正在翻开餐桌…' : past && tableChar ? 'TA 这一天还没留下餐点。' : calendar ? '这一天没有记录。' : theirs ? 'TA 今天还没记下餐点。' : '第一口好味道，留在这里吧。'} />
          </section>}
        </>}
      </div>
    </main>
    {!library && !settings && <nav className="meal-nav" aria-label="吃咩">
      {tabs.map(({ id, title, Icon }) => <button key={id} aria-current={id === tab ? 'page' : undefined} onClick={() => navigate(id)}>
        <Icon size={25} weight={id === tab ? 'duotone' : 'regular'}/>{title}
      </button>)}
    </nav>}
    {panel && <Modal key={panel.page} title={title} close={closePanel} editor={panel.page === 'edit'}>
      {panel.page === 'edit' ? <MealEditor initial={panel.draft} originalPhoto={entries?.find(m => m.id === panel.draft.id)?.photo} onZoom={setPreview} onSaved={date => {
        if (!library && (calendar || date !== today)) { setOwner(''); setHistoryDay(date); setTab('calendar'); }
        setPanel(null);
        addToast('记好啦', 'success');
      }} /> : !selected || loadingPhoto ? <p>{entries && !loadingPhoto ? '这条记录已经不在餐桌上了。' : '正在翻开记录…'}</p>
        : panel.page === 'detail' ? <MealDetails meal={selected} onZoom={setPreview} change={next => {
          if (next.page === 'send') setRecipientId(character?.id || '');
          setPanel(next);
        }} />
        : panel.page === 'send' ? recipient ? <div className="meal-stack">
          <CharacterPicker selected={recipient} onSelect={setRecipientId}/>
          <p>{selected.time} · {selected.food}</p>
          <button className="meal-primary" disabled={pending} onClick={() => void removeOrSend('send')}>发送这张餐点卡</button>
        </div> : <p>还没有可以分享的角色。</p>
        : <div className="meal-stack">
          <p>{selected.date} · {selected.food}</p>
          <div className="meal-two">
            <button className="meal-link" disabled={pending} onClick={closePanel}>取消</button>
            <button className="meal-primary" disabled={pending} onClick={() => void removeOrSend('delete')}>确认删除</button>
          </div>
        </div>}
    </Modal>}
    {preview && <Modal title="餐点照片" close={() => setPreview('')}>
      <button aria-label="收起照片" className="meal-preview" onClick={() => setPreview('')}><TokenImg value={preview} alt="餐点照片"/></button>
    </Modal>}
  </div>;
}
