import React,{useEffect,useState} from 'react';
import {CaretRight,Feather} from '@phosphor-icons/react';
import {useOS} from '../../context/OSContext';
import {AppID, type CharacterProfile} from '../../types';
import {readSoloDiarySettings, resolveDiaryApi, saveSoloDiarySettings, type SoloDiaryRule} from '../../utils/soloDiary';
import {readDiaryRuntimeStatus, isAutomaticDiaryRule, SOLO_DIARY_CHECK, SOLO_DIARY_STATUS} from '../../utils/soloDiaryAutomation';
import {DIARY_LANGUAGES,diaryTranslationLanguage} from '../../utils/soloDiaryLanguage';
import {openDiaryPresets} from '../../utils/soloDiaryPresets';
import {getSoloDiaryGuide} from '../../utils/soloDiaryGuide';

const modes=[
  ['manual','手动','在日历里选一天，想读时再写。'],
  ['inspired','有感而写','有难忘的对话、计划进展或重要记忆才动笔。平淡的一天会留白，判断在本机完成。'],
  ['daily','每日一篇','每天到收尾时间写一页，没聊天的日子也可以写。'],
] as const;

export default function DiaryPreferences({char,close,font,setFont}:{char:CharacterProfile;close:()=>void;font:number;setFont:(size:number)=>void}) {
  const {apiPresets,openApp,addToast}=useOS();
  const [settings,setSettings]=useState(readSoloDiarySettings);
  const [runtime,setRuntime]=useState(()=>readDiaryRuntimeStatus(char.id));
  useEffect(()=>{
    const load=()=>setRuntime(readDiaryRuntimeStatus(char.id));
    window.addEventListener(SOLO_DIARY_STATUS,load);
    return ()=>window.removeEventListener(SOLO_DIARY_STATUS,load);
  },[char.id]);
  const stored=settings.rules[char.id];
  const [mode,setMode]=useState<NonNullable<SoloDiaryRule['mode']>>(()=>isAutomaticDiaryRule(stored)?stored.mode:'manual');
  const [end,setEnd]=useState(stored?.endTime||'23:00');
  const [guide,setGuide]=useState(stored?.writingGuide);
  const api=resolveDiaryApi(settings,apiPresets);
  const missing=settings.apiPresetId&&!apiPresets.some(p=>p.id===settings.apiPresetId);
  const save=()=>{
    if(mode!=='manual'&&(!api||!end)){
      addToast('自动写作需要选择独立方案和收尾时间','info');return false;
    }
    const fresh=readSoloDiarySettings();
    const rule:SoloDiaryRule={enabled:mode!=='manual',mode,endTime:end||'23:00',writingGuide:guide,
      enabledAt:isAutomaticDiaryRule(stored)&&stored.mode===mode?stored.enabledAt:Date.now()};
    try{
      saveSoloDiarySettings({...settings,api:settings.apiPresetId?null:settings.api,rules:{...fresh.rules,[char.id]:rule}});
      addToast('日记设置已保存','success');
      return true;
    }catch{addToast('日记设置未能保存','error');return false;}
  };
  return <div className="nj-prefs">
    <section className="nj-page">
      <h2>日记专用 API</h2>
      <select aria-label="日记独立方案" value={settings.apiPresetId||''} onChange={e=>setSettings({...settings,apiPresetId:e.target.value})}>
        <option value="">{settings.api?'原有独立配置 · '+settings.api.model:'请选择系统里保存的方案'}</option>
        {missing&&<option value={settings.apiPresetId}>原方案已删除，请重新选择</option>}
        {apiPresets.map(p=><option key={p.id} value={p.id}>{p.name} · {p.config.model}</option>)}
      </select>
      <p className="nj-hint">{!api?'请先在系统设置保存可用的 API 方案。':'所有角色的手记和交换回页共用这个方案。'}不会自动切换到聊天 API。</p>
      <label>手记译文<select value={diaryTranslationLanguage(settings.translationLanguage)}
        onChange={e=>setSettings({...settings,translationLanguage:e.target.value})}>
        {Object.entries(DIARY_LANGUAGES).map(([id,name])=><option value={id} key={id}>{name}</option>)}
      </select></label>
      <label>阅读字号<select value={font} onChange={e=>setFont(Number(e.target.value))}>
        {[14,16,18,20].map(n=><option value={n} key={n}>{n} px</option>)}
      </select></label>
    </section>
    <section className="nj-page">
      <h2>{char.name}的写作习惯</h2>
      <div className="nj-modes">{modes.map(([id,name])=><button key={id} aria-pressed={mode===id} onClick={()=>setMode(id)}>{name}</button>)}</div>
      <p className="nj-hint">{modes.find(([id])=>id===mode)?.[2]}</p>
      {mode!=='manual'&&<>
        <label>收尾时间 · TA 当地<input type="time" value={end} onChange={e=>setEnd(e.target.value)}/></label>
        <p className="nj-hint">每个写作日只请求一次，原文与译文一起写。离开小手机后，下次解锁只检查最近一个收尾日。</p>
      </>}
      <details>
        <summary>手记写作规范</summary>
        <textarea aria-label="手记写作规范" rows={7} maxLength={20000} value={guide??getSoloDiaryGuide(settings)} onChange={e=>setGuide(e.target.value)}/>
        <button onClick={()=>setGuide(undefined)}>恢复默认规范</button>
      </details>
      <button className="nj-link" onClick={()=>{if(save()){openDiaryPresets(char.id);openApp(AppID.Preset);}}}>
        <Feather/>保存并打开日记预设<CaretRight/>
      </button>
      <p className="nj-hint">在「预设 → 日记」里写下文风偏好。全局和当前角色的条目可叠加，手记与交换回页都能用。</p>
      {isAutomaticDiaryRule(stored)&&<details>
        <summary>自动写作记录</summary>
        <p className="nj-hint">{runtime?new Date(runtime.checkedAt).toLocaleString()+' · '+runtime.message:'等待第一次检查'}</p>
        <button onClick={()=>window.dispatchEvent(new CustomEvent(SOLO_DIARY_CHECK,{detail:{characterId:char.id}}))}>按已保存设置检查，符合时会写作</button>
      </details>}
    </section>
    <button className="nj-soft nj-save" onClick={()=>{if(save())close();}}>保存设置</button>
  </div>;
}
