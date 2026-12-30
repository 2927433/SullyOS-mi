import React, { useEffect, useRef, useState } from 'react';
import { CaretLeft, CaretRight, Check, MapPin, Plus, Users, X } from '@phosphor-icons/react';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import type { CharacterProfile } from '../../types';
import { isImageValue } from '../../utils/blobRef';
import { DB } from '../../utils/db';
import { processImage } from '../../utils/file';
import type { MomentDraft } from '../../utils/moments';
import TokenImg from '../os/TokenImg';
import './composer.css';

const PHOTO_LIMIT = 9;

export async function resizeMomentImage(file: File): Promise<string> {
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || !file.size) throw new Error('请选择有效的照片');
    // processImage keeps animated GIFs as-is. Cap those before reading into memory.
    if (file.type === 'image/gif' && file.size > 2 * 1024 * 1024) throw new Error('动图不能超过 2 MB');
    if (file.size > 25 * 1024 * 1024) throw new Error('照片不能超过 25 MB');
    return processImage(file, { maxWidth: 1280, quality: 0.83, forceJpeg: true });
}

interface ViewerProps {
    images: string[];
    index: number;
    onClose: () => void;
}

export function MomentImage({ value, ...props }: React.ComponentProps<typeof TokenImg>) {
    if (!value?.startsWith('moments:photo:')) return <TokenImg value={value} {...props} />;
    return <StoredPhoto key={value} asset={value} {...props} />;
}

function StoredPhoto({ asset, loading, onError, ...props }: React.ImgHTMLAttributes<HTMLImageElement> & { asset: string }) {
    const [src, setSrc] = useState<string | null>(null);
    const image = useRef<HTMLImageElement>(null);
    useEffect(() => {
        let active = true;
        const load = async () => {
            const data = await DB.getAssetRaw(asset).catch(() => null);
            if (active) setSrc(typeof data === 'string' ? data : '');
        };
        let observer: IntersectionObserver | undefined;
        if (loading === 'lazy' && image.current && typeof IntersectionObserver !== 'undefined') {
            observer = new IntersectionObserver(entries => {
                if (!entries.some(entry => entry.isIntersecting)) return;
                observer?.disconnect();
                void load();
            }, { rootMargin: '200px' });
            observer.observe(image.current);
        } else void load();
        return () => { active = false; observer?.disconnect(); };
    }, [asset, loading]);
    if (src === '') return <span role="status" className="mco-missing">照片已不可用</span>;
    return <img {...props} ref={image} src={src ?? undefined} loading={loading}
        onError={event => { setSrc(''); onError?.(event); }} />;
}

export function MomentViewer({ images, index, onClose }: ViewerProps) {
    const [current, setCurrent] = useState(index);
    const start = useRef<{ x: number; y: number } | null>(null);
    const last = images.length - 1;
    const position = Math.max(0, Math.min(last, current));
    const move = (by: number) => setCurrent(Math.max(0, Math.min(last, position + by)));
    useLocalBackHandler(() => { onClose(); return true; }, 100);
    return (
        <section className="mco-view" role="dialog" aria-modal="true" aria-label="图片预览"
            onKeyDown={event => {
                if (event.key === 'Escape') onClose();
                else if (event.key === 'ArrowLeft') move(-1);
                else if (event.key === 'ArrowRight') move(1);
                else return;
                event.stopPropagation();
                event.preventDefault();
            }}
            onTouchStart={({ touches }) => {
                start.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
            }}
            onTouchCancel={() => { start.current = null; }}
            onTouchEnd={({ changedTouches }) => {
                if (!start.current || !changedTouches.length) return;
                const dx = changedTouches[0].clientX - start.current.x;
                const dy = changedTouches[0].clientY - start.current.y;
                start.current = null;
                if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
            }}>
            <button autoFocus type="button" className="mco-close" aria-label="关闭预览" onClick={onClose}><X size={23} /></button>
            <MomentImage value={images[position]} alt={'第 ' + (position + 1) + ' 张照片'} draggable={false} />
            {last > 0 && <div className="mco-pages">
                <button type="button" aria-label="上一张" disabled={!position} onClick={() => move(-1)}><CaretLeft size={22} /></button>
                <span aria-live="polite">{position + 1} / {images.length}</span>
                <button type="button" aria-label="下一张" disabled={position === last} onClick={() => move(1)}><CaretRight size={22} /></button>
            </div>}
        </section>
    );
}

const audienceModes = { all: '全部角色', some: '部分可见', except: '不给谁看', self: '仅自己' };
type Audience = { mode: keyof typeof audienceModes; ids: string[] };

function chooseAudience(people: CharacterProfile[], initialCharId?: string): Audience {
    if (initialCharId && people.some(c => c.id === initialCharId)) return { mode: 'some', ids: [initialCharId] };
    return { mode: initialCharId || !people.length ? 'self' : 'all', ids: [] };
}

function audienceIds(people: CharacterProfile[], choice: Audience): string[] {
    const ids = people.map(c => c.id);
    switch (choice.mode) {
        case 'all': return ids;
        case 'self': return [];
        case 'some': return ids.filter(id => choice.ids.includes(id));
        case 'except': return ids.filter(id => !choice.ids.includes(id));
    }
}

