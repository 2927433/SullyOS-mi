import React, {useState} from 'react';
import {ArrowClockwise, MagnifyingGlass, Receipt, ChatsCircle} from '@phosphor-icons/react';
import {filterShijiOrders, type ShijiFilter} from '../../utils/shijiShop';
import {shijiMoney, shijiOrderStatus, type ShijiOrder} from '../../utils/shijiTypes';
import {ShijiArt} from './ShijiArt';

const filters: [ShijiFilter, string][] = [['all','全部'],['goods','好物'],['food','外卖'],['received','收到的'],['payment','代付']];

export default function ShijiReceipts({orders, owner, busy, share, reorder, refresh}:{
    orders: ShijiOrder[]; owner: string; busy: boolean;
    share: (order: ShijiOrder) => void; reorder: (order: ShijiOrder) => void; refresh: () => void;
}) {
    const [filter, setFilter] = useState<ShijiFilter>('all');
    const [all, setAll] = useState(false);
    const [query, setQuery] = useState('');
    const [limit, setLimit] = useState(15);
    const matches = filterShijiOrders(orders, all ? null : owner, filter, query);
    return <div className="sj-stack">
        <div className="sj-row">
            <label className="sj-all"><input type="checkbox" checked={all} onChange={e => {setAll(e.target.checked); setLimit(15);}}/>查看所有人的订单</label>
            <button className="sj-link" disabled={busy} onClick={refresh}><ArrowClockwise size={16}/>刷新</button>
        </div>
        <label className="sj-query"><MagnifyingGlass size={19}/><input type="search" placeholder="搜商品、店名、名字或留言" value={query}
            onChange={e => {setQuery(e.target.value); setLimit(15);}}/></label>
        <div className="sj-tabs">{filters.map(([id,title]) => <button key={id} aria-pressed={id===filter}
            onClick={() => {setFilter(id); setLimit(15);}}>{title}</button>)}</div>
        {!matches.length && <div className="sj-empty"><Receipt size={36}/>
            {!all && !owner && filter === 'received' ?
                <button className="sj-link" onClick={() => setAll(true)}>看看大家送给我的礼物 ›</button> :
                query || filter !== 'all' ? '没找到这样的小票' : '下单后，第一张小票就放在这里。'}
        </div>}
        {matches.slice(0,limit).map(order => <article key={order.id} className={'sj-ticket ' + order.mode}>
            <div className="sj-row"><h3>{order.senderId ? '来自 ' + order.senderName : '送给 ' + order.recipientName}</h3>
                <span className="sj-stamp">{shijiOrderStatus(order)}</span></div>
            <small>{order.mode === 'food' ? '外卖' : '好物'} · {new Date(order.createdAt).toLocaleString('zh-CN', {hour12:false})}</small>
            {order.paymentRequest && <p>请 {order.paymentRequest.payerName} 代付</p>}
            <div className="sj-lines">{order.lines.map(({item,quantity}) => <div key={item.id} className="sj-row">
                <ShijiArt item={item}/><div className="sj-grow">{item.name}<small>{item.shop}　× {quantity}</small></div>
                <strong>{shijiMoney(item.priceCents * quantity)}</strong>
            </div>)}</div>
            {order.note && <blockquote>{order.note}</blockquote>}
            <div className="sj-row"><small>{order.wrapping || '拾集小店'}</small><strong>合计 {shijiMoney(order.totalCents)}</strong></div>
            <div className="sj-actions">
                {(order.senderId || order.recipientId || order.paymentRequest) && <button className="sj-link" disabled={busy}
                    onClick={() => share(order)}><ChatsCircle size={18}/>{order.sharedMessageId || order.senderId ? '查看聊天' : '分享到聊天'}</button>}
                <button className="sj-soft" disabled={busy} onClick={() => reorder(order)}>
                    {order.senderId ? '回送同款' : '再来一单'}
                </button>
            </div>
        </article>)}
        {matches.length > limit && <button className="sj-soft" onClick={() => setLimit(limit+15)}>再翻 15 张</button>}
    </div>;
}
