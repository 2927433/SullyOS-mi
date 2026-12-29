import React, { useEffect, useState } from 'react';
import { shijiMoney, shijiOrderStatus, type ShijiOrder } from '../../utils/shijiTypes';
import { ShijiArt, ShijiPuppy } from '../shiji/ShijiArt';
import './ShijiOrderCard.css';

export default function ShijiOrderCard({ order }: { order: ShijiOrder }) {
  // The in-view chat message can outlive its IndexedDB snapshot.
  const [update, setUpdate] = useState<ShijiOrder>();
  useEffect(() => {
    const onOrder = (event: Event) => {
      const next = (event as CustomEvent<ShijiOrder>).detail;
      if (next?.id === order.id) setUpdate(next);
    };
    window.addEventListener('shiji-orders-changed', onOrder);
    return () => window.removeEventListener('shiji-orders-changed', onOrder);
  }, [order.id]);

  const receipt = update?.id === order.id ? update : order;
  const { lines, note, mode, paymentRequest, senderId, senderName, recipientName, wrapping } = receipt;
  const status = shijiOrderStatus(receipt);
  return (
    <article className="shiji-receipt" aria-label="拾集小票" data-mode={mode}>
      <div className="shiji-receipt-heading">
        <ShijiPuppy className="shiji-receipt-puppy" />
        <div className="shiji-receipt-kind">
          <strong>拾集 · {mode === 'food' ? '外卖' : '好物'}</strong>
          <span>{senderId ? '来自 ' + (senderName || 'TA') : '送给 ' + recipientName}</span>
        </div>
        <span className="shiji-receipt-stamp" aria-live="polite">{status}</span>
      </div>
      <div className="shiji-receipt-body">
        {paymentRequest && (
          <div className="shiji-receipt-payer">
            {paymentRequest.decision
              ? paymentRequest.payerName + (paymentRequest.decision === 'accept' ? ' 答应帮忙代付' : ' 婉拒了代付')
              : '请 ' + paymentRequest.payerName + ' 帮忙代付'}
          </div>
        )}
        {Array.isArray(lines) && lines.slice(0, 20).map((line, i) => line?.item && (
          <div className="shiji-receipt-line" key={i}>
            <ShijiArt className="shiji-receipt-art" item={line.item} />
            <div className="shiji-receipt-description">
              <strong>{line.item.name}</strong>
              <span>× {line.quantity}</span>
            </div>
            <span className="shiji-receipt-price">{shijiMoney(line.item.priceCents * line.quantity)}</span>
          </div>
        ))}
        {note && <div className="shiji-receipt-note">{note}</div>}
        <div className="shiji-receipt-footer">
          <span>{wrapping || (mode === 'food' ? '外卖小票' : '购物小票')}</span>
          <span>合计 <strong>{shijiMoney(receipt.totalCents)}</strong></span>
        </div>
      </div>
    </article>
  );
}
