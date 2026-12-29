import type { ShijiChatAction } from './shijiTypes';

// Only a standalone tag in the actual reply is actionable. Remove broken,
// repeated or quoted tags from presentation too, including notification text.
export const stripShijiTags = (text: string) => text.replace(
    /\[\[[ \t]*SHIJI[ \t]*[:：](?:[^\[\]]*?\]\]|[^\r\n]*(?:\r?\n[ \t]*["{}][^\r\n]*)*)/gi, '',
);

export function parseShijiAction(value: unknown): ShijiChatAction | undefined {
    if (!value || typeof value !== 'object') return;
    const { action, orderId, mode, name, price, note } = value as ShijiChatAction;
    if (action === 'gift') {
        if ((mode !== 'goods' && mode !== 'food') || typeof name !== 'string'
            || !name.trim() || name.length > 60 || /[\r\n[\]<>]/.test(name)
            || typeof price !== 'number' || !/^\d{1,6}(?:\.\d{1,2})?$/.test(String(price)) || price <= 0
            || (note !== undefined && (typeof note !== 'string' || /[[\]<>]/.test(note) || note.length > 500))) return;
        return { action, mode, name, price, note };
    }
    if (action !== 'accept' && action !== 'decline' && action !== 'receive' && action !== 'eat') return;
    if (typeof orderId !== 'string' || !/^[\w-]{1,100}$/.test(orderId)) return;
    return { action, orderId };
}

/** Pure, shared with the Worker. Never infer a purchase from ordinary prose. */
export function extractShijiAction(text: string): ShijiChatAction | undefined {
    if (!/\[\[[ \t]*SHIJI/i.test(text)) return;
    const visible = text
        .replace(/<(think|thinking|thought|译文|字幕)>[\s\S]*?(?:<\/\1>|$)/gi, '')
        .replace(/\[html\][\s\S]*?(?:\[\/html\]|$)/gi, '')
        .replace(/```[\s\S]*?(?:```|$)/g, '');
    const tag = /^[ \t]*\[\[[ \t]*SHIJI[ \t]*[:：][ \t]*([^\r\n[\]]{1,1024})\]\][ \t]*$/im.exec(visible);
    if (!tag) return;
    try { return parseShijiAction(JSON.parse(tag[1])); }
    catch { return; }
}
