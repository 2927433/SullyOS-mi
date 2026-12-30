import React, { useEffect, useRef, useState } from 'react';
import { CaretLeft, GearSix, Plus, Receipt, ShoppingBag, X } from '@phosphor-icons/react';
import { AppID } from '../types';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import {
  createPurchaseApprovalId, deletePurchaseApproval, listPurchaseApprovals,
  resolvePurchaseApprovalApi, updatePurchaseApproval, type PurchaseApproval,
} from '../utils/purchaseApproval';
import { pickReviewers, runningPurchaseId, runPurchaseReviews, watchPurchases } from '../utils/purchaseRun';
import { reviewsOf, sharePurchaseReview } from '../utils/purchaseTicket';
import { ApiChoice, PurchaseForm, type Application } from './PurchaseForm';
import { PurchaseBook } from './PurchaseBook';
import { PurchaseReceipt } from './PurchaseReceipt';
import './PurchaseApprovalApp.css';
import type { LinkChoice } from '../utils/bankLinks';
import { markAmsgStateDirtyForAll } from '../utils/amsgStateSync';

const tabs = [
  { id: 'home', icon: ShoppingBag, name: '审批台' },
  { id: 'archive', icon: Receipt, name: '小票夹' },
  { id: 'settings', icon: GearSix, name: '设置' },
] as const;
type Tab = typeof tabs[number]['id'];
const apiKey = 'sully:purchase-api';
const withTicket = (items: PurchaseApproval[], ticket: PurchaseApproval) =>
  [ticket, ...items.filter(t => t.id !== ticket.id)].sort((a, b) => b.createdAt - a.createdAt);

