import React, {useState} from 'react';
import {ArrowSquareOut, Gift} from '@phosphor-icons/react';
import {useOS} from '../../context/OSContext';
import {AppID} from '../../types';
import {DB} from '../../utils/db';
import {normalizeApiCredential} from '../../utils/apiConfigNormalize';
import {extractModelIds} from '../../utils/modelList';
import {safeResponseJson} from '../../utils/safeApi';
import {requestSettingsFocus} from '../../utils/settingsNavigation';
import {resolveShijiApi, shijiBaseUrl} from '../../utils/shiji';
import {isShijiGiftingEnabled, setShijiGiftingEnabled} from '../../utils/shijiActions';
import {SHIJI_API_KEY} from '../../utils/shijiShop';
import type {ShijiApi} from '../../utils/shijiTypes';

const empty: ShijiApi = {enabled: false, baseUrl: '', apiKey: '', model: ''};

export default function ShijiSettings({owner, initial, saved, busy, run}: {
    owner: string; initial: ShijiApi | null; saved: (api: ShijiApi) => void;
    busy: boolean; run: (task: () => Promise<void>) => void;
}) {
    const {apiPresets, characters, openApp} = useOS();
    const [choice, setChoice] = useState(initial?.presetId ? 'preset:' + initial.presetId : initial?.enabled ? 'custom' : '');
    const [custom, setCustom] = useState(initial || empty);
    const [models, setModels] = useState<string[]>(custom.model ? [custom.model] : []);
    const [gifts, setGifts] = useState(() => new Map(characters.map(c => [c.id, isShijiGiftingEnabled(c.id)])));
    const list = [...characters].sort((a,b) => Number(b.id === owner) - Number(a.id === owner));
    const presetId = choice.startsWith('preset:') ? choice.slice(7) : '';
    const missing = !!presetId && !apiPresets.some(p => p.id === presetId);
    function change(patch: Partial<ShijiApi>) {
        setModels([]);
        setCustom({...custom, ...patch, model:''});
    }
    const fetchModels = () => run(async () => {
        const baseUrl = shijiBaseUrl(custom.baseUrl);
        const apiKey = normalizeApiCredential(custom.apiKey).replace(/^Bearer(?:\s+|$)/i, '');
        if (!apiKey) throw new Error('请先填写 Key');
        const response = await fetch(baseUrl + '/models', {headers: {Authorization: 'Bearer ' + apiKey}, signal: AbortSignal.timeout(20000)});
        if (!response.ok) throw new Error('读取模型失败（HTTP ' + response.status + '）');
        const ids = extractModelIds(await safeResponseJson(response));
        if (!ids.length) throw new Error('没有读到可用模型');
        setModels(ids);
        setCustom({...custom, baseUrl, apiKey, model:ids.includes(custom.model) ? custom.model : ids[0]});
    });
    const save = () => run(async () => {
        const api: ShijiApi = choice === 'custom' ? {...custom, enabled:true, presetId:undefined}
            : presetId ? {...empty, enabled:true, presetId} : {...custom, presetId:undefined, enabled:false};
        if (api.enabled) resolveShijiApi(api, apiPresets);
        await DB.saveAssetRaw(SHIJI_API_KEY, api);
        for (const [id, enabled] of gifts) {
            if (isShijiGiftingEnabled(id) !== enabled) setShijiGiftingEnabled(id, enabled);
        }
        saved(api);
    });

    return <fieldset className="sj-stack" disabled={busy}>
        <section className="sj-panel sj-stack">
            <label>拾集独立 API
                <select value={choice} onChange={e => setChoice(e.target.value)}>
                    <option value="">暂不使用 · 逛本地小店</option>
                    {missing && <option value={choice}>原方案已删除，请重新选</option>}
                    {apiPresets.map(p => <option key={p.id} value={'preset:' + p.id}>{p.name} · {p.config.model}</option>)}
                    <option value="custom">自定义独立接口</option>
                </select>
            </label>
            {choice === 'custom' && <>
                <label>接口地址<input type="url" autoComplete="off" value={custom.baseUrl} onChange={e => change({baseUrl:e.target.value})}/></label>
                <label>Key<input type="password" autoComplete="off" value={custom.apiKey} onChange={e => change({apiKey:e.target.value})}/></label>
                <div className="sj-row"><select aria-label="拾集模型" disabled={!models.length} value={custom.model} onChange={e => setCustom({...custom, model:e.target.value})}>
                    {!models.length && <option value="">请先读取模型</option>}
                    {models.map(m => <option key={m}>{m}</option>)}
                </select><button className="sj-soft" onClick={fetchModels}>读取模型</button></div>
            </>}
            <p>每次搜索或换一批，只用这里选的方案挑一次商品。没有方案时，仍可挑选店里的现货。</p>
            <button className="sj-link" onClick={() => { requestSettingsFocus('api'); openApp(AppID.Settings); }}>管理系统里的 API 方案 <ArrowSquareOut size={16}/></button>
        </section>
        <section className="sj-panel">
            <h3><Gift size={18}/> 允许 TA 主动送礼</h3>
            <p>私聊里，TA 可以按自己的性格和当下的心意，偶尔寄件小礼物或点份外卖。随聊天回复一起决定，不会另开请求。</p>
            {list.map(c => <label className="sj-toggle" key={c.id}>{c.name}
                <input type="checkbox" role="switch" checked={!!gifts.get(c.id)}
                    onChange={e => setGifts(new Map(gifts).set(c.id,e.target.checked))}/>
            </label>)}
            {!list.length && <p>添加角色后，可以在这里单独开启。</p>}
        </section>
        <button className="sj-primary" onClick={save}>保存设置</button>
    </fieldset>;
}
