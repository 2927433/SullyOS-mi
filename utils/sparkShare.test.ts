import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, ChatTheme, Message, SocialPost, UserProfile } from '../types';
import type { SparkAccount, SparkData } from './sparkTypes';
import { ChatPrompts } from './chatPrompts';
import { sparkPreviewImage, sparkShareCard } from './sparkShare';
import MessageItem from '../components/chat/MessageItem';

const char = { id: 'A', name: 'A' } as CharacterProfile;
const user = { name: 'Blue' } as UserProfile;
function setup(kind: SparkAccount['kind'], anonymous = false, allowReveal = false) {
    const account: SparkAccount = {
        id: 'hidden-id', handle: 'Blue', note: 'private-note', bio: 'private-bio',
        avatar: 'blobref:private-avatar', kind, anonymous, allowReveal,
    };
    const post = {
        id: 'same-world', accountId: account.id, authorName: account.handle, authorType: kind,
        sparkScopeCharId: char.id, authorCharId: kind === 'character' ? char.id : undefined,
        authorAvatar: account.avatar, anonymous, title: '沙滩', content: '今天的海风很暖。',
        prompts: ['private-prompt'], descriptions: ['云下有只海鸥'], images: ['blobref:photo', 'blobref:other'],
        likedBy: ['someone'], comments: [{ content: 'private-comment' }],
    } as SocialPost;
    const data = { posts: [post], config: { accounts: [account] } } as SparkData;
    return { post, data };
}
function share(kind: SparkAccount['kind'], anonymous = false, allowReveal = false) {
    const { post, data } = setup(kind, anonymous, allowReveal);
    return sparkShareCard(post, data, char.id);
}
function message(post: unknown, charId = char.id): Message {
    return { id: 1, timestamp: 1, role: 'user', charId, type: 'social_card', content: '[分享帖子]', metadata: { post } };
}
function context(post: unknown, charId = char.id) {
    return ChatPrompts.buildMessageHistory([message(post, charId)], 20, char, user, []).apiMessages[0]?.content || '';
}
function render(post: unknown) {
    return renderToStaticMarkup(React.createElement(MessageItem, {
        msg: message(post), isFirstInGroup: true, isLastInGroup: true,
        activeTheme: { id: 'test', user: {}, ai: {} } as ChatTheme,
        charAvatar: '/actor', charName: 'A', userAvatar: '/me', onLongPress: vi.fn(), onReply: vi.fn(),
        selectionMode: false, isSelected: false, onToggleSelect: vi.fn(),
    }));
}

describe('Spark private shares', () => {
    it('only shares a public first-photo snapshot from the selected world and rejects stale or mismatched sources', () => {
        const { post, data } = setup('character');
        expect(() => sparkShareCard(post, data, 'B')).toThrow();
        expect(() => sparkShareCard({ ...post, sparkScopeCharId: undefined }, data, 'A')).toThrow();
        expect(() => sparkShareCard(post, { ...data, posts: [] }, 'A')).toThrow();
        const snapshot = sparkShareCard({ ...post, content: 'stale' }, data, 'A');
        expect(snapshot).toEqual({
            authorName: 'Blue', title: '沙滩', content: '今天的海风很暖。', images: ['blobref:photo'],
            photoDescription: '云下有只海鸥', sparkScopeCharId: 'A', recognition: 'author',
        });
        const prompt = context(snapshot);
        expect(prompt).toContain('你公开发的');
        expect(prompt).toContain('云下有只海鸥');
        expect(prompt).not.toMatch(/private-|blobref:|hidden-id|someone/);
    });
    it('keeps hidden accounts indistinguishable from strangers and uses an opt-in clue, never a user identity disclosure', () => {
        const ordinary = context(share('stranger'));
        expect(context(share('user', true))).toBe(ordinary);
        expect(context(share('character', true))).toBe(ordinary);
        expect(context(share('user', true, true))).toContain('不能认定作者是谁');
        expect(context(share('user', true, true))).not.toMatch(/小号|对方公开发的/);
        expect(context(share('character', true, true))).toContain('是否承认、否认');
        expect(context(share('user'))).toContain('对方公开发的');
    });
    it('acknowledges a discovered alias only on a subsequent same-world share',()=>{
        const {post,data}=setup('character',true,true);
        data.secret=data.config.accounts[0];
        data.config.accounts=[];
        data.config.allowSecret=true;
        const early=sparkShareCard(post,data,'A');
        expect(context(early)).toBe(context(share('stranger')));
        data.secret.discoveredAt=1;
        const later=sparkShareCard(post,data,'A');
        expect(context(later)).toContain('已经凭线索认出你了');
        expect(context(later,'B')).not.toContain('认出你');
        expect(context(early)).not.toContain('认出你');
        expect(context(later)).not.toMatch(/private-|hidden-id/);
    });
    it('never infers identities from old matching names or includes unscoped and foreign text', () => {
        const { post, data } = setup('character');
        localStorage.setItem('spark_char_handles', JSON.stringify({ A: [{ handle: 'Blue' }, { handle: 'secret' }] }));
        try {
            delete post.anonymous;
            expect(sparkShareCard(post, data, char.id).recognition).toBeUndefined();
            expect(context(post)).toContain('海风');
            expect(context(post)).not.toMatch(/secret|private-|公开发的|你自己的马甲|blobref/);
            expect(context({ ...post, sparkScopeCharId: undefined })).not.toContain('海风');
            expect(context({ ...post, sparkScopeCharId: 'B' })).not.toContain('海风');
            expect(context({ ...post, authorCharId: 'B' })).not.toContain('海风');
            expect(context(post, 'B')).not.toContain('海风');
        } finally { localStorage.removeItem('spark_char_handles'); }
    });
    it('renders current and legacy covers, never as literal blob IDs or third-party placeholders', () => {
        const html = render(share('user'));
        expect(html).toContain('查看动态配图');
        expect(html).not.toContain('blobref:photo');
        expect(render({ images: ['2728'] })).toContain('✨');
        expect(sparkPreviewImage('1f3d6-fe0f')).toBe('🏖️');
        expect(render({ images: ['🌷'] })).toContain('🌷');
        expect(render({ images: [] })).not.toContain('cdnjs');
        expect(render({ ...share('user'), sparkScopeCharId: 'B' })).not.toContain('海风');
    });
});
