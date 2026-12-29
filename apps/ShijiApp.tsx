import React, {useEffect, useRef, useState} from 'react';
import {ArrowClockwise, Bag, CaretLeft, GearSix, Heart, MagnifyingGlass, Minus, Plus, X} from '@phosphor-icons/react';
import {useOS} from '../context/OSContext';
import {AppID} from '../types';
import {DB} from '../utils/db';
import {fitEditorViewport} from '../utils/fitEditorViewport';
import {useLocalBackHandler} from '../hooks/useLocalBackHandler';
import {useAppShortcut} from '../utils/appShortcutLaunch';
import {generateShijiCatalog, resolveShijiApi, shijiMoney, makeShijiOrder, commitShijiOrder, loadShijiOrders} from '../utils/shiji';
import type {ShijiApi, ShijiItem, ShijiMode, ShijiOrder} from '../utils/shijiTypes';
import {addToBag, claimLegacyFood, readShijiShelf, SHIJI_API_KEY, SHIJI_SHOP_CHANGED, type ShijiShelf, updateShijiShelf, windowGoods} from '../utils/shijiShop';
import {ShijiArt, ShijiPuppy} from '../components/shiji/ShijiArt';
import ShijiSettings from '../components/shiji/ShijiSettings';
import ShijiReceipts from '../components/shiji/ShijiReceipts';
import ShijiOrderCard from '../components/chat/ShijiOrderCard';
import './shiji.css';

type Page = ShijiMode | 'wishes' | 'orders';
type Panel = 'settings' | 'bag' | 'checkout' | 'preview' | 'detail' | 'idea' | 'transfer';
type Route = {owner:string; page:Page; bag?:boolean};
const tabs: [Page, string][] = [['goods','逛逛'], ['food','外卖'], ['wishes','想送 TA'], ['orders','小票夹']];

function Sheet({title, close, children, busy, error}: {
    title:string; close:()=>void; children:React.ReactNode; busy:boolean; error:string;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = ref.current!;
        dialog.showModal();
        const cleanup = fitEditorViewport(dialog, dialog.querySelector<HTMLElement>('.sj-body')!, 'sj');
        return () => {cleanup(); dialog.close();};
    }, []);
    return <dialog ref={ref} aria-label={title} className="sj-sheet" onCancel={e => {e.preventDefault(); close();}}>
        <div className="sj-row sj-sheet-head"><h2>{title}</h2>
            <button className="sj-icon" aria-label="关闭" disabled={busy} onClick={close}><X size={20}/></button></div>
        {error && <div className="sj-error" role="alert">{error}</div>}
        <div className="sj-body">{children}</div>
    </dialog>;
}

export default function ShijiApp() {
    const {characters} = useOS();
    const [route, setRoute] = useState<Route>({owner:'', page:'goods'});
    const [launch, setLaunch] = useState(0);
    useAppShortcut(AppID.Songwriting, intent => {
        const owner = characters.find(c => c.id === intent.characterId)?.id || '';
        const page = intent.entryId === 'food' || intent.entryId === 'orders' ? intent.entryId : 'goods';
        setRoute({owner, page});
        setLaunch(n => n+1);
    });
    // A new recipient gets a fresh view, including drafts and in-flight search state.
    return <Shop key={launch + ':' + route.owner} route={route} navigate={setRoute}/>;
}

