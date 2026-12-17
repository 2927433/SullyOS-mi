import type { Message } from '../types';
import { getBlobForRef, isBlobRef } from './blobRef';
import { flattenContentPartsToText } from './promptMessageCleanup';

/** 一次请求里的历史图片预算，避免移动端请求体和网页进程被原图撑爆。 */
export const CHAT_IMAGE_BUDGET_BYTES = 12 * 1024 * 1024;
export const LARGE_IMAGE_ROUND_BYTES = 8 * 1024 * 1024;
export const LARGE_IMAGE_ROUND_NOTICE_KEY = 'chat_large_image_round_notice_shown';

const imageBytes = async (url: string): Promise<number> => {
    try {
        if (isBlobRef(url)) return (await getBlobForRef(url))?.size ?? 0;
        if (url.startsWith('data:')) return Math.floor(url.length * 0.75);
    } catch { /* 无法读取大小时不阻塞发送 */ }
    return 0;
};

type RoleMessage = { role: string };
const lastRoundStart = (messages: readonly RoleMessage[]): number => {
    let start = messages.length;
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        if (messages[index].role === 'user') { start = index; break; }
    }
    while (start > 0 && start < messages.length && messages[start - 1].role !== 'assistant') start -= 1;
    return start;
};

const entryImageBytes = async (content: unknown): Promise<number> => {
    if (!Array.isArray(content)) return 0;
    let total = 0;
    for (const part of content) {
        const url = part?.type === 'image_url' ? part.image_url?.url : undefined;
        if (typeof url === 'string') total += await imageBytes(url);
    }
    return total;
};

/**
 * 历史图片超过总预算时，从最早的消息开始转换为文字占位。
 * 最近一轮用户消息始终保留，因为它就是当前请求要回答的内容。
 */
export async function fitChatImagesToBudget<T extends { role: string; content: any }>(messages: T[]): Promise<T[]> {
    const sizes = await Promise.all(messages.map(message => entryImageBytes(message.content)));
    let total = sizes.reduce((sum, size) => sum + size, 0);
    if (total <= CHAT_IMAGE_BUDGET_BYTES) return messages;
    const result = [...messages];
    const protectedFrom = lastRoundStart(messages);
    for (let index = 0; index < protectedFrom && total > CHAT_IMAGE_BUDGET_BYTES; index += 1) {
        if (sizes[index] === 0) continue;
        result[index] = { ...result[index], content: flattenContentPartsToText(result[index].content) };
        total -= sizes[index];
    }
    return result;
}

/** 最近一轮图片超过提醒线时只提醒一次，调用方可以自行显示提示。 */
export async function claimLargeImageRoundNotice(messages: readonly Pick<Message, 'role' | 'type' | 'content'>[]): Promise<boolean> {
    try { if (localStorage.getItem(LARGE_IMAGE_ROUND_NOTICE_KEY) === '1') return false; } catch { return false; }
    let total = 0;
    for (let index = lastRoundStart(messages); index < messages.length; index += 1) {
        const message = messages[index];
        if (message.role === 'user' && message.type === 'image' && typeof message.content === 'string') {
            total += await imageBytes(message.content);
        }
    }
    if (total <= LARGE_IMAGE_ROUND_BYTES) return false;
    try { localStorage.setItem(LARGE_IMAGE_ROUND_NOTICE_KEY, '1'); } catch { /* ignore */ }
    return true;
}
