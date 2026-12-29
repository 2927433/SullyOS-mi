export type ShijiMode='goods'|'food';
export interface ShijiItem {id:string;name:string;description:string;shop:string;category:string;emoji:string;priceCents:number;mode:ShijiMode}
export interface ShijiLine {item:ShijiItem;quantity:number}
export interface ShijiOrder {
    id: string;
    createdAt: number;
    mode: ShijiMode;
    lines: ShijiLine[];
    totalCents: number;
    recipientId: string;
    recipientName: string;
    note: string;
    wrapping?: string;
    sharedMessageId?: number;
    paymentRequest?: { payerId: string; payerName: string; decision?: 'accept' | 'decline' };
    receivedAt?: number;
    eatenAt?: number;
    // Only a gift initiated by the character has a sender. No sender on legacy orders.
    senderId?: string;
    senderName?: string;
    deliveryId?: string;
}
export interface ShijiChatAction {
    action: 'gift' | 'accept' | 'decline' | 'receive' | 'eat';
    orderId?: string;
    mode?: ShijiMode;
    name?: string;
    price?: number;
    note?: string;
}
export interface ShijiApi {enabled:boolean;baseUrl:string;apiKey:string;model:string;presetId?:string}
export const SHIJI_ORDERS='shiji_orders_v1';
export const shijiCartKey = (owner: string, mode: ShijiMode) => 'shiji_bag_v2:' + mode + ':' + owner;

export const shijiMoney=(cents:number)=>'¥'+(cents/100).toFixed(2);

export function shijiOrderStatus(order: ShijiOrder): string {
    if (order.eatenAt) return '已吃过';
    if (order.receivedAt) return '已签收';
    if (order.paymentRequest) {
        return order.paymentRequest.decision === 'accept' ? '已同意代付'
            : order.paymentRequest.decision === 'decline' ? '已婉拒代付' : '待确认代付';
    }
    if (order.senderId) return order.mode === 'food' ? '已点单' : '已寄出';
    return '已创建';
}
