import type { Message, SocialPost } from '../types';
import type { SparkData } from './sparkTypes';

type Recognition = 'author' | 'sender' | 'discretion' | 'familiar' | 'discovered';
type SharedSparkPost = {
    sparkScopeCharId: string;
    authorName: string;
    title: string;
    content: string;
    images: string[];
    photoDescription?: string;
    story?: boolean;
    recognition?: Recognition;
};

function text(value: unknown, max: number): string {
    if (typeof value !== 'string') return '';
    return value.slice(0, max).replace(/(?:blobref:|data:|https?:\/\/)\S+/gi, '[链接]')
        .replace(/\s*%%BILINGUAL%%/gi, '').trim();
}

// Only account IDs on new, explicitly marked posts can grant recognition.
// Older rows may have had an account ID inferred from their display name for the feed.
function recognition(post: SocialPost, data: SparkData): Recognition | undefined {
    if (!post.accountId || typeof post.anonymous !== 'boolean') return;
    if (post.accountId === data.secret?.id) {
        if (post.authorType === 'character' && post.authorCharId === post.sparkScopeCharId &&
            data.secret.discoveredAt && data.config.allowSecret) return 'discovered';
        return;
    }
    const account = data.config.accounts.find(a => a.id === post.accountId && a.kind === post.authorType);
    if (!account || (account.kind !== 'character' && account.kind !== 'user')) return;
    if (account.kind === 'character' && post.authorCharId !== post.sparkScopeCharId) return;
    if (post.anonymous || account.anonymous) {
        if (!account.allowReveal) return;
        return account.kind === 'character' ? 'discretion' : 'familiar';
    }
    return account.kind === 'character' ? 'author' : 'sender';
}

export function sparkShareCard(post: SocialPost, data: SparkData, charId: string): SharedSparkPost {
    const saved = data.posts.find(p => p.id === post.id && p.sparkScopeCharId === charId);
    if (!charId || post.sparkScopeCharId !== charId || !saved || (saved.authorCharId && saved.authorCharId !== charId)) {
        throw new Error('只能分享当前空间里的动态');
    }
    // Persist a snapshot, never a live profile, comment thread, prompt or list of aliases.
    const index = saved.images.findIndex(image => typeof image === 'string' && image.trim());
    const description = text(saved.descriptions?.[Math.max(0, index)], 200);
    const known = recognition(saved, data);
    return {
        sparkScopeCharId: charId,
        authorName: text(saved.authorName, 60) || 'ins',
        title: text(saved.title, 100),
        content: text(saved.content, 2200) || text(saved.poll?.join(' / '), 130) || text(saved.music, 80),
        images: index === -1 ? [] : [saved.images[index]],
        ...(description ? { photoDescription: description } : {}),
        ...(saved.story ? { story: true } : {}),
        ...(known ? { recognition: known } : {}),
    };
}

export function sparkShareContext(message: Message, charId: string): string {
    const post = message.metadata?.post;
    if (!charId || message.groupId || message.charId !== charId || post?.sparkScopeCharId !== charId
        || (post.authorCharId && post.authorCharId !== charId)) return '[分享了 ins 动态]';
    // Legacy cards contain complete post records. Only include public text, never guess identity by nickname.
    const visible = {
        作者: text(post.authorName, 60) || 'ins',
        标题: text(post.title, 100) || undefined,
        正文: text(post.content, 600) || undefined,
        配图: text(post.photoDescription, 200) || (post.images?.length ? '有图' : undefined),
    };
    let hint = '只聊这条动态，不猜测或透露作者身份。';
    switch (post.recognition) {
        case 'author': hint = '这是你公开发的动态。'; break;
        case 'sender': hint = '这是对方公开发的动态。'; break;
        case 'discovered': hint = '这是你悄悄经营的小号，对方已经凭线索认出你了。按性格自然回应，不提后台或猜测机制。'; break;
        case 'discretion': hint = '这是你的小号。是否承认、否认或含糊带过，由你依性格和当下关系决定。'; break;
        case 'familiar': hint = '有具体线索时可以觉得眼熟、试探一句，不能认定作者是谁。'; break;
    }
    return '[分享了 ins 动态] ' + JSON.stringify(visible) + '\n' + hint;
}

export function sparkPreviewImage(value: unknown): string {
    if (typeof value !== 'string') return '';
    // Early Spark posts stored Twemoji code points, e.g. "1f3d6-fe0f".
    if (/^[\da-f]{1,6}(?:-[\da-f]{1,6}){0,15}$/i.test(value)) {
        try { return String.fromCodePoint(...value.split('-').map(s => parseInt(s, 16))); }
        catch { return ''; }
    }
    return value;
}