export default function PurchaseApprovalApp() {
  const { closeApp, openApp, characters, setActiveCharacterId, apiConfig, apiPresets, userProfile, groups, realtimeConfig, addToast } = useOS();
  const [tab, setTab] = useState<Tab>('home');
  const [form, setForm] = useState(false);
  const [items, setItems] = useState<PurchaseApproval[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selected, setSelected] = useState('');
  const [preview, setPreview] = useState('');
  const [running, setRunning] = useState(runningPurchaseId);
  const [writing, setWriting] = useState(false);
  const [preset, setPreset] = useState(() => localStorage.getItem(apiKey) || '');
  const submitting = useRef('');
  const lock = useRef(false);
  const ticket = items.find(t => t.id === selected);
  const busy = !!running || writing;
  const apiChoice = { preset, presets: apiPresets, systemModel: apiConfig.model, choose: (value: string) => {
    setPreset(value);
    localStorage.setItem(apiKey, value);
  }};
  const apiLabel = preset === 'system' ? apiConfig.model : apiPresets.find(p => p.id === preset)?.name || '先在设置里选择审批方案';

  useEffect(() => {
    let live = true;
    const unsubscribe = watchPurchases(saved => {
      setRunning(runningPurchaseId());
      if (!saved) return;
      setItems(prev => withTicket(prev, saved));
      if (submitting.current === saved.id) {
        submitting.current = '';
        setForm(false);
        setSelected(saved.id);
      }
    });
    void listPurchaseApprovals().then(list => {
      if (live) setItems(prev => prev.length ? [...prev, ...list.filter(t => !prev.some(p => p.id === t.id))] : list);
    }).catch(() => { if (live) setLoadFailed(true); });
    return () => { live = false; unsubscribe(); };
  }, []);

  function back() {
    if (preview) setPreview('');
    else if (form && !submitting.current) setForm(false);
    else if (ticket) setSelected('');
    else if (tab !== 'home') setTab('home');
    else closeApp();
    return true;
  }
  useLocalBackHandler(back, 18, form || !!ticket || tab !== 'home');
  useLocalBackHandler(back, 48, !!preview);

  function getApi() {
    if (!preset) throw new Error('请先在「买吗」里选择审批方案');
    return resolvePurchaseApprovalApi(apiConfig, apiPresets, preset === 'system' ? undefined : preset);
  }
  async function approve(input: Application) {
    if (busy || submitting.current) return;
    try {
      const api = getApi();
      const { ids, ...product } = input;
      const people = pickReviewers(ids, characters);
      const now = Date.now();
      const id = createPurchaseApprovalId();
      submitting.current = id;
      await runPurchaseReviews({
        ...product, id, createdAt: now, updatedAt: now, status: 'pending',
        apiPresetId: preset, apiModel: api.model,
        characterId: people[0].id, characterName: people[0].name,
        reviews: people.map(c => ({ characterId: c.id, characterName: c.name, status: 'pending' })),
      }, people, api, userProfile);
    } catch (err) {
      addToast(err instanceof Error ? err.message : '小票保存失败，请检查储存空间', 'error');
    } finally { submitting.current = ''; }
  }
  async function retry(id: string) {
    if (busy || !ticket) return;
    try {
      await runPurchaseReviews(ticket, characters, getApi(), userProfile, id);
    } catch (err) { addToast(err instanceof Error ? err.message : '重试失败', 'error'); }
  }

  async function write(action: (t: PurchaseApproval) => Promise<PurchaseApproval | void>) {
    if (busy || lock.current || !ticket) return;
    lock.current = true;
    setWriting(true);
    try {
      const saved = await action(ticket);
      if (saved) setItems(prev => withTicket(prev, saved));
    } catch (e) { addToast(e instanceof Error ? e.message : '小票更新失败，请稍后再试', 'error'); }
    finally { lock.current = false; setWriting(false); }
  }
  function share(id: string) {
    if (!characters.some(c => c.id === id)) return;
    void write(async t => {
      const saved = await sharePurchaseReview(t, id);
      setActiveCharacterId(id);
      openApp(AppID.Chat);
      return saved;
    });
  }
  function remove() {
    void write(async t => {
      await deletePurchaseApproval(t.id);
      if (t.outcome === 'bought') markAmsgStateDirtyForAll({ characters, userProfile, groups, realtimeConfig });
      setItems(prev => prev.filter(row => row.id !== t.id));
      setSelected('');
    });
  }
  function edit(patch: Partial<PurchaseApproval>, link?: LinkChoice, favoriteId?: string) {
    void write(async t => {
      const saved = await updatePurchaseApproval(t.id, old => {
        if (!old) throw new Error('小票已移除');
        if (favoriteId) {
          const reviews = reviewsOf(old).map(r => r.characterId === favoriteId ? { ...r, favorite: !r.favorite } : r);
          return { ...old, reviews };
        }
        return { ...old, ...patch };
      }, link);
      if (link || (!favoriteId && t.outcome === 'bought')) {
        markAmsgStateDirtyForAll({ characters, userProfile, groups, realtimeConfig });
      }
      if (link) addToast(link.cancel ? '已取消同步' : '已记在存钱罐', 'success');
      return saved;
    });
  }

  const start = () => setForm(true);
  const top = !form && !ticket;
  const title = form ? '发起审批' : ticket ? '审批小票' : tab === 'home' ? '买吗' : tab === 'archive' ? '小票夹' : '审批设置';
  return <div className="buy-app">
    <header>
      <button aria-label="返回" onClick={back}><CaretLeft size={22}/></button>
      <h1>{title}</h1>
      {top && tab === 'archive' && <button aria-label="发起审批" disabled={busy} onClick={start}><Plus size={22}/></button>}
    </header>
    <main className="buy-scroll" hidden={!top || tab === 'settings'} key={tab}>
      {loadFailed ? <p className="empty">小票夹暂时无法读取，请稍后再打开。</p> :
        <PurchaseBook items={items} archive={tab === 'archive'} start={start} history={() => setTab('archive')}
          open={setSelected} running={running}/>}
    </main>
    {top && tab === 'settings' && <main className="buy-scroll">
      <section className="block">
        <ApiChoice {...apiChoice}/>
        <p className="note">这里的选择只用于「买吗」。方案来自系统设置，提交时每位审批人单独调用一次。带照片请选支持看图的模型。</p>
      </section>
      <section className="block">
        <h2>谁来盖章？</h2>
        <p className="note">每次由你选人。想多听几份意见，就在申请里打开「多人审批」。</p>
        <h2>小票留在哪里？</h2>
        <p className="note">审批人只参考各自可见的记忆。买吃的时，还会参考你在「吃咩」里对 TA 可见的相关记录。审批结果保存在这台设备，只有点「发送到私聊」才会发出那一份批注。</p>
      </section>
    </main>}
    {form && <main className="buy-scroll editor">
      <PurchaseForm characters={characters} api={apiChoice} submit={approve} busy={busy} preview={setPreview}/>
    </main>}
    {ticket && <main className="buy-scroll" key={ticket.id}>
      <PurchaseReceipt ticket={ticket} characters={characters} edit={edit} remove={remove}
        busy={busy} running={running === ticket.id} share={share} retry={retry} preview={setPreview}
        favorite={id => edit({}, undefined, id)} apiLabel={apiLabel}/>
    </main>}
    {top && <nav>{tabs.map(({ id, icon: Icon, name }) =>
      <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
        <span><Icon size={20}/></span>{name}
      </button>)}</nav>}
    {preview && <button className="veil photo-view" aria-label="关闭大图" onClick={() => setPreview('')}>
      <img src={preview} alt="商品大图"/><X size={24}/>
    </button>}
  </div>;
}
