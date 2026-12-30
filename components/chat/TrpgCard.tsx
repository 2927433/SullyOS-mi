import React, { useState } from 'react';
import type { Message } from '../../types';
import { PLAY_KINDS, STORIES } from '../../utils/trpgStories';
import { getInviteEnabled, isTrpgInviteExpired } from '../../utils/trpgInvite';

interface Props {
    message: Message;
    charName: string;
    onAnswer?: (message: Message, answer: 'accepted' | 'later') => void;
    selectionMode?: boolean;
}

function Letter() {
    return (
        <svg width="65" height="52" viewBox="0 0 78 62" aria-hidden style={{ flexShrink: 0 }}>
            <g fill="#ffcf77" stroke="#a36734" strokeWidth="1.3" strokeLinejoin="round">
                <path d="m15 5 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" />
                <path d="m65 34 1.5 4.5L71 40l-4.5 1.5L65 46l-1.5-4.5L59 40l4.5-1.5Z" />
            </g>
            <g transform="rotate(-11 37 34)" stroke="#603b32" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
                <path d="M13 26 35 10Q38 8 41 10L62 26V51H13Z" fill="#efb58c"/>
                <rect x="21" y="14" width="34" height="31" rx="3" fill="#fffefa" />
                <path d="M37 30c-13-8-2-14 0-8 3-6 14 0 0 8Z" fill="#db6655" stroke="#bd5144"/>
                <path d="M13 26 38 41 62 26V50Q62 53 59 53H16Q13 53 13 50Z" fill="#ffd3ba"/>
                <path d="M15 51 35 37Q38 35 41 37L60 51" fill="#ffdfc9"/>
            </g>
            <path d="M59 8h8m-4-4v8M5 35h6m-3-3v6" fill="none" stroke="#c88948" strokeLinecap="round" strokeWidth="2"/>
        </svg>
    );
}

const ink = '#603b32';
const accent = '#bd5144';
const button: React.CSSProperties = {
    flex: 1, minHeight: 42, borderRadius: 13, fontSize: 13, fontWeight: 650, border: '1px solid #efccbd', color: ink, background: '#fffaf4',
};

export default function TrpgCard({ message, charName, onAnswer, selectionMode }: Props) {
    const [expanded, setExpanded] = useState(false);
    const meta = message.metadata || {};
    const invite = meta.trpgInvite;
    const story = invite ? STORIES.find(s => s.id === invite.storyId) : undefined;
    const clip = meta.trpg || {};
    const excerpt: { speaker?: string; text?: string; role?: string }[] = Array.isArray(clip.excerpt) ? clip.excerpt : [];
    const title = invite ? story?.title || '剧本邀请' : clip.gameTitle || '一起玩的故事';
    const ended = meta.status === 'accepted' ? '已接受邀请' : meta.status === 'later' ? '约好改天再玩'
        : !story || isTrpgInviteExpired(message.timestamp) ? '邀请已过期'
        : !getInviteEnabled(message.charId) ? '已暂停邀请' : '';
    const actionable = invite && !ended && onAnswer && !message.groupId && message.role === 'assistant' && invite.charId === message.charId;
    return (
        <article style={{
            width: 'min(289px, 69vw)', maxWidth: '100%', overflow: 'hidden', borderRadius: 21, border: '1px solid #ebcfba',
            color: ink, background: '#fffbf3', lineHeight: 1.5, boxShadow: '0 4px 12px #82532c12', overflowWrap: 'anywhere',
        }}>
            <header style={{ display: 'flex', alignItems: 'center', padding: '12px 12px 10px 16px', gap: 6, background: 'linear-gradient(110deg,#fff2d8,#ffeedf)' }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: accent, letterSpacing: '0.12em' }}>
                        {invite ? 'TRPG  ·  邀请函' : 'TRPG  ·  剧情片段'}
                    </div>
                    <div style={{ marginTop: 5, fontSize: 17, fontWeight: 740 }}>{title}</div>
                </div>
                <Letter />
            </header>
            <section style={{ borderTop: '1px dashed #ebcaa6', padding: '12px 15px 14px' }}>
                {invite ? <>
                    <div style={{ fontSize: 13, fontWeight: 650 }}>{charName} 邀你一起开场</div>
                    {story && <>
                        <div style={{ fontSize: 12, color: '#985645', marginTop: 4 }}>
                            {PLAY_KINDS[story.kind].label} · 约 {story.minutes} 分钟
                            {PLAY_KINDS[story.kind].min > 1 && ' · 需再邀队友'}
                        </div>
                        <div style={{ marginTop: 7, fontSize: 13, color: '#705148' }}>{story.hook}</div>
                    </>}
                    {actionable ? (
                        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                            <button type="button" disabled={selectionMode} style={button}
                                onClick={e => { e.stopPropagation(); onAnswer?.(message, 'later'); }}>改天再玩</button>
                            <button type="button" disabled={selectionMode} style={{ ...button, background: accent, color: '#fffaf4', borderColor: accent }}
                                onClick={e => { e.stopPropagation(); onAnswer?.(message, 'accepted'); }}>接受邀请</button>
                        </div>
                    ) : ended && <div style={{ marginTop: 10, color: accent, fontSize: 12, textAlign: 'right' }}>{ended}</div>}
                </> : <>
                    <div style={{ fontSize: 12, color: '#886151' }}>
                        {Array.isArray(clip.partyNames) && clip.partyNames.length ? '与 ' + clip.partyNames.join('、') + ' 同行' : '一起玩的故事'}
                    </div>
                    <div style={{ fontSize: 13, lineHeight: 1.75, marginTop: 6, whiteSpace: 'pre-wrap',
                        ...(!expanded && { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 6, overflow: 'hidden' }) }}>
                        {excerpt.map(e => (e.role !== 'gm' && e.speaker ? e.speaker + '　' : '') + String(e.text || '').replace(/^\*|\*$/g, '').trim()).join('\n')}
                    </div>
                    {excerpt.length > 0 && <button type="button" disabled={selectionMode}
                        onClick={e => { e.stopPropagation(); setExpanded(value => !value); }}
                        style={{ display: 'block', color: accent, fontSize: 12, marginTop: 8, minHeight: 32, width: '100%', textAlign: 'right' }}>
                        {expanded ? '收起片段 ↑' : '查看 ' + excerpt.length + ' 条剧情 →'}
                    </button>}
                </>}
            </section>
        </article>
    );
}
