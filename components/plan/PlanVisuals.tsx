import React, { useState } from 'react';
import { Star } from '@phosphor-icons/react';
import type { Agreement } from '../../types';
import TokenImg from '../os/TokenImg';
import { parseLocalDateKey } from '../../utils/localDate';
import { PlanIllustration } from '../../apps/PlanIllustrations';
import './PlanVisuals.css';

export const colors = ['#f5dddb', '#dfeaec', '#fae2c4', '#e3ecd5', '#f8eabe', '#e9e1f2'];

export function dateLabel(day?: string, full = false) {
  const date = day && parseLocalDateKey(day);
  if (!date) return day;
  return (full ? date.getFullYear() + '年' : '') + (date.getMonth() + 1) + '月' + date.getDate() + '日';
}

export function coverStyle(item: Pick<Agreement, 'id' | 'color'>) {
  // Stable across sorting, filtering and reloads, including plans created in chat.
  const seed = Array.from(item.id).reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return { '--tint': item.color || colors[seed % colors.length] } as React.CSSProperties;
}

export function Cover({ item }: { item: Pick<Agreement, 'id' | 'title' | 'description' | 'color' | 'cover'> }) {
  const [failed, setFailed] = useState<string>();
  return <span className="plan-photo" style={coverStyle(item)}>
    {item.cover && item.cover !== failed
      ? <TokenImg value={item.cover} alt="" loading="lazy" onError={() => setFailed(item.cover)} />
      : <PlanIllustration item={item} />}
  </span>;
}

export function Progress({ item }: { item: Pick<Agreement, 'progress'> }) {
  const progress = Math.min(100, Math.max(0, item.progress || 0));
  return <span className="plan-progress">
    <span className="plan-track" role="progressbar" aria-label="计划进度" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: progress + '%' }}><Star size={16} weight="fill" /></span>
    </span>
    <b>{progress}%</b>
  </span>;
}