function audienceLabel(people: CharacterProfile[], choice: Audience) {
    if (!people.length) return audienceModes.self;
    const names = people.filter(c => choice.ids.includes(c.id)).map(c => c.name);
    if (choice.mode === 'all' || choice.mode === 'self') return audienceModes[choice.mode];
    if (!names.length) return choice.mode === 'some' ? audienceModes.self : audienceModes.all;
    const list = names.length > 2 ? names[0] + '等 ' + names.length + ' 人' : names.join('、');
    return choice.mode === 'some' ? '仅 ' + list : '除 ' + list + ' 外';
}

interface AudienceProps {
    people: CharacterProfile[];
    choice: Audience;
    onSave: (choice: Audience) => void;
    onCancel: () => void;
}

function AudiencePicker({ people, choice, onSave, onCancel }: AudienceProps) {
    const [draft, setDraft] = useState(choice);
    const [query, setQuery] = useState('');
    const select = draft.mode === 'some' || draft.mode === 'except';
    const selected = people.filter(c => draft.ids.includes(c.id)).length;
    const matches = people.filter(c => c.name.toLowerCase().includes(query.trim().toLowerCase()));
    const toggle = (id: string) => {
        const ids = draft.ids.includes(id) ? draft.ids.filter(v => v !== id) : [...draft.ids, id];
        setDraft({ ...draft, ids });
    };
    const save = () => onSave(draft.mode === 'except' && selected === people.length ? { mode: 'self', ids: [] } : draft);

    return (
        <>
            <header className="mco-bar">
                <button type="button" onClick={onCancel}>取消</button>
                <strong>谁可以看</strong>
                <button type="button" className="mco-submit" disabled={select && !selected} onClick={save}>完成</button>
            </header>
            <div className="mco-body overflow-y-auto">
                {(Object.keys(audienceModes) as Audience['mode'][]).map(mode => (
                    <button type="button" className="mco-row" key={mode} disabled={!people.length && mode !== 'self'}
                        aria-pressed={mode === draft.mode} onClick={() => {
                            if (mode !== draft.mode) { setDraft({ mode, ids: [] }); setQuery(''); }
                        }}>
                        {audienceModes[mode]}
                        {mode === draft.mode && <Check className="mco-tick" weight="bold" size={20} />}
                    </button>
                ))}
                {draft.mode !== 'self' && people.some(person => person.sparkFriends?.length) &&
                    <p className="mco-count">能看到这条动态的角色，其设置中勾选的圈内好友也能看到。</p>}
                {select && <>
                    <p className="mco-count">{draft.mode === 'some' ? '只给这些人看' : '不让这些人看'} · {selected}</p>
                    {people.length > 7 && <input className="mco-search" type="search" placeholder="搜索角色" aria-label="搜索角色"
                        value={query} onChange={event => setQuery(event.target.value)} />}
                    {matches.map(person => (
                        <button type="button" key={person.id} className="mco-row" aria-label={person.name} aria-pressed={draft.ids.includes(person.id)}
                            onClick={() => toggle(person.id)}>
                            {isImageValue(person.avatar)
                                ? <TokenImg className="mco-avatar" value={person.avatar} alt="" />
                                : <span className="mco-avatar" aria-hidden="true">{person.name.slice(0, 1)}</span>}
                            <span className="mco-person">{person.name}</span>
                            <span className="mco-mark">{draft.ids.includes(person.id) && <Check weight="bold" size={14} />}</span>
                        </button>
                    ))}
                    {!matches.length && <p className="mco-count">没有找到这个名字</p>}
                </>}
            </div>
        </>
    );
}

interface ComposerProps {
    characters: CharacterProfile[];
    initialCharId?: string;
    onPublish: (draft: MomentDraft) => Promise<void>;
    onBack: () => void;
}

