import React, { useState } from 'react';
import { birthIssue, cities, zodiac, type Birth } from '../../utils/stellarChart';
import { suggestBirthday } from '../../utils/stellarReading';
import type { CharacterProfile } from '../../types';

const zones:string[] = (Intl as any).supportedValuesOf?.('timeZone') || [];
const allZones = [...new Set(['Asia/Shanghai','UTC',...cities.map(c=>c.zone),...zones])];

export default function BirthEditor({initial,character,save}:{
    initial:Birth; character?:CharacterProfile; save:(b:Birth)=>void;
}) {
    const [short,setShort]=useState(initial.date.length===5);
    const [date,setDate]=useState(initial.date.length===10 ? initial.date:'');
    const [md,setMD]=useState(initial.date.slice(-5).split('-'));
    const [time,setTime]=useState(initial.time||'');
    const [place,setPlace]=useState(initial.place||'');
    const [zone,setZone]=useState(initial.zone||'');
    const [custom,setCustom]=useState(!!initial.zone || (!!initial.place && !cities.some(c=>c.place===initial.place)));
    const [lat,setLat]=useState(String(initial.lat??''));
    const [lon,setLon]=useState(String(initial.lon??''));
    const [error,setError]=useState('');
    const [clear,setClear]=useState(false);
    const hint=character && suggestBirthday([character.description,character.systemPrompt].filter(Boolean).join('\n'));
    function accept() {
        const birthday=short ? md.join('-') : date;
        if (!zodiac(birthday)) return setError('请填写完整、有效的生日');
        const birth:Birth={date:birthday};
        if (!short) {
            birth.time=time||undefined;
            birth.place=place.trim()||undefined;
            if (custom) {
                birth.zone=zone||undefined;
                if (lat.trim() || lon.trim()) {
                    if (!lat.trim() || !lon.trim())return setError('请同时填写纬度和经度，或都留空');
                    birth.lat=Number(lat);
                    birth.lon=Number(lon);
                }
                if (!zone) return setError('请选出生地的时区，或切回城市列表');
            }
            const issue=birthIssue(birth);
            if (issue) return setError(issue);
        }
        save(birth);
    }
    return <form className="st-form" onSubmit={e=>{e.preventDefault();accept()}}>
        <div className="st-toggle">
            <button type="button" aria-pressed={!short} onClick={()=>{setShort(false);setError('')}}>出生日期</button>
            <button type="button" aria-pressed={short} onClick={()=>{setShort(true);setError('')}}>只记月日</button>
        </div>
        {hint&&<button type="button" className="st-note" onClick={()=>{
            setShort(hint.length===5);setMD(hint.slice(-5).split('-'));setDate(hint.length===5?'':hint);
        }}>从角色档案填入 {hint}</button>}
        {short?<div className="st-cols">
            {['月','日'].map((unit,i)=><label key={unit}>出生{unit}
                <select value={md[i]||''} onChange={e=>setMD(i?[md[0],e.target.value]:[e.target.value,md[1]||''])}>
                    <option value="">请选择</option>
                    {Array.from({length:i?31:12},(_,j)=><option key={j} value={String(j+1).padStart(2,'0')}>{j+1} {unit}</option>)}
                </select>
            </label>)}
        </div>:<>
            <label>生日<input type="date" value={date} onChange={e=>{setDate(e.target.value);setMD(e.target.value.slice(-5).split('-'))}}/></label>
            <label>当地出生时间 · 选填<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>
            <label>出生地 · 选填
                <select value={custom?'@':place} onChange={e=>{
                    setCustom(e.target.value==='@');setPlace(e.target.value==='@'?'':e.target.value);
                }}>
                    <option value="">未知</option>
                    <option value="@">其他地点 · 自选时区</option>
                    {cities.map(c=><option key={c.place} value={c.place}>{c.place}</option>)}
                </select>
            </label>
            {custom&&<>
                <label>城市<input value={place} maxLength={32} placeholder="可只选时区" onChange={e=>setPlace(e.target.value)}/></label>
                <label>出生地时区<select value={zone} onChange={e=>setZone(e.target.value)}>
                    <option value="">选择时区</option>
                    {allZones.map(z=><option key={z}>{z}</option>)}
                </select></label>
                <div className="st-cols">
                    <label>纬度 · 选填<input value={lat} placeholder="南纬为负" onChange={e=>setLat(e.target.value)}/></label>
                    <label>经度 · 选填<input value={lon} placeholder="西经为负" onChange={e=>setLon(e.target.value)}/></label>
                </div>
            </>}
        </>}
        <p>{short?'只记月日会按常用星座日期显示太阳星座，不推算其他星位。':'时间或地点不详可以留空。上升星座需要时间和地点，城市使用中心点估算。出生资料仅用于本机排盘。'}</p>
        {error && <p role="alert">{error}</p>}
        <button className="st-primary" type="submit">保存星盘档案</button>
        {initial.date&&<button type="button" className="st-link st-danger" onClick={()=>{
            if(clear)save({date:''});else setClear(true);
        }}>{clear?'再次点击确认清除生日':'清除生日'}</button>}
    </form>
}
