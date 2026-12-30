import React, { useEffect, useRef } from 'react';
import { X, CaretDown, UserCircle } from '@phosphor-icons/react';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import { fitEditorViewport } from '../../utils/fitEditorViewport';
import type { CharacterProfile } from '../../types';
import TokenImg from '../os/TokenImg';

export function PigSheet({title, onClose, children, footer}: {
  title:string; onClose:()=>void; children:React.ReactNode; footer?:React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLocalBackHandler(() => { onClose(); return true; }, 100);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const clean = fitEditorViewport(el, body.current!, 'pig');
    return () => { clean(); el.close(); };
  }, []);
  return <dialog ref={dialog} className="pig-sheet" aria-label={title} onCancel={event=>{event.preventDefault();onClose()}}>
    <div className="pig-sheet-head"><h2>{title}</h2><button type="button" className="pig-round" aria-label="关闭" onClick={onClose}><X size={18}/></button></div>
    <div ref={body} className="pig-sheet-body">{children}</div>
    {footer && <div className="pig-sheet-foot">{footer}</div>}
  </dialog>;
}

export function BuddyPicker({buddy, characters, select}: {
  buddy?:CharacterProfile; characters:CharacterProfile[]; select:(id:string)=>void
}) {
  return <label className="pig-picker">
    {buddy?.avatar ? <TokenImg value={buddy.avatar} alt=""/> : <UserCircle size={32} weight="duotone"/>}
    <b>{buddy?.name || '选择搭子'}</b><CaretDown size={14} weight="bold"/>
    <select aria-label="选择记账搭子" value={buddy?.id || ''} onChange={e=>select(e.target.value)}>
      <option value="">自己记账</option>
      {characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  </label>;
}
