import { shijiMoney, shijiOrderStatus, type ShijiOrder } from './shijiTypes';

/** Keep old shares, received gifts and updated receipts in the correct point of view. */
export function formatShijiOrderForContext(order: ShijiOrder, viewerId?: string): string {
    const recipient = order.recipientId && order.recipientId === viewerId
        ? '你（' + order.recipientName + '）' : order.recipientName;
    const body = [
        ...(Array.isArray(order.lines) ? order.lines.slice(0, 20).map(({ item, quantity }) =>
            item?.name + ' ×' + quantity + ' ' + shijiMoney(item?.priceCents * quantity)) : []),
        '合计：' + shijiMoney(order.totalCents),
        order.wrapping && '包装：' + order.wrapping,
        order.note && '留言：' + order.note,
    ];
    const kind = order.mode === 'food' ? '外卖' : '购物';
    const status = shijiOrderStatus(order);
    if (order.senderId) {
        const sender = order.senderId === viewerId ? '你' : order.senderName;
        return ['[拾集' + kind + ' · ' + sender + '送给对方]', ...body,
            '[订单状态：' + status + '。不要重复寄送，也不代表对方已经收到或吃过。]'].filter(Boolean).join('\n');
    }
    const pay = order.paymentRequest;
    const payment = pay && !pay.decision
        ? '[拾集代付请求] 请' + (pay.payerId === viewerId ? '你' : pay.payerName) + '帮我代付这份订单，可以同意或拒绝。这是代付请求，不代表已经付款。'
        : '';
    return [payment, '[拾集' + kind + '订单]', '收件人：' + recipient, ...body,
        '[订单状态：' + status + '。' + (pay?.decision === 'accept' ? '同意代付不代表已经付款。' : '')
        + '按现有世界观自然回应，不编造已签收、吃完或付款。]'].filter(Boolean).join('\n');
}
