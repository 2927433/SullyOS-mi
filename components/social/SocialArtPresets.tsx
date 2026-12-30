import React, {useEffect, useState} from 'react';
import {loadNaiState} from '../../utils/naiService';

type Choice = {picturePresetId?:string; selfiePresetId?:string};

// Keep references to the original artist combinations. Neither the prompts
// nor the credentials belong in per-character social settings.
export default function SocialArtPresets({picturePresetId, selfiePresetId, onChange}: Choice & {
  onChange:(patch:Choice)=>void;
}) {
  const [options,setOptions] = useState<{id:string; label:string}[]>();
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    let live = true;
    loadNaiState().then(state=>{
      if(live) setOptions(state.presets.map(p=>({id:p.id,label:[p.category,p.name].filter(Boolean).join(' · ')})));
    }).catch(()=>{ if(live) setFailed(true); });
    return ()=>{live=false;};
  },[]);
  const select = (field:keyof Choice, value:string|undefined, label:string, fallback:string) => {
    const index = options?.findIndex(p=>p.id===value) ?? -1;
    const picked = value === undefined ? 'inherit' : value === '' ? 'none' : index < 0 ? 'missing' : String(index);
    return <label className="mc-switch spset-field">{label}
      <select aria-label={label} value={picked} disabled={!options} onChange={e=>{
        const v=e.target.value;
        onChange({[field]: v==='inherit' ? undefined : v==='none' ? '' : options?.[Number(v)]?.id});
      }}>
        <option value="inherit">{fallback}</option>
        <option value="none">不使用画师组合</option>
        {picked==='missing' && <option disabled value="missing">{options?'原组合已失效，请重选':'正在读取'}</option>}
        {options?.map((p,i)=><option value={i} key={p.id}>{p.label}</option>)}
      </select>
    </label>;
  };
  return <>
    <h3>画师组合</h3>
    {select('picturePresetId',picturePresetId,'NPC 与其他配图','跟随生图默认组合')}
    {select('selfiePresetId',selfiePresetId,'角色自拍','跟随角色绑定')}
    <p className="mc-hint">{failed ? '读不到画师组合，请重新打开设置。' : options?.length===0
      ? '在「生图」里保存画师组合后，就能在这里选择。'
      : '只对当前角色在这里的配图生效。NPC、风景和食物不会套用角色外貌。'}</p>
  </>;
}
