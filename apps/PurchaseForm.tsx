import React, { useRef, useState } from 'react';
import { CameraPlus, CaretRight, Check, MagnifyingGlass, PaperPlaneTilt, X } from '@phosphor-icons/react';
import type { ApiPreset, CharacterProfile } from '../types';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { useOS } from '../context/OSContext';
import { processImage } from '../utils/file';
import { ReviewerAvatar } from './PurchaseReceipt';

type ApiChoiceProps = {
  preset: string; presets: ApiPreset[]; systemModel: string; choose: (id: string) => void;
};

export function ApiChoice({ preset, presets, systemModel, choose }: ApiChoiceProps) {
  const missing = preset && preset !== 'system' && !presets.some(p => p.id === preset);
  return <label>审批 API
    <select value={preset} onChange={e => choose(e.target.value)}>
      <option value="" disabled>选择系统里保存的方案</option>
      {missing && <option value={preset} disabled>原方案已移除，请重新选择</option>}
      {presets.map(p => <option key={p.id} value={p.id}>{p.name} · {p.config.model}</option>)}
      <option value="system">跟随系统默认 · {systemModel || '未配置'}</option>
    </select>
  </label>;
}

export type Application = {
  item: string; price: number; reason: string; alternative: string; images: string[]; ids: string[];
};

export function PurchaseForm({ characters, api, submit, busy, preview }: {
  characters: CharacterProfile[]; api: ApiChoiceProps; submit: (form: Application) => void;
  busy: boolean; preview: (src: string) => void;
}) {
  const { addToast } = useOS();
  const [item, setItem] = useState('');
  const [price, setPrice] = useState('');
  const [reason, setReason] = useState('');
  const [alternative, setAlternative] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [multi, setMulti] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const selected = ids.map(id => characters.find(c => c.id === id)?.name || '角色已移除');
  const closePicker = () => { setPicker(false); setQuery(''); };
  useLocalBackHandler(() => { closePicker(); return true; }, 35, picker);

  const addPhotos = async (files: File[]) => {
    if (!files.length) return;
    setReading(true);
    try {
      const photos: string[] = [];
      for (const file of files.slice(0, 4 - images.length)) {
        photos.push(await processImage(file, { maxWidth: 1200, quality: .84, forceJpeg: true }));
      }
      setImages(prev => [...prev, ...photos]);
    } catch { addToast('图片读取失败', 'error'); }
    finally { setReading(false); }
  };
  const choose = (id: string) => {
    if (ids.includes(id)) setIds(ids.filter(value => value !== id));
    else setIds(multi ? [...ids, id] : [id]);
  };
  const send = () => {
    if (!item.trim()) return addToast('写下想买的东西吧', 'info');
    if (!/^\d+(\.\d{1,2})?$/.test(price.trim()) || !Number.isFinite(Number(price))) return addToast('请填写价格，最多两位小数', 'info');
    if (!reason.trim()) return addToast('写下心动或犹豫的理由吧', 'info');
    if (!ids.length) return setPicker(true);
    if (!api.preset) return addToast('请选择审批 API', 'info');
    submit({ item: item.trim(), price: Number(price), reason: reason.trim(), alternative: alternative.trim(), images, ids });
  };

  return <>
    <section className="block">
      <label>想买什么<input value={item} maxLength={120} onChange={e => setItem(e.target.value)} placeholder="奶油色降噪耳机、小熊便当盒…"/></label>
      <label>价格（元）<input inputMode="decimal" value={price} maxLength={12} onChange={e => setPrice(e.target.value)} placeholder="0.00"/></label>
      <label>我的心动理由<small>{reason.length} / 300</small>
        <textarea rows={3} maxLength={300} value={reason} placeholder="哪里打动了你，又在犹豫什么？" onChange={e => setReason(e.target.value)}/>
      </label>
      <label>备选方案<small>选填</small>
        <textarea rows={2} maxLength={300} value={alternative} placeholder="比如等打折，或换个款式" onChange={e => setAlternative(e.target.value)}/>
      </label>
      <div className="row"><b>商品照片</b><small>选填 · {images.length} / 4</small></div>
      <div className="photos">
        {images.map((src, i) => <div key={i}>
          <button onClick={() => preview(src)}><img src={src} alt={'商品图 ' + (i+1)}/></button>
          <button className="remove" aria-label="移除照片" onClick={() => setImages(images.filter((_, n) => n !== i))}><X/></button>
        </div>)}
        {images.length < 4 && <button disabled={reading} onClick={() => file.current?.click()} aria-label="添加照片"><CameraPlus size={25}/></button>}
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={e => {
          void addPhotos(Array.from(e.target.files || [])); e.target.value = '';
        }}/>
      </div>
    </section>
    <section className="block">
      <div className="row">
        <b>多人审批</b>
        <button className="switch" role="switch" aria-label="多人审批" aria-checked={multi}
          onClick={() => { if (multi && ids.length > 1) setIds([]); setMulti(!multi); }}><span/></button>
      </div>
      <button className="row reviewers" onClick={() => setPicker(true)}>
        <span>{selected.length ? selected.join('、') : '选择审批人'}</span>
        <small>{ids.length} 位 <CaretRight/></small>
      </button>
      <ApiChoice {...api}/>
      <small>每人单独看这张申请，彼此看不到对方的批注。</small>
    </section>
    <button className="primary full" disabled={busy || reading} onClick={send}>
      <PaperPlaneTilt size={18}/>{busy ? '正在递交…' : ids.length ? '提交审批 · ' + ids.length + ' 位，调用 ' + ids.length + ' 次' : '选择审批人'}
    </button>
    {picker && <div className="veil" onClick={closePicker}>
      <section role="dialog" aria-modal="true" aria-label="选择审批人" className="picker" onClick={e => e.stopPropagation()}>
        <div className="row"><h2>{multi ? '请谁一起看看？' : '请谁看看？'}</h2><button onClick={closePicker} aria-label="关闭"><X size={21}/></button></div>
        <div className="search"><MagnifyingGlass/><input placeholder="搜索角色" value={query} onChange={e => setQuery(e.target.value)}/></div>
        <div className="people">
          {characters.filter(c => c.name.toLowerCase().includes(query.trim().toLowerCase())).map(c =>
            <button key={c.id} aria-pressed={ids.includes(c.id)} onClick={() => choose(c.id)}>
              <ReviewerAvatar character={c} name={c.name}/><span>{c.name}</span>
              <i>{ids.includes(c.id) && <Check size={16} weight="bold"/>}</i>
            </button>)}
          {!characters.some(c => c.name.toLowerCase().includes(query.trim().toLowerCase())) && <p className="muted">{characters.length ? '没有找到这个名字' : '先去添加角色吧'}</p>}
        </div>
        <div className="row"><button onClick={() => setIds([])}>清空</button>
          <button className="primary" onClick={closePicker}>选好了 · {ids.length} 位</button>
        </div>
      </section>
    </div>}
  </>;
}
