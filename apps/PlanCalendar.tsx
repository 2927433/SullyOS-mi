import React, { useMemo, useRef, useState } from 'react';
import { CaretLeft, CaretRight, Notebook } from '@phosphor-icons/react';
import type { Agreement } from '../types';
import { getLocalDateKey, parseLocalDateKey } from '../utils/localDate';
import './PlanCalendar.css';

const weekdays = '一二三四五六日';
const labels = { schedule: '日程', plan: '计划', checkin: '打卡' };
type Entry = {
  item: Agreement;
  kind: keyof typeof labels;
  checkin?: NonNullable<Agreement['checkins']>[number];
};

// A date can hold multiple appointments and any number of check-ins on the same plan.
function indexByDay(items: Agreement[]) {
  const days = new Map<string, Entry[]>();
  function add(date: string, entry: Entry) {
    const list = days.get(date) || [];
    list.push(entry);
    days.set(date, list);
  }
  for (const item of items) {
    if (item.date) add(item.date, { item, kind: item.kind });
    for (const checkin of item.checkins || []) add(checkin.date, { item, kind: 'checkin', checkin });
  }
  return days;
}

const timeKey = (entry: Entry) => entry.checkin ? '2' : entry.item.plannedTime
  ? '0' + entry.item.plannedTime.padStart(5, '0') : '1';

interface Props {
  items: Agreement[];
  today: string;
  onOpen: (item: Agreement) => void;
}

export default function PlanCalendar({ items, today, onOpen }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const days = useMemo(() => indexByDay(items), [items]);
  const selected = picked || today;
  const date = parseLocalDateKey(selected)!;
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const entries = [...(days.get(selected) || [])].sort((a, b) => timeKey(a).localeCompare(timeKey(b)));
  const select = (key: string) => setPicked(key === today ? null : key);
  const move = (delta: number) => {
    const last = new Date(year, month + delta + 1, 0).getDate();
    select(getLocalDateKey(new Date(year, month + delta, Math.min(day, last))));
  };

  return <section className="plan-cal" aria-label="计划日历">
    <div className="plan-cal-sheet">
      <div className="plan-cal-month">
        <h2 aria-live="polite">{year} 年 {month + 1} 月</h2>
        <button type="button" aria-label="回到今天" onClick={() => setPicked(null)}>今天</button>
        <button type="button" aria-label="上个月" onClick={() => move(-1)}><CaretLeft size={19} weight="bold" /></button>
        <button type="button" aria-label="下个月" onClick={() => move(1)}><CaretRight size={19} weight="bold" /></button>
      </div>
      <div className="plan-cal-days"
        onTouchStart={event => {
          const touch = event.touches[0];
          start.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchCancel={() => { start.current = null; }}
        onTouchEnd={event => {
          const from = start.current;
          start.current = null;
          if (!from || from.x < 24 || from.x > window.innerWidth - 24) return;
          const to = event.changedTouches[0];
          const dx = to.clientX - from.x;
          if (Math.abs(dx) > Math.max(54, Math.abs(to.clientY - from.y) * 1.6)) move(dx < 0 ? 1 : -1);
        }}>
        {[...weekdays].map(w => <span key={w} aria-hidden="true">{w}</span>)}
        {Array.from({ length: count }, (_, i) => {
          const key = getLocalDateKey(new Date(year, month, i + 1));
          const list = days.get(key) || [];
          const types = [...new Set(list.map(entry => entry.kind))];
          return <button key={key} type="button" style={i ? undefined : { gridColumnStart: offset + 1 }}
            aria-pressed={selected === key} aria-current={key === today ? 'date' : undefined}
            aria-label={`${month + 1}月${i + 1}日${list.length ? `，${list.length} 条记录` : ''}`}
            onClick={() => select(key)}>
            <span>{i + 1}</span>
            <span className="plan-cal-marks" aria-hidden="true">
              {types.map(kind => <i key={kind} data-kind={kind} />)}
            </span>
          </button>;
        })}
      </div>
      <div className="plan-cal-key">
        {Object.entries(labels).map(([key, label]) => <span key={key}><i data-kind={key} />{label}</span>)}
      </div>
    </div>

    <h3 aria-live="polite">{month + 1} 月 {day} 日 · 周{weekdays[(date.getDay() + 6) % 7]}</h3>
    {entries.length ? entries.map(({ item, kind, checkin }) => (
      <button className="plan-cal-entry" type="button" key={checkin?.id || item.id} onClick={() => onOpen(item)}>
        <span className="plan-cal-tag" data-kind={kind}>
          {checkin ? (checkin.progress == null ? labels.checkin : `${checkin.progress}%`) : item.plannedTime || labels[kind]}
        </span>
        <span className="plan-cal-copy">
          <strong>{item.title}</strong>
          {checkin && <span>{checkin.note || '记录了新的进展'}</span>}
          {!checkin && item.status !== 'active' && <span>{item.progress >= 100 ? '已完成' : '已结束'}</span>}
        </span>
        <CaretRight size={16} />
      </button>
    )) : <p className="plan-cal-empty"><Notebook size={23} weight="duotone" />这一天的手帐还是空白页。</p>}
  </section>;
}
