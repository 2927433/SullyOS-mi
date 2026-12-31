import React, { useEffect, useState } from 'react';
import type { ApiPreset, CharacterProfile } from '../../types';
import { readMomentSettings, saveMomentSettings, type MomentSettings } from '../../utils/moments';
import { kinBranchCandidates, projectKinBranchFriends, saveKinBranchSelection, type KinBranchCandidate } from '../../utils/kinBranches';
import SocialArtPresets from '../social/SocialArtPresets';

const modes = [
  ['manual', '手动更新', '点刷新或「看看回应」时，才会请求一次。'],
  ['chat', '聊天联动', '有新私聊回复时，最多每小时更新一次。'],
  ['auto', '自主更新', '小手机打开并解锁时，按 TA 当地时间 8 至 23 点更新，至少间隔 4 小时。'],
] as const;

export default function CircleSettings({char,presets,done,onFriends}:{
  char: CharacterProfile; presets: ApiPreset[]; done: () => void; onFriends?: (friends: CharacterProfile['sparkFriends']) => Promise<void>;
}) {
  const [value,setValue] = useState<MomentSettings>();
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [kinRoster,setKinRoster] = useState<KinBranchCandidate[]>([]);
  const [kinSelected,setKinSelected] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    readMomentSettings(char.id).then(v => {if (live) setValue(v);}, () => {if (live) setError('设置读取失败，请重新打开');});
    return () => { live = false; };
  }, [char.id]);
  useEffect(() => {
    let live = true;
    kinBranchCandidates(char.id, 'moments').then(rows => { if (live) { setKinRoster(rows); setKinSelected(rows.filter(r => r.selected).map(r => r.id)); } }).catch(() => { if (live) setKinRoster([]); });
    return () => { live = false; };
  }, [char.id]);
  if (!value) return <p className="mc-hint">{error || '读取中…'}</p>;
  const friends = [...new Set((char.sparkFriends || []).map(f => f.name.trim()).filter(n => n && n !== char.name.trim()))];
  const preset = presets.find(p => p.id === value.presetId);
  const save = async () => {
    if (busy) return;
    if (value.mode !== 'manual' && !preset) return setError('请先选择独立 API 方案');
    setBusy(true);
    try {
      const nextCircle = kinRoster.length ? await saveKinBranchSelection(char.id, 'moments', kinSelected) : undefined;
      const projected = nextCircle ? projectKinBranchFriends(char.sparkFriends, nextCircle.contacts, 'moments') : char.sparkFriends;
      if (nextCircle && onFriends) await onFriends(projected);
      const selectedKinNames = nextCircle
        ? nextCircle.contacts.filter(c => !c.promotedId && c.branches?.moments === true).map(c => c.name.trim())
        : [];
      const allowedFriends = new Set((projected || []).map(f => f.name.trim()));
      const nextFriends = [...new Set([
        ...value.friends.filter(n => allowedFriends.has(n)),
        ...selectedKinNames,
      ])];
      await saveMomentSettings(char.id, {...value, friends:nextFriends, presetId:preset?.id || ''});
      done();
    } catch { setError('保存失败，请稍后再试'); setBusy(false); }
  };
  return <>
    <label className="mc-switch">独立 API 方案
      <select aria-label="独立 API 方案" value={preset?.id || ''} onChange={e => setValue({...value,presetId:e.target.value})}>
        <option value="">暂不使用</option>
        {presets.map(p => <option key={p.id} value={p.id}>{p.name} · {p.config.model}</option>)}
      </select>
    </label>
    {!presets.length && <p className="mc-hint">先在系统设置中保存 API 方案。未选择时可以照常发动态、点赞和评论。</p>}
    <label className="mc-switch">TA 能看我的动态
      <select aria-label="历史可见范围" value={value.historyDays || 0} onChange={e => setValue({...value,historyDays:Number(e.target.value)})}>
        <option value={0}>全部时间</option><option value={3}>最近三天</option><option value={30}>最近一个月</option><option value={180}>最近半年</option>
      </select>
    </label>
    <label className="mc-choice">
      <input type="checkbox" aria-label="私聊时想起朋友圈" checked={value.chatRecall !== false}
        onChange={e => setValue({...value,chatRecall:e.target.checked})}/>
      <span>私聊时想起朋友圈<small>提到朋友圈时，TA 可以参考近 30 天对自己可见的动态。聊到相关话题时，也可能想起自己赞过或评论过的内容。已关联的亲友只回想自己参与过的互动。只带文字和图片数量，不额外调用 API。</small></span>
    </label>
    <h3>更新方式</h3>
    {modes.map(([id,title,hint]) => <label className="mc-choice" key={id}>
      <input type="radio" name="mc-mode" value={id} checked={value.mode === id} onChange={() => setValue({...value,mode:id})}/>
      <span>{title}<small>{hint}</small></span>
    </label>)}
    <h3>配图</h3>
    <label className="mc-choice">
      <input type="checkbox" aria-label="按需配图" checked={value.pictures === 'tap'}
        onChange={e => setValue({...value,pictures:e.target.checked ? 'tap' : 'text'})}/>
      <span>按需配图<small>轻点动态下的「配图」才会画一张，已有照片可以重画。自己的照片保持原样。</small></span>
    </label>
    {value.pictures === 'tap' && <SocialArtPresets picturePresetId={value.picturePresetId}
      selfiePresetId={value.selfiePresetId} onChange={patch => setValue({...value,...patch})}/>}
    <h3>圈内好友</h3>
    <p className="mc-hint">亲友圈主枝</p>
    {kinRoster.map(person => <label className="mc-choice" key={person.id}>
      <input type="checkbox" checked={kinSelected.includes(person.id)} onChange={e => setKinSelected(prev => e.target.checked ? [...prev, person.id] : prev.filter(id => id !== person.id))}/>{person.name}
    </label>)}
    <p className="mc-hint">{friends.length ? '勾选后可以在这个圈子里发动态、点赞和评论。' : '可在 ins 的「设置 → 社交圈」里添加 TA 的好友，再回来选择。'}</p>
    {friends.map(name => <label className="mc-choice" key={name}>
      <input type="checkbox" checked={value.friends.includes(name)} onChange={e => setValue({...value,
        friends:e.target.checked ? [...value.friends,name] : value.friends.filter(n => n !== name)})}/>{name}
    </label>)}
    {error && <div role="alert" className="mc-danger">{error}</div>}
    <button className="mc-primary" disabled={busy} onClick={save}>保存设置</button>
  </>;
}