export default function MomentsComposer({ characters, initialCharId, onPublish, onBack }: ComposerProps) {
    const [text, setText] = useState('');
    const [location, setLocation] = useState('');
    const [images, setImages] = useState<string[]>([]);
    const [preview, setPreview] = useState<number | null>(null);
    const [picking, setPicking] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [error, setError] = useState('');
    const [discard, setDiscard] = useState(false);
    const [choice, setChoice] = useState(() => chooseAudience(characters, initialCharId));
    const submitting = useRef(false);
    const file = useRef<HTMLInputElement>(null);
    const panel = useRef<HTMLElement>(null);
    const busy = publishing || processing;
    const ready = !busy && !discard && preview === null && !!(text.trim() || images.length);
    const back = () => {
        if (submitting.current) return;
        const field = document.activeElement;
        if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && panel.current?.contains(field)) field.blur();
        else if (discard) setDiscard(false);
        else if (picking) setPicking(false);
        else if (text.trim() || location.trim() || images.length || processing) setDiscard(true);
        else onBack();
    };
    useLocalBackHandler(() => { back(); return true; }, 80);

    // PhoneShell tracks the visual viewport. Keep focus inside our own scroller
    // when the keyboard resizes it, without moving the shell or the underlying feed.
    useEffect(() => {
        const body = panel.current?.querySelector<HTMLElement>('.mco-body');
        if (!body) return;
        const reveal = () => {
            const field = document.activeElement;
            if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || !body.contains(field)) return;
            const bounds = body.getBoundingClientRect();
            const rect = field.getBoundingClientRect();
            if (rect.bottom > bounds.bottom - 12) body.scrollTop += rect.bottom - bounds.bottom + 12;
            else if (rect.top < bounds.top + 12) body.scrollTop += rect.top - bounds.top - 12;
        };
        const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(reveal) : null;
        observer?.observe(body);
        body.addEventListener('focusin', reveal);
        return () => { observer?.disconnect(); body.removeEventListener('focusin', reveal); };
    }, [picking]);

    const addPhotos = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files || []);
        event.target.value = '';
        if (!files.length || busy || submitting.current) return;
        setProcessing(true);
        setError('');
        const added: string[] = [];
        const issues = new Set<string>();
        // Decode one at a time to avoid materializing nine full-resolution canvases at once.
        for (const photo of files) {
            if (!panel.current) return;
            if (images.length + added.length >= PHOTO_LIMIT) { issues.add('最多添加 9 张照片'); break; }
            try { added.push(await resizeMomentImage(photo)); }
            catch (reason) { issues.add(reason instanceof Error ? reason.message : '照片读取失败'); }
        }
        setImages(previous => [...previous, ...added]);
        setError([...issues].join('，'));
        setProcessing(false);
    };

    const publish = async () => {
        if (!ready || submitting.current) return;
        submitting.current = true;
        setPublishing(true);
        setError('');
        try {
            await onPublish({ text: text.trim(), images, location: location.trim() || undefined, audience: audienceIds(characters, choice) });
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '发表失败，请重试');
            submitting.current = false;
            setPublishing(false);
        }
    };

    return (
        <section ref={panel} className="mco-compose" aria-label="发表动态"
            onKeyDown={e => {
                if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.stopPropagation(); back(); }
            }}>
            {picking ? (
                <AudiencePicker people={characters} choice={choice} onCancel={() => setPicking(false)}
                    onSave={next => { setChoice(next); setPicking(false); }} />
            ) : (
                <>
                    <header className="mco-bar">
                        <button type="button" onClick={back} disabled={publishing}>取消</button>
                        <strong>发表动态</strong>
                        <button type="button" className="mco-submit" disabled={!ready} onClick={publish}>{publishing ? '发表中' : '发表'}</button>
                    </header>
                    {error && <div role="alert" className="mco-issue">{error}</div>}
                    <div className="mco-body overflow-y-auto">
                        <textarea aria-label="动态内容" placeholder="这一刻的想法…" rows={5} maxLength={2000} disabled={publishing}
                            value={text} onChange={event => setText(event.target.value)} />
                        {text.length >= 1800 && <p className="mco-limit">{text.length} / 2000</p>}
                        <div className="mco-grid">
                            {images.map((image, i) => (
                                <div className="mco-square" key={i}>
                                    <button type="button" disabled={busy} aria-label={'预览照片 ' + (i + 1)} onClick={() => setPreview(i)}>
                                        <img src={image} alt="" />
                                    </button>
                                    <button type="button" className="mco-remove" disabled={busy} aria-label={'移除照片 ' + (i + 1)}
                                        onClick={() => { setImages(values => values.filter((_, j) => j !== i)); setError(''); }}><X size={15} weight="bold" /></button>
                                </div>
                            ))}
                            {images.length < PHOTO_LIMIT && <button type="button" className="mco-add" aria-label="添加照片"
                                disabled={busy} onClick={() => file.current?.click()}>
                                {processing ? '处理中…' : <Plus size={34} weight="light" />}
                            </button>}
                            <input ref={file} hidden type="file" multiple accept="image/*" aria-label="选择照片" disabled={busy} onChange={addPhotos} />
                        </div>
                        <label className="mco-row">
                            <MapPin size={21} />
                            <input aria-label="所在位置" placeholder="所在位置" maxLength={60} enterKeyHint="done" disabled={publishing}
                                value={location} onChange={event => setLocation(event.target.value)}
                                onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} />
                        </label>
                        <button type="button" className="mco-row" disabled={busy} onClick={() => setPicking(true)} aria-label="谁可以看">
                            <Users size={21} />谁可以看
                            <span className="mco-summary">{audienceLabel(characters, choice)}</span>
                            <CaretRight size={16} />
                        </button>
                    </div>
                </>
            )}
            {preview !== null && <MomentViewer images={images} index={preview} onClose={() => setPreview(null)} />}
            {discard && <div className="mco-scrim">
                <div role="alertdialog" aria-modal="true" aria-label="放弃编辑">
                    <strong>放弃这条动态？</strong>
                    <button type="button" autoFocus onClick={() => setDiscard(false)}>继续编辑</button>
                    <button type="button" onClick={onBack}>放弃</button>
                </div>
            </div>}
        </section>
    );
}
