import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useOS } from '../context/OSContext';
import type { Agreement } from '../types';
import { DB } from '../utils/db';

const PALETTE = ['#d9c6d9', '#c9d8e8', '#f0d6b7', '#c9dfd2', '#e8c8c8', '#d8d2ed'];
const EVENT = 'sully:agreements-changed';

const compressCover = (file: File): Promise<string> => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error('封面读取失败'));
    reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error('封面解析失败'));
        image.onload = () => {
            const max = 720;
            const scale = Math.min(1, max / Math.max(image.width, image.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject(new Error('封面压缩失败'));
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        image.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
});

const emptyDraft = (charId: string): Agreement => ({
    id: '', charId, title: '', description: '', kind: 'plan', date: '', plannedTime: '',
    progress: 0, status: 'active', checkins: [], createdAt: 0, updatedAt: 0,
});

const AgreementApp: React.FC = () => {
    const { closeApp, characters, activeCharacterId, addToast } = useOS();
    const [charId, setCharId] = useState(activeCharacterId || characters[0]?.id || '');
    const [agreements, setAgreements] = useState<Agreement[]>([]);
    const [tab, setTab] = useState<'active' | 'calendar' | 'archive'>('active');
    const [kindFilter, setKindFilter] = useState<'all' | 'schedule' | 'plan'>('all');
    const [draft, setDraft] = useState<Agreement | null>(null);
    const [focusId, setFocusId] = useState<string | null>(null);
    const coverRef = useRef<HTMLInputElement>(null);
    const character = characters.find(item => item.id === charId);

    const load = async () => setAgreements((await DB.getAgreementsByCharId(charId)).sort((a, b) => b.updatedAt - a.updatedAt));
    useEffect(() => { if (activeCharacterId) setCharId(activeCharacterId); }, [activeCharacterId]);
    useEffect(() => { if (charId) void load(); }, [charId]);
    useEffect(() => {
        const onChanged = (event: Event) => {
            const detail = (event as CustomEvent).detail;
            if (!detail?.charId || detail.charId === charId) void load();
        };
        window.addEventListener(EVENT, onChanged);
        return () => window.removeEventListener(EVENT, onChanged);
    }, [charId]);
    useEffect(() => {
        try {
            const raw = localStorage.getItem('sully:agreement-focus');
            if (!raw) return;
            localStorage.removeItem('sully:agreement-focus');
            const focus = JSON.parse(raw) as { id?: string; tab?: 'active' | 'archive' };
            if (focus.id) setFocusId(focus.id);
            if (focus.tab === 'active' || focus.tab === 'archive') setTab(focus.tab);
        } catch { /* ignore malformed navigation state */ }
    }, []);
    useEffect(() => {
        if (!focusId || !agreements.length) return;
        const node = document.getElementById(`agreement-${focusId}`);
        if (node) {
            node.scrollIntoView({ behavior: 'smooth', block: 'center' });
            node.classList.add('ring-2', 'ring-[#98727a]');
            window.setTimeout(() => node.classList.remove('ring-2', 'ring-[#98727a]'), 1800);
            setFocusId(null);
        }
    }, [focusId, agreements, tab]);

    const visible = useMemo(() => agreements.filter(item => {
        if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
        return tab === 'archive' ? item.status !== 'active' : tab === 'active' ? item.status === 'active' : true;
    }), [agreements, tab, kindFilter]);
    const save = async () => {
        if (!draft?.title.trim()) return addToast('请写一个约定标题', 'info');
        const now = Date.now();
        const item: Agreement = { ...draft, charId, title: draft.title.trim(), description: draft.description?.trim() || undefined, date: draft.date || undefined, plannedTime: draft.plannedTime || undefined, progress: Math.max(0, Math.min(100, Math.round(draft.progress))), status: draft.progress >= 100 ? 'archived' : draft.status, updatedAt: now, createdAt: draft.createdAt || now, id: draft.id || `agreement-${crypto.randomUUID()}` };
        await DB.saveAgreement(item);
        setDraft(null);
        await load();
        addToast('约定已保存', 'success');
    };
    const patch = async (item: Agreement, changes: Partial<Agreement>) => {
        const next = { ...item, ...changes, updatedAt: Date.now() };
        if (next.status === 'active' && next.progress >= 100) next.progress = 99;
        if (next.progress >= 100) { next.progress = 100; next.status = 'archived'; next.completedAt = Date.now(); }
        await DB.saveAgreement(next);
        await load();
    };
    const remove = async (item: Agreement) => {
        if (!window.confirm(`删除「${item.title}」？`)) return;
        await DB.deleteAgreement(item.id);
        await load();
    };
    const month = new Date();
    const monthDays = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
    const byDate = useMemo(() => new Map(agreements.filter(item => item.date).map(item => [item.date!, item])), [agreements]);

    return <div className="h-full overflow-y-auto bg-[#f5f1ed] text-[#4c4040]">
        <header className="sticky top-0 z-20 border-b border-black/5 bg-[#f5f1ed]/95 px-5 pb-3 pt-[calc(var(--safe-top)+1rem)] backdrop-blur">
            <div className="flex items-center justify-between"><button onClick={closeApp} className="rounded-full px-2 py-1 text-xl">‹</button><div><div className="text-[10px] tracking-[.35em] text-[#a58d8d]">CHARACTER PLANS</div><h1 className="text-xl font-bold">计划</h1></div><button onClick={() => setDraft(emptyDraft(charId))} className="rounded-full bg-[#876b69] px-4 py-2 text-sm text-white">＋</button></div>
            <div className="mt-3 flex gap-2 overflow-x-auto"><select value={charId} onChange={e => setCharId(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-black/10 bg-white/70 px-3 py-2 text-sm">{characters.map(item => <option key={item.id} value={item.id}>{item.name} 的计划本</option>)}</select></div>
            <nav className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-white/60 p-1 text-sm"><button onClick={() => setTab('active')} className={`rounded-xl py-2 ${tab === 'active' ? 'bg-white font-bold shadow-sm' : 'opacity-60'}`}>进行中</button><button onClick={() => setTab('calendar')} className={`rounded-xl py-2 ${tab === 'calendar' ? 'bg-white font-bold shadow-sm' : 'opacity-60'}`}>日历</button><button onClick={() => setTab('archive')} className={`rounded-xl py-2 ${tab === 'archive' ? 'bg-white font-bold shadow-sm' : 'opacity-60'}`}>归档</button></nav>
            <nav className="mt-2 grid grid-cols-3 gap-1 rounded-2xl border border-black/5 bg-white/45 p-1 text-xs"><button onClick={() => setKindFilter('all')} className={`rounded-xl py-1.5 ${kindFilter === 'all' ? 'bg-[#876b69] font-bold text-white' : 'opacity-60'}`}>全部</button><button onClick={() => setKindFilter('schedule')} className={`rounded-xl py-1.5 ${kindFilter === 'schedule' ? 'bg-[#876b69] font-bold text-white' : 'opacity-60'}`}>日程</button><button onClick={() => setKindFilter('plan')} className={`rounded-xl py-1.5 ${kindFilter === 'plan' ? 'bg-[#876b69] font-bold text-white' : 'opacity-60'}`}>长期计划</button></nav>
        </header>
        <main className="space-y-4 p-4 pb-24">
            {tab === 'calendar' ? <section className="rounded-3xl bg-white/75 p-4 shadow-sm"><div className="mb-3 flex items-center justify-between"><h2 className="font-bold">{month.getFullYear()} 年 {month.getMonth() + 1} 月</h2><span className="text-xs opacity-50">{character?.name || '角色'} 的安排</span></div><div className="grid grid-cols-7 gap-1 text-center text-xs opacity-60">{['日','一','二','三','四','五','六'].map(day => <div key={day} className="py-1">{day}</div>)}{Array.from({ length: firstDay }).map((_, i) => <div key={`blank-${i}`} />)}{Array.from({ length: monthDays }).map((_, i) => { const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`; const item = byDate.get(key); return <button key={key} onClick={() => item && setDraft(item)} className={`min-h-12 rounded-xl p-1 ${item ? 'bg-[#e6d6df] text-[#5b444e]' : 'bg-white/50'}`}><span>{i + 1}</span>{item && <span className="mt-1 block truncate text-[9px]">{item.title}</span>}</button>; })}</div></section> : visible.length ? visible.map((item, index) => <article id={`agreement-${item.id}`} key={item.id} className="overflow-hidden rounded-3xl bg-white/80 shadow-sm transition-shadow"><div className="h-24 bg-cover bg-center" style={{ backgroundColor: item.color || PALETTE[index % PALETTE.length], backgroundImage: item.cover ? `url(${item.cover})` : undefined }} /><div className="space-y-3 p-4"><div className="flex items-start justify-between gap-3"><div><div className="text-[10px] tracking-widest opacity-50">{item.kind === 'plan' ? '长期计划' : '日程'}</div><h2 className="mt-1 text-lg font-bold">{item.title}</h2></div><span className="rounded-full bg-black/5 px-2 py-1 text-[10px]">{item.status === 'active' ? `${item.progress}%` : item.status === 'archived' ? '已归档' : '已结束'}</span></div>{item.description && <p className="text-sm leading-6 opacity-70">{item.description}</p>}{item.date && <div className="text-xs opacity-55">{item.date}{item.plannedTime ? ` · ${item.plannedTime}` : ''}</div>}{item.kind === 'plan' && <div className="text-xs font-semibold text-[#876b69]">计划进度 · {item.progress}%</div>}{item.kind === 'plan' && (item.checkins?.length ? <div className="text-xs leading-5 text-[#876b69]">最近打卡 · {item.checkins[item.checkins.length - 1].date}{item.checkins[item.checkins.length - 1].note ? ` · ${item.checkins[item.checkins.length - 1].note}` : ''}</div> : <div className="text-xs text-[#a58d8d]">等待角色在聊天中记录真实进展</div>)}<div className="h-2 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-[#98727a] transition-all" style={{ width: `${item.progress}%` }} /></div><div className="flex flex-wrap gap-2 text-xs"><button onClick={() => setDraft(item)} className="rounded-full bg-black/5 px-3 py-2">查看与编辑</button>{item.status === 'active' && <button onClick={() => patch(item, { status: 'completed', completedAt: Date.now() })} className="rounded-full bg-black/5 px-3 py-2">结束</button>}{item.status !== 'active' && <button onClick={() => patch(item, { status: 'active', completedAt: undefined })} className="rounded-full bg-[#ead8dc] px-3 py-2">恢复进行</button>}<button onClick={() => void remove(item)} className="ml-auto rounded-full px-3 py-2 text-red-400">删除</button></div></div></article>) : <section className="rounded-3xl bg-white/70 p-10 text-center text-sm opacity-60">{tab === 'archive' ? '还没有归档记录' : `这个角色还没有${kindFilter === 'plan' ? '长期计划' : kindFilter === 'schedule' ? '日程' : '计划'}。点击右上角 ＋ 创建。`}</section>}
        </main>
        {draft && <div className="fixed inset-0 z-50 flex items-end bg-black/30 sm:items-center sm:justify-center"><div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#fffaf7] p-5 sm:rounded-3xl"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">{draft.id ? '编辑计划' : '新建计划'}</h2><button onClick={() => setDraft(null)} className="text-xl opacity-50">×</button></div><div className="space-y-3"><input value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="标题，例如：准备新展览" className="w-full rounded-2xl border border-black/10 bg-white p-3" /><textarea value={draft.description || ''} onChange={e => setDraft({ ...draft, description: e.target.value })} placeholder="计划说明" rows={3} className="w-full rounded-2xl border border-black/10 bg-white p-3" /><div className="grid grid-cols-2 gap-2"><select value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value as Agreement['kind'] })} className="rounded-2xl border border-black/10 bg-white p-3"><option value="plan">长期计划</option><option value="schedule">日程</option></select><input type="date" value={draft.date || ''} onChange={e => setDraft({ ...draft, date: e.target.value })} className="rounded-2xl border border-black/10 bg-white p-3" /></div><input type="time" value={draft.plannedTime || ''} onChange={e => setDraft({ ...draft, plannedTime: e.target.value })} className="w-full rounded-2xl border border-black/10 bg-white p-3" /><div className="rounded-2xl bg-[#f4ebe9] p-3 text-sm text-[#876b69]">当前进度 · {draft.progress}%<p className="mt-1 text-xs opacity-75">进度只由角色在聊天中根据真实进展更新</p></div><button onClick={() => coverRef.current?.click()} className="w-full rounded-2xl border border-dashed border-black/20 p-3 text-sm">{draft.cover ? '更换封面' : '上传封面（自动压缩，仅保存在本机）'}</button><input ref={coverRef} type="file" accept="image/*" className="hidden" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; try { const cover = await compressCover(file); setDraft(prev => prev ? { ...prev, cover } : prev); } catch { addToast('封面压缩失败', 'error'); } e.target.value = ''; }} /><button onClick={() => setDraft({ ...draft, color: PALETTE[agreements.length % PALETTE.length] })} className="w-full rounded-2xl bg-black/5 p-3 text-sm">使用自动主题色</button><button onClick={() => void save()} className="w-full rounded-2xl bg-[#876b69] p-3 font-bold text-white">保存计划</button></div></div></div>}
    </div>;
};

export default AgreementApp;
