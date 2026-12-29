import React, { useState } from 'react';
import { CaretDown, House, Plus, SlidersHorizontal, Trash } from '@phosphor-icons/react';
import type { CharacterProfile, CharacterMonitorConfig } from '../types';
import { useOS } from '../context/OSContext';
import type { MonitorRoom } from '../utils/monitorRooms';

export default function MonitorSettings({ character, rooms, change, addRoom, deleteRoom }: {
  character: CharacterProfile; rooms: MonitorRoom[]; change: (fields: CharacterMonitorConfig) => void;
  addRoom: (name: string, keywords: string[]) => void; deleteRoom: (id: string) => void;
}) {
  const { apiConfig, apiPresets, addToast } = useOS();
  const config = character.monitorConfig || {};
  const [name, setName] = useState('');
  const [aliases, setAliases] = useState('');
  const missing = config.textApiPresetId && !apiPresets.some(p => p.id === config.textApiPresetId);

  return <div className="mon-settings">
    <h2><SlidersHorizontal/>镜头设置</h2>
    <section>
      <label className="mon-toggle">
        <span>自动选择房间<small>跟随 TA 的日程和聊天，关闭后可以手选镜头。</small></span>
        <input type="checkbox" role="switch" checked={config.autoInferRooms !== false} onChange={e => change({ autoInferRooms: e.target.checked })}/>
      </label>
      <label>是否会被察觉
        <span className="mon-select"><select value={config.awarenessMode || 'auto'}
          onChange={e => change({ awarenessMode: e.target.value as CharacterMonitorConfig['awarenessMode'] })}>
          <option value="auto">交给角色人设判断</option><option value="never">不会察觉</option><option value="always">一定察觉</option>
        </select><CaretDown/></span>
      </label>
      <label className="mon-toggle">
        <span>察觉后主动发私聊<small>只在保留画面后，TA 才可能发来一句话。</small></span>
        <input type="checkbox" role="switch" checked={config.awarenessAction === 'proactive'}
          onChange={e => change({ awarenessAction: e.target.checked ? 'proactive' : 'none' })}/>
      </label>
      <label>监控文字 API
        <span className="mon-select"><select value={config.textApiPresetId || ''} onChange={e => change({ textApiPresetId: e.target.value || undefined })}>
          <option value="">跟随系统默认 · {apiConfig?.model || '未配置'}</option>
          {missing && <option value={config.textApiPresetId}>原方案已失效 · 跟随系统默认</option>}
          {apiPresets.map(p => <option key={p.id} value={p.id}>{p.name} · {p.config.model || '未设置模型'}</option>)}
        </select><CaretDown/></span>
        <small>描述、画面提示词和察觉反应一次写好，图片沿用 AI 生图设置。</small>
      </label>
    </section>
    <h2><House/>{character.name} 的房间册</h2>
    <section>
      {rooms.map(room => <div className="mon-room-setting" key={room.id}>
        <span>{room.name}<small>{room.source === 'home' ? '家园房间' : room.source === 'legacy' ? '默认' : '已保存'}</small></span>
        <button className="mon-icon" disabled={rooms.length === 1} aria-label={'删除房间' + room.name} onClick={() => deleteRoom(room.id)}><Trash size={18}/></button>
      </div>)}
      <form onSubmit={e => {
        e.preventDefault();
        const clean = name.trim();
        if (!clean) return;
        if (rooms.some(r => r.name === clean)) { addToast('房间册里已经有这个房间了', 'info'); return; }
        addRoom(clean, aliases.split(/[,，、\s]+/).filter(Boolean));
        setName(''); setAliases('');
      }}>
        <input value={name} maxLength={80} onChange={e => setName(e.target.value)} aria-label="新增房间名称" placeholder="新增房间名称，例如实验室"/>
        <input value={aliases} maxLength={200} onChange={e => setAliases(e.target.value)} aria-label="房间别名" placeholder="别名，用逗号分隔"/>
        <button type="submit" className="mon-soft" disabled={!name.trim()}><Plus/>加入房间册</button>
      </form>
    </section>
  </div>;
}
