import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    CaretLeft, CaretRight, ChartBar, Clock, Hash, Images, MaskHappy,
    MinusCircle, MusicNotes, Plus, X,
} from '@phosphor-icons/react';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import { isImageValue, putImageBlob } from '../../utils/blobRef';
import { processImageToBlob } from '../../utils/file';
import type { SparkAccount, SparkDraft } from '../../utils/sparkTypes';
import TokenImg from '../os/TokenImg';
import './studio.css';

interface StudioProps {
    account: SparkAccount;
    story?: boolean;
    onPublish: (draft: SparkDraft) => Promise<void>;
    onBack: () => void;
}

interface ViewerProps {
    images: string[];
    index: number;
    onClose: () => void;
}

function Photo({ value, alt }: { value: string; alt: string }) {
    if (value.startsWith('blob:') || isImageValue(value)) return <TokenImg value={value} alt={alt} draggable={false} />;
    return <span>{value || '照片已不可用'}</span>;
}

export function SparkViewer({ images, index, onClose }: ViewerProps) {
    const track = useRef<HTMLDivElement>(null);
    const [current, setCurrent] = useState(index);
    const position = Math.min(Math.max(0, current), images.length - 1);
    const activeSlide = useRef(position);
    activeSlide.current = position;
    useLocalBackHandler(() => { onClose(); return true; }, 110);
    const move = (to: number) => {
        const el = track.current;
        if (el && to >= 0 && to < images.length) {
            el.scrollLeft = to * el.clientWidth;
            setCurrent(to);
        }
    };
    useLayoutEffect(() => {
        // Start at the tapped photo. Keep that slide on screen through viewport changes.
        const el = track.current;
        if (el) el.scrollLeft = position * el.clientWidth;
        const resize = () => { if (el) el.scrollLeft = activeSlide.current * el.clientWidth; };
        window.addEventListener('resize', resize);
        return () => window.removeEventListener('resize', resize);
    }, [images.length]); // Current position is updated by native swipes.
    return (
        <section className="sps-viewer" role="dialog" aria-modal="true" aria-label="图片预览"
            onKeyDown={event => {
                if (event.key === 'Escape') onClose();
                else if (event.key === 'ArrowLeft') move(position - 1);
                else if (event.key === 'ArrowRight') move(position + 1);
                else return;
                event.stopPropagation();
                event.preventDefault();
            }}>
            <button type="button" className="sps-close" aria-label="关闭预览" autoFocus onClick={onClose}><X size={24} /></button>
            <div className="sps-slides" ref={track} onScroll={e => {
                const el = e.currentTarget;
                if (el.clientWidth) setCurrent(Math.round(el.scrollLeft / el.clientWidth));
            }}>
                {images.map((photo, i) => (
                    <div className="sps-slide" key={i} onClick={onClose}>
                        <Photo value={photo} alt={'第 ' + (i + 1) + ' 张照片'} />
                    </div>
                ))}
            </div>
            {images.length > 1 && <div className="sps-pager">
                <button type="button" aria-label="上一张" disabled={!position} onClick={() => move(position - 1)}><CaretLeft size={21} /></button>
                <span aria-live="polite">{position + 1} / {images.length}</span>
                <button type="button" aria-label="下一张" disabled={position === images.length - 1} onClick={() => move(position + 1)}><CaretRight size={21} /></button>
            </div>}
        </section>
    );
}

type LocalPhoto = { url: string; blob: Blob; token?: string };

async function prepare(file: File): Promise<Blob> {
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || !file.size) throw new Error('请选择有效的照片');
    if (file.size > 25 * 1024 * 1024) throw new Error('单张照片不能超过 25 MB');
    if (file.type === 'image/gif' && file.size > 2 * 1024 * 1024) throw new Error('动图不能超过 2 MB');
    return processImageToBlob(file, { maxWidth: 1440, quality: .86, forceJpeg: true });
}