function Shop({route, navigate}: {route:Route; navigate:(r:Route)=>void}) {
    const {characters, userProfile, apiPresets, openApp, closeApp, setActiveCharacterId, addToast} = useOS();
    const {owner} = route;
    const recipient = characters.find(c => c.id === owner);
    const [page, setPage] = useState<Page>(route.page);
    const [panel, setPanel] = useState<Panel | null>(route.bag ? 'bag' : null);
    const [shelf, setShelf] = useState<ShijiShelf>();
    const [orders, setOrders] = useState<ShijiOrder[]>([]);
    const [api, setApi] = useState<ShijiApi | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<ShijiItem>();
    const [reason, setReason] = useState('');
    const [idea, setIdea] = useState('');
    const [target, setTarget] = useState('');
    const [payerId, setPayerId] = useState('');
    const [note, setNote] = useState('');
    const [wrapping, setWrapping] = useState('');
    const [preview, setPreview] = useState<ShijiOrder>();
    const [windowOnly, setWindowOnly] = useState(false);
    const main = useRef<HTMLElement>(null);
    const locked = useRef(false);
    const mounted = useRef(false);
    const controller = useRef<AbortController>();
    const mode: ShijiMode = page === 'food' ? 'food' : 'goods';
    const food = mode === 'food';
    const bagName = food ? '餐袋' : '礼袋';
    const lines = shelf?.bags[mode] || [];
    const count = lines.reduce((n,l) => n + l.quantity,0);
    const total = lines.reduce((n,l) => n + l.quantity*l.item.priceCents,0);
    const wishes = shelf?.favorites || [];
    const liked = (item: ShijiItem) => wishes.find(w => w.item.id === item.id);
    const local = windowOnly || !shelf?.catalogs[mode].length;
    const catalog = local ? windowGoods[mode] : shelf.catalogs[mode];
    const name = recipient?.name || (owner ? '原角色' : '我自己');

    useEffect(() => {
        mounted.current = true;
        let current = true;
        Promise.all([readShijiShelf(owner), DB.getAssetRaw(SHIJI_API_KEY)]).then(([data, saved]) => {
            if (current) {setShelf(data); setApi(saved);}
        }).catch(() => {if (current) setError('小店资料读取失败，原有数据已保留。请重新打开拾集。');});
        function onShelf(e:Event) {
            const detail = (e as CustomEvent).detail;
            if (detail.owner === owner) setShelf(detail.next);
        }
        window.addEventListener(SHIJI_SHOP_CHANGED,onShelf);
        return () => {
            current = mounted.current = false;
            controller.current?.abort();
            window.removeEventListener(SHIJI_SHOP_CHANGED,onShelf);
        };
    }, [owner]);

    useEffect(() => {
        if (page !== 'orders') return;
        let current = true;
        const read = () => loadShijiOrders().then(list => { if (current) setOrders(list); })
            .catch(() => { if (current) setError('小票暂时读不到，请稍后刷新。'); });
        void read();
        window.addEventListener('shiji-orders-changed',read);
        window.addEventListener('focus',read);
        return () => {
            current = false;
            window.removeEventListener('shiji-orders-changed',read);
            window.removeEventListener('focus',read);
        };
    }, [page]);

    function run(task: () => Promise<void>) {
        if (locked.current) return;
        locked.current = true;
        setBusy(true);
        setError('');
        void task().catch(e => {
            if (mounted.current) setError(e instanceof Error ? e.message : '这次没能保存，请再试一次');
        }).finally(() => {
            locked.current = false;
            if (mounted.current) setBusy(false);
        });
    }
    function show(next:Panel | null) { setError(''); setPanel(next); }
    function close() {
        if (!locked.current) show(panel === 'preview' ? 'checkout' : panel === 'checkout' ? 'bag' : null);
    }
    useLocalBackHandler(() => {close(); return true;}, 60, !!panel);
    function switchPage(next:Page, keyword = '') {
        setWindowOnly(false);
        setQuery(keyword);
        setNote(''); setWrapping(''); setPayerId('');
        setPage(next); show(null);
        if (main.current) main.current.scrollTop = 0;
    }
    const edit = (change: (s: ShijiShelf) => void, after?: () => void) => run(async () => {
        await updateShijiShelf(owner, change);
        if (mounted.current) after?.();
    });

    function search() {
        if (food && !recipient) { setError('请先在上方选好收餐人'); return; }
        if (owner && !recipient) { setError('这位角色已不存在，请重新选择'); return; }
        let config;
        try { config = resolveShijiApi(api, apiPresets); }
        catch (e) { setPanel('settings'); setError((e as Error).message); return; }
        const activeApi = config;
        run(async () => {
            const request = new AbortController();
            controller.current = request;
            const items = await generateShijiCatalog({mode, query, api:activeApi, char:recipient, user:userProfile,
                previous:catalog.map(item => item.name), signal:request.signal});
            if (request.signal.aborted) return;
            await updateShijiShelf(owner, s => {s.catalogs[mode] = items;});
            setWindowOnly(false);
        });
    }
    function toggle(item:ShijiItem) {
        edit(s => {
            const index = s.favorites.findIndex(w => w.item.id === item.id);
            if (index >= 0) s.favorites.splice(index, 1);
            else s.favorites.unshift({item, reason:''});
        });
    }
    function add(item:ShijiItem) {
        edit(s => {
            addToBag(s, [{item, quantity:1}]);
            if (panel === 'detail' && selected?.id === item.id && liked(item)) {
                const entry = s.favorites.find(w => w.item.id === item.id);
                if (entry) entry.reason = reason;
            }
        }, () => {
            if (page === 'wishes') switchPage(item.mode);
            if (panel === 'detail') show('bag');
            else addToast('已放进' + (item.mode === 'food' ? '餐袋' : '礼袋'), 'success');
        });
    }
    function adjust(item:ShijiItem, delta:number) {
        edit(s => {
            const bag = s.bags[item.mode];
            const index = bag.findIndex(l => l.item.id === item.id);
            if (index < 0) return;
            if (delta > 0) addToBag(s, [{item, quantity:1}]);
            else if (--bag[index].quantity <= 0) bag.splice(index,1);
        });
    }

    function chat(id: string) {
        if (!characters.some(c => c.id === id)) throw new Error('这位角色已不存在');
        setActiveCharacterId(id); openApp(AppID.Chat);
    }
    function share(order: ShijiOrder) {
        run(async () => {
            if (!order.sharedMessageId && !order.senderId) {
                const saved = await commitShijiOrder(order,true);
                setOrders(list => list.map(o => o.id === order.id ? saved : o));
            }
            chat(order.senderId || order.paymentRequest?.payerId || order.recipientId);
        });
    }
    function reorder(order: ShijiOrder) {
        run(async () => {
            const target = order.senderId || order.recipientId;
            if (target && !characters.some(c => c.id === target)) throw new Error('原角色已不存在，请重新挑选');
            await updateShijiShelf(target, s => addToBag(s, order.lines));
            if (target !== owner) navigate({owner:target,page:order.mode,bag:true});
            else {switchPage(order.mode); show('bag');}
        });
    }
    function confirm(action:'local'|'share'|'pay'|'preview') {
        run(async () => {
            if (owner && !recipient) throw new Error('请重新选择收件人');
            const payer = characters.find(c => c.id === payerId);
            if (action === 'pay' && !payer) throw new Error('请选择代付人');
            const order = makeShijiOrder(lines,mode,recipient,note);
            if (wrapping) order.wrapping = wrapping;
            if ((action === 'pay' || action === 'preview') && payer) order.paymentRequest = {payerId:payer.id, payerName:payer.name};
            if (action === 'preview') {setPreview(order); show('preview'); return;}
            const saved = await commitShijiOrder(order,action !== 'local',true);
            setShelf(current => current && {...current,bags:{...current.bags,[mode]:[]}});
            setNote(''); setWrapping(''); setPayerId(''); show(null);
            if (action !== 'local') chat(saved.paymentRequest?.payerId || owner);
            else {switchPage('orders'); addToast('小票已收好，未发到聊天','success');}
        });
    }

    const detail = (item:ShijiItem) => {
        setSelected(item); setReason(liked(item)?.reason || ''); show('detail');
    };
    const heart = (item:ShijiItem, withText=false) => <button className={'sj-heart' + (withText ? ' labeled' : '')} disabled={busy}
        aria-label={(liked(item) ? '取消收藏 ' : '收藏 ') + item.name}
        aria-pressed={!!liked(item)} onClick={() => toggle(item)}>
        <Heart size={21} weight={liked(item) ? 'fill' : 'regular'}/>{withText && (liked(item) ? '已收藏' : '想送 TA')}
    </button>;
    const grid = (items: ShijiItem[]) => <div className="sj-grid">{items.map((item,i) =>
        <article className={'sj-item tone-' + i%4} key={item.id}>
            <button className="sj-details" onClick={() => detail(item)} disabled={busy}>
                <div className="sj-drawing"><ShijiArt item={item}/></div>
                <strong>{item.name}</strong><small>{item.shop}</small>
            </button>
            {heart(item)}
            <div className="sj-price sj-row"><strong>{shijiMoney(item.priceCents)}</strong>
                <button disabled={busy} aria-label={'加入 ' + item.name} onClick={() => add(item)}><Plus size={18} weight="bold"/></button></div>
        </article>
    )}</div>;
    const bagList = <div className="sj-lines">{lines.map(({item,quantity}) =>
        <div key={item.id} className="sj-row"><ShijiArt item={item}/>
            <div className="sj-grow"><strong>{item.name}</strong><small>{shijiMoney(item.priceCents)} × {quantity}</small></div>
            {panel === 'bag' ? <div className="sj-step">
                <button disabled={busy} aria-label={'减少 ' + item.name} onClick={() => adjust(item,-1)}><Minus size={14}/></button>
                <b>{quantity}</b>
                <button disabled={busy || quantity >= 99} aria-label={'增加 ' + item.name} onClick={() => adjust(item,1)}><Plus size={14}/></button>
            </div> : <strong>{shijiMoney(item.priceCents*quantity)}</strong>}
        </div>
    )}</div>;
    const labels: Record<Panel,string> = {detail: selected?.shop || '拾集', idea:'记下心意', transfer:'选好收餐人', settings:'小店设置',
        checkout:'确认订单', bag: name + '的' + bagName, preview:'聊天小卡预览'};
    const isShop = page === 'goods' || page === 'food';
    return <div className="shiji-app">
        <header className="sj-header">
            <div className="sj-awning" aria-hidden/>
            <div className="sj-row">
                <button aria-label="返回桌面" className="sj-icon" onClick={closeApp}><CaretLeft size={22} weight="bold"/></button>
                <h1>拾集</h1>
                <label className="sj-for">{page === 'orders' ? '查看' : '送给'}
                    <select disabled={busy} aria-label="为谁挑选" value={owner} onChange={e => navigate({owner:e.target.value,page})}>
                        <option value="">{food ? '选收餐人' : '我自己'}</option>
                        {owner && !recipient && <option value={owner}>原角色已移除</option>}
                        {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                </label>
                <button aria-label="拾集设置" className="sj-icon" disabled={!shelf || busy} onClick={() => show('settings')}><GearSix size={22}/></button>
            </div>
            <nav>{tabs.map(([id,title]) => <button disabled={busy} key={id} aria-pressed={page === id}
                onClick={() => switchPage(id)}>{title}</button>)}</nav>
        </header>
        {!panel && error && <p className="sj-error" role="alert">{error}</p>}
        <main ref={main} className="sj-main" aria-busy={busy}>
            {!shelf && !error && <div className="sj-empty">店长正在整理货架…</div>}
            {shelf && isShop && <>
                <section className={'sj-window ' + mode}>
                    <div><small>街角小店 · 营业中</small>
                        <h2>{recipient ? '给' + name + (food ? '添一餐' : '挑礼物') : food ? '今天吃点什么？' : '给自己挑件小物'}</h2>
                        <p>{food ? <>热乎的，还是甜的？<br/>趁热送到手边。</> : <>今天逛到的好东西，<br/>先偷偷藏好。</>}</p>
                    </div>
                    <ShijiPuppy className="sj-puppy"/>
                </section>
                <form className="sj-query" onSubmit={e => {e.preventDefault(); search();}}>
                    <MagnifyingGlass size={19}/>
                    <input type="search" aria-label="搜索商品或餐食" disabled={busy} maxLength={300} value={query}
                        onChange={e => setQuery(e.target.value)} placeholder={food ? '搜餐食、口味或店名' : '想挑点什么？'}/>
                    <button className="sj-primary" disabled={busy} type="submit">搜索</button>
                </form>
                <div className="sj-tabs">{(food ? ['家常饭','面食','轻食','奶茶','甜品'] : ['日用','穿搭','数码','文具','送礼']).map(tag =>
                    <button key={tag} disabled={busy} aria-pressed={tag===query} onClick={() => setQuery(query===tag ? '' : tag)}>{tag}</button>)}</div>
                <div className="sj-row sj-subhead">
                    <h3>{local ? food ? '附近的味道' : '橱窗里的小物' : '店长挑选'}</h3>
                    {!!shelf.catalogs[mode].length && <button className="sj-link" disabled={busy}
                        onClick={() => setWindowOnly(!windowOnly)}>{windowOnly ? '上次挑选' : '看现货'}</button>}
                    <button className="sj-link" disabled={busy} onClick={search}><ArrowClockwise size={15}/>{busy ? '稍等…' : '换一批'}</button>
                </div>
                {grid(catalog)}
            </>}
            {shelf && page === 'wishes' && <div className="sj-stack">
                <div className="sj-row"><h2>{owner ? '想送给' + name : '我的心愿单'}</h2>
                    <button className="sj-soft" disabled={busy} onClick={() => {setIdea(''); show('idea');}}><Plus/>记一句</button></div>
                {shelf.ideas.map(i => <article className="sj-idea" key={i.id}>
                    <small>{new Date(i.createdAt).toLocaleDateString()} · 仅自己可见</small>
                    <p>{i.text}</p>
                    <div className="sj-row">
                        <button disabled={busy} onClick={() => edit(s => {s.ideas = s.ideas.filter(row => row.id !== i.id);})}>移除</button>
                        <button className="sj-link" onClick={() => switchPage('goods')}>去挑礼物 ›</button>
                    </div>
                </article>)}
                {!shelf.ideas.length && <div className="sj-idea"><p>长按私聊里的一句话，就能把送礼的灵感收在这里。只有你看得到。</p></div>}
                <h3>悄悄收藏 · {wishes.length}</h3>
                {wishes.length ? grid(wishes.map(w => w.item)) : <button className="sj-empty" onClick={() => switchPage('goods')}>
                    <Heart size={28}/>点一下商品上的爱心，留到下次慢慢挑。</button>}
            </div>}
            {shelf && page === 'orders' && <ShijiReceipts owner={owner} orders={orders} busy={busy} share={share} reorder={reorder}
                refresh={() => run(async () => setOrders(await loadShijiOrders()))}/>}
        </main>
        {shelf && isShop && <footer>
            <div className="sj-row sj-foot">
                <button disabled={busy} aria-label="查看购物车" onClick={() => show('bag')}><Bag size={20}/>{bagName} · {count}</button>
                <strong>{shijiMoney(total)}</strong>
                <button disabled={busy} className="sj-primary" onClick={() => show('bag')}>看看{bagName}</button>
            </div>
        </footer>}
        {shelf && panel && <Sheet key={panel} title={labels[panel]} close={close} busy={busy} error={error}>
            {panel === 'settings' && <ShijiSettings owner={owner} initial={api} busy={busy} run={run}
                saved={value => {setApi(value); show(null); addToast('小店设置已保存','success');}}/>}
            {panel === 'idea' && <div className="sj-stack">
                <label>仅自己可见<textarea rows={4} maxLength={600} placeholder="有什么想悄悄记住的？" value={idea} onChange={e => setIdea(e.target.value)}/></label>
                <button className="sj-primary" disabled={busy || !idea.trim()} onClick={() => edit(s => {
                    s.ideas.unshift({id:-Date.now(),createdAt:Date.now(),text:idea.trim()});
                },() => show(null))}>收好</button>
            </div>}
            {panel === 'detail' && selected && <div className="sj-stack">
                <div className="sj-art"><ShijiArt item={selected}/></div>
                <div className="sj-row"><h2>{selected.name}</h2><strong>{shijiMoney(selected.priceCents)}</strong></div>
                <p>{selected.description}</p>
                {liked(selected) && <label>收藏理由 · 仅自己可见
                    <textarea maxLength={300} rows={3} placeholder="悄悄记下当时的念头…" value={reason} onChange={e => setReason(e.target.value)}/>
                </label>}
                {liked(selected) && reason !== liked(selected)?.reason && <button className="sj-soft" disabled={busy} onClick={() =>
                    edit(s => {const entry = s.favorites.find(w => w.item.id === selected.id); if (entry) entry.reason = reason;})}>保存理由</button>}
                <div className="sj-row">{heart(selected,true)}
                    <button className="sj-primary" disabled={busy} onClick={() => add(selected)}>放进{selected.mode === 'food' ? '餐袋' : '礼袋'}</button>
                </div>
            </div>}
            {panel === 'transfer' && <div className="sj-stack">
                <p>把这份餐袋转到 TA 的小店，和 TA 原来的餐袋合并。</p>
                <select value={target} aria-label="选择收餐人" onChange={e => setTarget(e.target.value)}>
                    <option value="">选择收餐人</option>
                    {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button className="sj-primary" disabled={!target || busy} onClick={() => run(async () => {
                    await claimLegacyFood(target); navigate({owner:target,page:'food',bag:true});
                })}>转入餐袋</button>
            </div>}
            {panel === 'bag' && <div className="sj-stack">
                {count ? <>
                    {bagList}
                    <div className="sj-row"><span>共 {count} 件</span><strong>合计 {shijiMoney(total)}</strong></div>
                    <button disabled={busy} className="sj-primary" onClick={() => show(food && !recipient ? 'transfer' : 'checkout')}>
                        {food && !recipient ? '选择收餐人' : '去结算'}</button>
                </> : <button className="sj-empty" onClick={close}><Bag size={34}/>袋子还是空的，去逛逛吧。</button>}
            </div>}
            {panel === 'checkout' && <fieldset className="sj-stack" disabled={busy}>
                <h3>送给 {name}</h3>{bagList}
                <label>{food ? '打包方式' : '礼物包装'}
                    <select value={wrapping} onChange={e => setWrapping(e.target.value)}>
                        <option value="">店家原装</option>
                        {(food ? ['保温餐袋','牛皮纸餐袋','不放餐具'] : ['牛皮纸袋','雾蓝丝带礼盒','小狗印章礼袋']).map(w => <option key={w}>{w}</option>)}
                    </select>
                </label>
                <label>随单小卡<textarea rows={3} value={note} maxLength={500} placeholder="想留句话吗？" onChange={e => setNote(e.target.value)}/></label>
                <label>请 TA 代付（可选）<select aria-label="选择代付角色" value={payerId} onChange={e => setPayerId(e.target.value)}>
                    <option value="">不用代付</option>
                    {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select></label>
                <div className="sj-row"><strong>合计 {shijiMoney(total)}</strong>
                    {(recipient || payerId) && <button className="sj-link" onClick={() => confirm('preview')}>预览聊天卡片 ›</button>}
                </div>
                {payerId ? <button className="sj-primary" onClick={() => confirm('pay')}>发给 {characters.find(c => c.id === payerId)?.name} 请求代付</button> :
                    <>{recipient && <button className="sj-primary" onClick={() => confirm('share')}>下单并分享到聊天</button>}
                        <button className={recipient ? 'sj-soft' : 'sj-primary'} onClick={() => confirm('local')}>仅下单，不分享</button></>}
            </fieldset>}
            {panel === 'preview' && preview && <div className="sj-stack sj-center"><ShijiOrderCard order={preview}/><button className="sj-soft" onClick={close}>返回确认订单</button></div>}
        </Sheet>}
    </div>;
}
