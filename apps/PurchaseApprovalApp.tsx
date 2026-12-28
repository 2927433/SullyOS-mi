import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppID, type CharacterProfile } from '../types';
import { useOS } from '../context/OSContext';
import { DB } from '../utils/db';
import {
    createPurchaseApprovalId,
    deletePurchaseApproval,
    evaluatePurchaseApproval,
    listPurchaseApprovals,
    resolvePurchaseApprovalApi,
    savePurchaseApproval,
    type PurchaseApproval,
    type PurchaseApprovalResult,
} from '../utils/purchaseApproval';

const decisionLabel: Record<PurchaseApprovalResult['decision'], string> = {
    approve: '同意', reject: '不建议', conditional: '有条件同意',
};
const decisionColor: Record<PurchaseApprovalResult['decision'], string> = {
    approve: '#668b73', reject: '#b5797c', conditional: '#aa875d',
};

const readImage = (file: File): Promise<string> => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error('图片读取失败'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
});

const emptyDraft = (characterId: string): PurchaseApproval => ({
    id: createPurchaseApprovalId(), characterId, item: '', price: 0, reason: '', alternative: '', images: [],
    status: 'pending', createdAt: Date.now(), updatedAt: Date.now(),
});

const PurchaseApprovalApp: React.FC = () => {
    const { closeApp, openApp, characters, activeCharacterId, setActiveCharacterId, apiConfig, apiPresets, userProfile, addToast } = useOS();
    const [charId, setCharId] = useState(activeCharacterId || characters[0]?.id || '');
    const [items, setItems] = useState<PurchaseApproval[]>([]);
    const [draft, setDraft] = useState<PurchaseApproval | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [apiPresetId, setApiPresetId] = useState('');
    const fileRef = useRef<HTMLInputElement>(null);
    const character = characters.find(item => item.id === charId);
    const selected = useMemo(() => items.find(item => item.id === selectedId) || null, [items, selectedId]);

    const load = async () => setItems(await listPurchaseApprovals(charId));
    useEffect(() => { if (activeCharacterId) setCharId(activeCharacterId); }, [activeCharacterId]);
    useEffect(() => { if (charId) void load(); }, [charId]);

    const start = () => {
        if (!charId) return addToast('请先选择审批角色', 'info');
        setSelectedId(null); setDraft(emptyDraft(charId));
    };
    const setDraftField = <K extends keyof PurchaseApproval>(key: K, value: PurchaseApproval[K]) => setDraft(prev => prev ? { ...prev, [key]: value } : prev);
    const addImages = async (files: FileList | null) => {
        if (!files || !draft) return;
        const remaining = Math.max(0, 4 - (draft.images || []).length);
        try {
            const values = await Promise.all(Array.from(files).slice(0, remaining).map(readImage));
            setDraft(prev => prev ? { ...prev, images: [...(prev.images || []), ...values] } : prev);
        } catch { addToast('图片读取失败', 'error'); }
    };
    const run = async () => {
        const reviewCharacter = draft ? characters.find(item => item.id === draft.characterId) || character : character;
        if (!draft || !reviewCharacter || busy) return;
        if (!draft.item.trim()) return addToast('请填写想买什么', 'info');
        if (!draft.reason.trim()) return addToast('请写下购买理由', 'info');
        const api = resolvePurchaseApprovalApi(apiConfig, apiPresets, apiPresetId || undefined);
        if (!api.baseUrl || !api.model) return addToast('请先在系统设置里配置 API 预设', 'error');
        setBusy(true);
        const now = Date.now();
        const pending = { ...draft, characterId: reviewCharacter.id, characterName: reviewCharacter.name, price: Number(draft.price) || 0, updatedAt: now, createdAt: draft.createdAt || now, apiPresetId: apiPresetId || undefined, apiModel: api.model };
        try {
            const result = await evaluatePurchaseApproval({ api, character: reviewCharacter, user: userProfile, item: pending.item, price: pending.price, reason: pending.reason, alternative: pending.alternative, images: pending.images });
            const saved = await savePurchaseApproval({ ...pending, result, status: result.decision === 'approve' ? 'approved' : result.decision === 'reject' ? 'rejected' : 'conditional' });
            setItems(prev => [saved, ...prev.filter(item => item.id !== saved.id)]); setDraft(null); setSelectedId(saved.id); addToast('审批完成', 'success');
        } catch (error) { addToast(error instanceof Error ? error.message : '审批失败，请稍后重试', 'error'); }
        finally { setBusy(false); }
    };
    const share = async (item: PurchaseApproval) => {
        const shareCharacter = characters.find(entry => entry.id === item.characterId) || character;
        if (!shareCharacter || !item.result) return;
        setActiveCharacterId(shareCharacter.id);
        if (item.sharedMessageId) { openApp(AppID.Chat); return; }
        const result = item.result;
        const content = `我想买「${item.item}」，价格 ¥${item.price.toFixed(2)}。${shareCharacter.name}的意见：${decisionLabel[result.decision]}（${result.score}分）\n${result.comment}`;
        const card = { type: 'purchase_approval_card', item: item.item, price: item.price, reason: item.reason, alternative: item.alternative, characterName: shareCharacter.name, decision: result.decision, score: result.score, comment: result.comment, resultReason: result.reason, resultAlternative: result.alternative };
        const id = await DB.saveMessage({ charId: shareCharacter.id, role: 'user', type: 'score_card', content, timestamp: Date.now(), metadata: { scoreCard: card, purchaseApproval: { ...item, senderRole: 'user', sharedBy: 'user' } } });
        const saved = await savePurchaseApproval({ ...item, sharedMessageId: id });
        setItems(prev => prev.map(row => row.id === saved.id ? saved : row));
        addToast('已作为你的消息发送到私聊', 'success'); openApp(AppID.Chat);
    };
    const remove = async (item: PurchaseApproval) => { await deletePurchaseApproval(item.id); setItems(prev => prev.filter(row => row.id !== item.id)); setSelectedId(null); addToast('审批记录已删除', 'info'); };

    return <div className="h-full overflow-y-auto bg-[#f6f2f7] text-[#4f4654]">
        <header className="sticky top-0 z-20 border-b border-[#e7dce9] bg-[#fffaff]/95 px-5 pb-3 pt-[calc(var(--safe-top)+1rem)] backdrop-blur">
            <div className="flex items-center justify-between"><button onClick={closeApp} className="rounded-full px-2 py-1 text-2xl text-[#88748d]">‹</button><div><div className="text-[10px] tracking-[.35em] text-[#ad99b2]">PURCHASE REVIEW</div><h1 className="text-xl font-bold">买吗</h1></div><button onClick={start} className="rounded-full bg-[#9284ba] px-4 py-2 text-sm font-bold text-white">＋ 发起审批</button></div>
            <select value={charId} onChange={event => { setCharId(event.target.value); setActiveCharacterId(event.target.value); }} className="mt-3 w-full rounded-2xl border border-[#e4d9e7] bg-white/85 px-3 py-2.5 text-sm">{characters.map(item => <option key={item.id} value={item.id}>{item.name} 的审批</option>)}</select>
        </header>
        <main className="space-y-4 p-4 pb-24">
            <section className="rounded-3xl bg-white/80 p-5 shadow-sm"><div className="flex items-center justify-between"><div><div className="text-[10px] tracking-[.25em] text-[#ad99b2]">ROLE REVIEW</div><h2 className="mt-1 text-lg font-bold">让 {character?.name || '角色'} 帮你看一眼</h2></div><span className="rounded-full bg-[#efe9f4] px-3 py-1 text-xs text-[#88749e]">独立评审</span></div><p className="mt-3 text-sm leading-6 text-[#8b7c8d]">审批会参考角色档案、关系印象和相关记忆，只保存到这里。不会自动写入聊天或记忆宫殿。</p><button onClick={start} className="mt-4 w-full rounded-2xl bg-[#9284ba] py-3 text-sm font-bold text-white">＋ 发起一笔消费审批</button></section>
            {items.length > 0 && <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="font-bold">最近审批</h2><span className="text-xs text-[#a594a9]">共 {items.length} 笔</span></div>{items.map(item => <button key={item.id} onClick={() => setSelectedId(item.id)} className="w-full rounded-3xl border border-[#e9dfe9] bg-white/85 p-4 text-left shadow-sm"><div className="flex items-start justify-between gap-3"><div><div className="text-[10px] text-[#ad99b2]">{item.characterName || character?.name || '角色'} · {new Date(item.createdAt).toLocaleDateString()}</div><h3 className="mt-1 font-bold">{item.item}</h3></div>{item.result && <span className="rounded-full px-3 py-1 text-xs font-bold" style={{ color: decisionColor[item.result.decision], backgroundColor: `${decisionColor[item.result.decision]}18` }}>{decisionLabel[item.result.decision]}</span>}</div><div className="mt-2 text-sm text-[#887989]">¥{item.price.toFixed(2)} · {item.result ? `${item.result.score} 分` : '待评审'}</div><p className="mt-2 line-clamp-2 text-xs leading-5 text-[#9d8d9f]">{item.result?.comment || item.reason}</p></button>)}</section>}
            {items.length === 0 && <section className="rounded-3xl bg-white/70 p-10 text-center text-sm text-[#a594a9]">还没有审批记录<br /><span className="text-xs">把想买的东西交给角色看一眼</span></section>}
        </main>
        {draft && <div className="fixed inset-0 z-50 flex items-end bg-black/30 sm:items-center sm:justify-center"><div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#fffaff] p-5 sm:rounded-3xl"><div className="mb-4 flex items-center justify-between"><div><div className="text-[10px] tracking-[.25em] text-[#ad99b2]">NEW REQUEST</div><h2 className="text-lg font-bold">发起审批</h2></div><button onClick={() => setDraft(null)} className="text-xl text-[#a38ea7]">×</button></div><div className="space-y-3"><label className="block rounded-2xl bg-white p-3"><b className="text-sm">想买什么</b><input value={draft.item} onChange={event => setDraftField('item', event.target.value)} placeholder="降噪耳机、某双鞋、一次体检…" className="mt-2 w-full bg-transparent text-sm outline-none" /></label><label className="block rounded-2xl bg-white p-3"><b className="text-sm">价格</b><div className="mt-2 flex items-center gap-2 text-sm"><span>¥</span><input type="number" min="0" step="0.01" value={draft.price || ''} onChange={event => setDraftField('price', Number(event.target.value) || 0)} placeholder="0" className="w-full bg-transparent outline-none" /></div></label><label className="block rounded-2xl bg-white p-3"><div className="flex justify-between"><b className="text-sm">买与不买的理由</b><span className="text-xs text-[#b7a9b8]">{draft.reason.length}/300</span></div><textarea maxLength={300} rows={4} value={draft.reason} onChange={event => setDraftField('reason', event.target.value)} placeholder="现在缺什么、能用多久、这个月还买了什么…" className="mt-2 w-full resize-none bg-transparent text-sm leading-6 outline-none" /></label><label className="block rounded-2xl bg-white p-3"><div className="flex justify-between"><b className="text-sm">便宜替代品（可选）</b><span className="text-xs text-[#b7a9b8]">{(draft.alternative || '').length}/300</span></div><textarea maxLength={300} rows={3} value={draft.alternative || ''} onChange={event => setDraftField('alternative', event.target.value)} placeholder="同款二手、平替型号、等折扣…" className="mt-2 w-full resize-none bg-transparent text-sm leading-6 outline-none" /></label><section className="rounded-2xl bg-white p-3"><div className="flex items-center justify-between"><b className="text-sm">图片（可选）</b><span className="text-xs text-[#b7a9b8]">{(draft.images || []).length}/4</span></div><div className="mt-2 flex gap-2 overflow-x-auto">{(draft.images || []).map((image, index) => <button key={`${image.slice(0, 12)}-${index}`} type="button" onClick={() => setDraft(prev => prev ? { ...prev, images: (prev.images || []).filter((_, i) => i !== index) } : prev)} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl"><img src={image} alt="申请图片" className="h-full w-full object-cover" /><span className="absolute right-1 top-1 rounded-full bg-black/55 px-1.5 text-xs text-white">×</span></button>)}{(draft.images || []).length < 4 && <button type="button" onClick={() => fileRef.current?.click()} className="h-20 w-20 shrink-0 rounded-xl border border-dashed border-[#d9ccdf] text-2xl text-[#b7a9b8]">＋</button>}</div><input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={event => { void addImages(event.target.files); event.target.value = ''; }} /><p className="mt-2 text-[11px] text-[#a594a9]">图片会随本次评审发送给支持视觉的模型。</p></section><label className="block rounded-2xl bg-white p-3"><b className="text-sm">审批角色</b><select value={draft.characterId} onChange={event => { setDraftField('characterId', event.target.value); setCharId(event.target.value); }} className="mt-2 w-full bg-transparent text-sm outline-none">{characters.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="block rounded-2xl bg-white p-3"><b className="text-sm">审批 API</b><select value={apiPresetId} onChange={event => setApiPresetId(event.target.value)} className="mt-2 w-full bg-transparent text-sm outline-none"><option value="">跟随系统默认 · {apiConfig.model || '未配置'}</option>{apiPresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name} · {preset.config.model || '未设置模型'}</option>)}</select></label><button disabled={busy} onClick={() => void run()} className="w-full rounded-2xl bg-[#9284ba] py-3 font-bold text-white disabled:opacity-50">{busy ? '角色评审中…' : '提交审批'}</button></div></div></div>}
        {selected && selected.result && <div className="fixed inset-0 z-50 flex items-end bg-black/30 sm:items-center sm:justify-center" onClick={() => setSelectedId(null)}><div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#fffaff] p-5 sm:rounded-3xl" onClick={event => event.stopPropagation()}><div className="flex items-start justify-between"><div><div className="text-[10px] tracking-[.25em] text-[#ad99b2]">REVIEW RESULT</div><h2 className="mt-1 text-xl font-bold">{selected.characterName || character?.name} 的意见</h2></div><button onClick={() => setSelectedId(null)} className="text-xl text-[#a38ea7]">×</button></div><div className="mt-4 rounded-3xl p-4 text-center" style={{ color: decisionColor[selected.result.decision], backgroundColor: `${decisionColor[selected.result.decision]}16` }}><div className="text-2xl font-bold">{decisionLabel[selected.result.decision]}</div><div className="mt-1 text-sm">{selected.item} · ¥{selected.price.toFixed(2)}</div><div className="mt-3 text-4xl font-black">{selected.result.score}<span className="text-sm font-normal"> / 100</span></div></div><p className="mt-4 rounded-2xl bg-white p-4 text-sm leading-6">{selected.result.comment}</p>{selected.result.reason && <div className="mt-3 rounded-2xl bg-white p-4 text-sm leading-6"><b>主要理由</b><p className="mt-1 text-[#887989]">{selected.result.reason}</p></div>}{selected.result.alternative && <div className="mt-3 rounded-2xl bg-white p-4 text-sm leading-6"><b>替代建议</b><p className="mt-1 text-[#887989]">{selected.result.alternative}</p></div>}<div className="mt-4 grid grid-cols-2 gap-2"><button onClick={() => void share(selected)} className="rounded-2xl bg-[#9284ba] py-3 text-sm font-bold text-white">{selected.sharedMessageId ? '打开私聊' : '发送到私聊'}</button><button onClick={() => void remove(selected)} className="rounded-2xl border border-[#e6d9e7] py-3 text-sm text-[#a57880]">删除记录</button></div></div></div>}
    </div>;
};

export default PurchaseApprovalApp;