function Composer({ account, story = false, onPublish, onBack }: StudioProps) {
    const [photos, setPhotos] = useState<LocalPhoto[]>([]);
    const [preview, setPreview] = useState<number | null>(null);
    const [caption, setCaption] = useState('');
    const [topics, setTopics] = useState('');
    const [track, setTrack] = useState('');
    const [poll, setPoll] = useState<string[]>([]);
    const [discard, setDiscard] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [error, setError] = useState('');
    const file = useRef<HTMLInputElement>(null);
    const body = useRef<HTMLDivElement>(null);
    const locked = useRef(false);
    const urls = useRef(new Set<string>());
    const limit = story ? 1 : 9;
    const tags = Array.from(new Set(topics.trim().split(/[\s，,#＃、]+/).filter(Boolean)));
    const choices = poll.map(option => option.trim());
    const busy = processing || publishing;
    const dirty = !!(caption.trim() || photos.length || topics.trim() || track.trim() || poll.some(v => v.trim()));
    const ready = !busy && !discard && preview === null && !!(caption.trim() || photos.length || track.trim() || poll.length);
    const back = () => {
        if (locked.current) return;
        const active = document.activeElement;
        if ((active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) && body.current?.contains(active)) active.blur();
        else if (discard) setDiscard(false);
        else if (dirty) setDiscard(true);
        else onBack();
    };
    useLocalBackHandler(() => { back(); return true; }, 80);

    useEffect(() => {
        const pending = urls.current;
        return () => pending.forEach(url => URL.revokeObjectURL(url));
    }, []);

    useEffect(() => {
        const panel = body.current;
        if (!panel) return;
        const reveal = () => {
            const input = document.activeElement;
            if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) || !panel.contains(input)) return;
            const field = input.getBoundingClientRect();
            const frame = panel.getBoundingClientRect();
            if (field.bottom > frame.bottom - 12) panel.scrollTop += field.bottom - frame.bottom + 12;
            else if (field.top < frame.top + 12) panel.scrollTop += field.top - frame.top - 12;
        };
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reveal);
        observer?.observe(panel);
        panel.addEventListener('focusin', reveal);
        return () => { panel.removeEventListener('focusin', reveal); observer?.disconnect(); };
    }, []);

    const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const items = Array.from(event.target.files || []);
        event.target.value = '';
        if (!items.length || locked.current || discard) return;
        locked.current = true;
        setProcessing(true);
        setError('');
        const added: LocalPhoto[] = [];
        const issues = new Set<string>();
        for (const item of items) {
            if (photos.length + added.length >= limit) { issues.add('最多添加 ' + limit + ' 张照片'); break; }
            try {
                const blob = await prepare(item);
                if (!body.current) return;
                const url = URL.createObjectURL(blob);
                urls.current.add(url);
                added.push({ url, blob });
            } catch (e) { issues.add(e instanceof Error ? e.message : '无法读取照片'); }
        }
        setPhotos(prev => [...prev, ...added]);
        setError([...issues].join('，'));
        locked.current = false;
        setProcessing(false);
    };

    const remove = (photo: LocalPhoto) => {
        urls.current.delete(photo.url);
        URL.revokeObjectURL(photo.url);
        setPhotos(prev => prev.filter(p => p !== photo));
    };

    const publish = async () => {
        if (!ready || locked.current) return;
        if (choices.some(v => !v)) return setError('请写完投票选项，或关闭投票');
        if (new Set(choices).size !== choices.length) return setError('投票选项不能重复');
        if (tags.length > 10 || tags.some(v => v.length > 30)) return setError('最多添加 10 个话题，每个不超过 30 个字');
        locked.current = true;
        setError('');
        setPublishing(true);
        try {
            // Abandoned drafts stay in memory only. Reuse any tokens already saved on a failed attempt.
            const images: string[] = [];
            for (const photo of photos) {
                photo.token ??= await putImageBlob(photo.blob);
                if (!body.current) return;
                images.push(photo.token);
            }
            await onPublish({
                content: caption.trim(), images, tags,
                ...(story ? { story: true, poll: choices.length ? choices : undefined, music: track.trim() || undefined } : {}),
            });
        } catch (e) {
            setError(e instanceof Error ? e.message : '发布失败，内容已保留');
        } finally {
            locked.current = false;
            setPublishing(false);
        }
    };

    return (
        <section className="sps-compose" aria-label={story ? '发布限时动态' : '发布帖子'}
            onKeyDown={e => {
                if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.stopPropagation(); back(); }
            }}>
            <header className="sps-bar">
                <button type="button" aria-label="退出发布" disabled={busy} onClick={back}><X size={23} /></button>
                <strong>{story ? '限时动态' : '新帖子'}</strong>
                <button type="button" className="sps-share" disabled={!ready} onClick={publish}>{publishing ? '分享中' : '分享'}</button>
            </header>
            {error && <div role="alert" className="sps-error">{error}</div>}
            <div ref={body} className="sps-body overflow-y-auto">
                <div className="sps-account">
                    <div className="sps-avatar">
                        {account.avatar ? <Photo value={account.avatar} alt="" /> : account.handle.slice(0, 1).toUpperCase()}
                    </div>
                    <strong>{account.handle}</strong>
                    {account.anonymous && <span><MaskHappy size={15} />小号</span>}
                    {story && <span><Clock size={15} />24 小时</span>}
                </div>
                <input ref={file} type="file" accept="image/*" aria-label="选择照片" multiple={!story} hidden disabled={busy} onChange={pick} />
                {!photos.length ? (
                    <button type="button" className="sps-add" onClick={() => file.current?.click()} disabled={busy}>
                        <span className="sps-stamp"><Images size={31} weight="regular" /><b><Plus size={13} weight="bold" /></b></span>
                        <strong>{processing ? '正在处理照片…' : '添加照片'}</strong>
                        <small>{story ? '也可以只写一段话' : '最多 9 张，也可以只发文字'}</small>
                    </button>
                ) : (
                    <div className="sps-album">
                        {photos.map((photo, i) => <div key={photo.url} className="sps-tile">
                            <button type="button" aria-label={'预览第 ' + (i + 1) + ' 张'} onClick={() => setPreview(i)}>
                                <Photo value={photo.url} alt="" />
                            </button>
                            <button type="button" aria-label={'移除第 ' + (i + 1) + ' 张'} disabled={busy} onClick={() => remove(photo)}><X size={16} /></button>
                            {!story && <span>{i + 1} / {photos.length}</span>}
                        </div>)}
                        {photos.length < limit && <button type="button" className="sps-more" aria-label="继续添加照片" disabled={busy} onClick={() => file.current?.click()}><Plus size={27} /></button>}
                    </div>
                )}
                <textarea className="sps-caption" aria-label="正文" placeholder={story ? '此刻，想说点什么？' : '写下这一刻…'} value={caption}
                    rows={4} maxLength={story ? 400 : 2200} disabled={publishing} onChange={e => setCaption(e.target.value)} />
                <label className="sps-field">
                    <Hash size={21} /><span>话题</span>
                    <input value={topics} maxLength={300} disabled={publishing} placeholder="多个话题用空格隔开" onChange={e => setTopics(e.target.value)} />
                </label>
                {story && <>
                    <label className="sps-field">
                        <MusicNotes size={21} /><span>音乐标签</span>
                        <input value={track} maxLength={80} disabled={publishing} placeholder="歌名 · 歌手" onChange={e => setTrack(e.target.value)} />
                    </label>
                    <button type="button" className="sps-field" aria-pressed={!!poll.length} disabled={publishing}
                        onClick={() => { setError(''); setPoll(poll.length ? [] : ['', '']); }}>
                        <ChartBar size={21} /><span>投票</span>
                        <span className="sps-toggle" />
                    </button>
                    {poll.length > 0 && <div className="sps-options">
                        {poll.map((choice, i) => <div key={i}>
                            <input aria-label={'选项 ' + (i + 1)} maxLength={30} disabled={publishing} placeholder={'选项 ' + (i + 1)} value={choice}
                                onChange={e => setPoll(poll.map((v, j) => j === i ? e.target.value : v))} />
                            {poll.length > 2 && <button type="button" aria-label={'移除选项 ' + (i + 1)} disabled={publishing} onClick={() => setPoll(poll.filter((_, j) => i !== j))}>
                                <MinusCircle size={21} /></button>}
                        </div>)}
                        {poll.length < 4 && <button type="button" disabled={publishing} onClick={() => setPoll([...poll, ''])}><Plus size={17} />添加选项</button>}
                    </div>}
                </>}
            </div>
            {discard && <div className="sps-confirm" role="alertdialog" aria-modal="true" aria-label="放弃编辑">
                <div>
                    <strong>要放弃这次编辑吗？</strong>
                    <button type="button" onClick={onBack}>放弃</button>
                    <button type="button" autoFocus onClick={() => setDiscard(false)}>继续编辑</button>
                </div>
            </div>}
            {preview !== null && <SparkViewer images={photos.map(p => p.url)} index={preview} onClose={() => setPreview(null)} />}
        </section>
    );
}

export default function SparkStudio(props: StudioProps) {
    return <Composer key={props.account.id + (props.story ? ':story' : ':post')} {...props} />;
}
