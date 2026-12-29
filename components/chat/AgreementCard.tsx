import React, { useEffect, useState } from 'react';
import { CalendarDots, CaretRight } from '@phosphor-icons/react';
import type { Agreement, Message } from '../../types';
import { DB } from '../../utils/db';
import { JournalBear } from '../../apps/PlanIllustrations';
import { Cover, dateLabel, Progress } from '../plan/PlanVisuals';
import './AgreementCard.css';

interface Props {
  message: Message;
  onOpen?: (id?: string, status?: string) => void;
  selectionMode: boolean;
}

// The message keeps its original snapshot. Only this view follows newer edits in the notebook.
function useNotebookEntry(charId: string, id?: string) {
  const [current, setCurrent] = useState<{ id: string; charId: string; row: Agreement | null }>();
  useEffect(() => {
    if (!id) return;
    let revision = 0;
    const read = async () => {
      const request = ++revision;
      try {
        const row = await DB.getAgreementById(id, charId);
        if (request === revision) setCurrent({ id, charId, row });
      } catch { /* Keep the message readable while local storage is unavailable. */ }
    };
    const refresh = (event: Event) => {
      const owner = (event as CustomEvent).detail?.charId;
      if (!owner || owner === charId) void read();
    };
    void read();
    window.addEventListener('sully:agreements-changed', refresh);
    return () => { revision++; window.removeEventListener('sully:agreements-changed', refresh); };
  }, [charId, id]);
  return current && current.charId === charId && current.id === id ? current.row : undefined;
}

export default function AgreementCard({ message, onOpen, selectionMode }: Props) {
  const snapshot: Partial<Agreement> = message.metadata?.agreement || {};
  const ownerMatches = !snapshot.charId || snapshot.charId === message.charId;
  const id = ownerMatches ? snapshot.id : undefined;
  const current = useNotebookEntry(message.charId, onOpen ? id : undefined);
  const item = current || snapshot;
  const plan = item.kind === 'plan';
  const progress = Math.max(0, Math.min(100, Number(item.progress) || 0));
  const status = current === null ? '已删除' : progress === 100 ? '已完成'
    : item.status === 'archived' ? '已归档' : item.status === 'completed' ? '已结束' : '进行中';
  const when = [dateLabel(item.date, true), item.plannedTime].filter(Boolean).join(' · ');
  const title = item.title || (plan ? '长期计划' : '日程');
  const customPhoto = !!item.cover;
  const canOpen = !!id && !!onOpen && !selectionMode && current !== null;
  return <button type="button" className="plan-chat-note" disabled={selectionMode} aria-disabled={!canOpen}
    onClick={() => { if (canOpen) onOpen(id, item.status); }}>
    <span className="plan-chat-banner">
      <span className="plan-chat-meta">
        <span className="plan-chat-kind">{plan ? '长期计划' : '日程'}</span>
        <span className="plan-chat-status">{status}</span>
        {when && <span className="plan-chat-date"><CalendarDots size={15} weight="duotone" />{when}</span>}
      </span>
      {plan || customPhoto
        ? <Cover item={{ ...item, id: id || '', title }} />
        : <span className="plan-chat-bear"><JournalBear /></span>}
    </span>
    <span className="plan-chat-copy">
      <strong>{title}</strong>
      {item.description && <span className="plan-chat-about">{item.description}</span>}
      {plan && <Progress item={{ progress }} />}
    </span>
    {current !== null && <span className="plan-chat-tail">计划手帐<span>{plan ? '查看进展' : '查看安排'}<CaretRight size={13} weight="bold" /></span></span>}
  </button>;
}
