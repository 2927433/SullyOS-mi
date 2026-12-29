import React, { useState } from 'react';
import { CalendarCheck, CaretDown, CaretRight, ChatCircleDots, MoonStars, Plant } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import type { ApiPreset, CharacterProfile } from '../types';
import { isScheduleFeatureOn } from '../utils/scheduleFeature';
import { getPlanLifePreferences, savePlanLifePreferences, type PlanLifePreferences } from '../utils/planLife';
import { isPlanLifePresetValid } from '../utils/planLifePreset';
import './PlanLifeSettings.css';

const modes = [
  ['chat', '聊天推进', ChatCircleDots, '只在聊天时记录进展，不额外调用 API。'],
  ['schedule', '日程联动', CalendarCheck, '等相关日程过去，再看长期计划的进展。'],
  ['auto', '后台自主推进', MoonStars, '按 TA 当地时间，晚上 9 点后回顾长期计划。没有日程也可以。'],
] as const;

function needsSetup(character: CharacterProfile, prefs: PlanLifePreferences, presets: ApiPreset[]) {
  return {
    schedule: prefs.mode === 'schedule' && !isScheduleFeatureOn(character),
    preset: prefs.mode !== 'chat' && !isPlanLifePresetValid(presets.find(p => p.id === prefs.presetId)),
  };
}

export function PlanLifeEntry({ character, open }: { character: CharacterProfile; open: () => void }) {
  const { apiPresets } = useOS();
  const prefs = getPlanLifePreferences(character.id);
  const missing = needsSetup(character, prefs, apiPresets);
  return <button className="plan-life-entry" aria-haspopup="dialog" onClick={open}>
    <Plant weight="duotone" size={21} />自主生活
    <span>{missing.schedule ? '待开启日程' : missing.preset ? '待选方案' : modes.find(([key]) => key === prefs.mode)?.[1]}</span>
    <CaretRight size={14} weight="bold" />
  </button>;
}

export function PlanLifeSettings({ character, close }: { character: CharacterProfile; close: () => void }) {
  const { apiPresets, addToast } = useOS();
  const [draft, setDraft] = useState(() => getPlanLifePreferences(character.id));
  const [failed, setFailed] = useState(false);
  const validPresets = apiPresets.filter(isPlanLifePresetValid);
  const selected = validPresets.find(p => p.id === draft.presetId);
  const missing = needsSetup(character, draft, apiPresets);
  const blocked = missing.schedule || missing.preset;
  const save = () => {
    if (blocked) return;
    try {
      savePlanLifePreferences(character.id, draft);
    } catch {
      setFailed(true);
      return;
    }
    close();
    addToast('已保存自主生活设置', 'success');
  };
  return <>
    <div className="plan-sheet-body plan-life-settings overflow-y-auto">
      <p>只对 <strong>{character.name}</strong> 生效</p>
      <div role="radiogroup" aria-label="推进方式" className="plan-life-modes">
        {modes.map(([mode, name, Icon, note]) =>
          <label key={mode} className={draft.mode === mode ? 'selected' : ''}>
            <Icon size={23} weight="duotone" />
            <span><strong>{name}</strong><small>{note}</small></span>
            <input type="radio" name="plan-life-mode" value={mode} checked={draft.mode === mode}
              onChange={() => setDraft({ ...draft, mode })} />
          </label>)}
      </div>
      {draft.mode === 'auto' && <label className="plan-life-create">
        <strong>允许自主制定计划</strong>
        <input type="checkbox" role="switch" aria-label="允许自主制定计划" aria-describedby="plan-life-create-note"
          checked={draft.allowCreate === true} onChange={event => setDraft({ ...draft, allowCreate: event.target.checked })} />
        <small id="plan-life-create-note">开启后，手帐空着也会回顾。TA 有明确的长期目标才动笔，和进度判断共用一次 API 调用。</small>
      </label>}
      {draft.mode !== 'chat' && <>
        {missing.schedule && <p role="alert">请先在 TA 的私聊里打开「日程/情绪」总开关。</p>}
        <label className="plan-life-api">独立 API 方案
          <span>
            <select aria-label="独立 API 方案" value={selected?.id || ''}
              onChange={event => setDraft({ ...draft, presetId: event.target.value })}>
              <option value="" disabled>选择已保存的方案</option>
              {validPresets.map(p => <option key={p.id} value={p.id}>
                {p.group && p.group + ' · '}{p.name} · {p.config.model}
              </option>)}
            </select>
            <CaretDown size={15} weight="bold" />
          </span>
        </label>
        {!validPresets.length ? <p role="alert">请先在系统设置里保存可用的 API 方案。</p> :
          draft.presetId && !selected && <p role="alert">原方案已失效，请重新选择。</p>}
        <small>聊天照常。小手机运行时，每天最多调用一次所选方案，重开后补看昨天也算在内。有进展才记，不发私聊。</small>
      </>}
      {failed && <p role="alert">设置没有保存成功，请再试一次。</p>}
    </div>
    <div className="plan-sheet-foot">
      <button type="button" className="plan-action" disabled={blocked} onClick={save}>保存设置</button>
    </div>
  </>;
}
