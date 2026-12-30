import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, FolderSimple, ImageSquare, Minus, PencilSimple, X } from '@phosphor-icons/react';
import type { AppConfig, AppID, LauncherFolder as Folder } from '../../types';
import { Icons } from '../../constants';
import { isPaperWallpaper, useOS } from '../../context/OSContext';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import { isBlobRef, putImageBlob, useBlobRefUrl } from '../../utils/blobRef';
import { processImageToBlob } from '../../utils/file';
import { fitEditorViewport } from '../../utils/fitEditorViewport';
import { getAcnhIcon } from './acnhIcons';
import './LauncherFolder.css';

// A non-interactive tile also works inside the folder button and never preloads an app.
function Tile({ app }: { app: AppConfig }) {
    const { customIcons, theme } = useOS();
    const nook = theme.skin === 'animalcrossing';
    const src = useBlobRefUrl(nook ? undefined : customIcons[app.id]);
    const Icon = Icons[app.icon] || Icons.Settings;
    return <span className="lf-tile" aria-hidden="true">
        {nook ? getAcnhIcon(app.id) : src
            ? <img src={src} alt="" draggable={false} style={{ objectFit: theme.preserveCustomIconOutlines ? 'contain' : 'cover' }}/>
            : <Icon/>}
    </span>;
}

function Cover({ cover, members }: { cover?: string; members: AppConfig[] }) {
    const src = useBlobRefUrl(cover);
    return <span className="lf-cover" aria-hidden="true">
        {src ? <img className="lf-photo" src={src} alt="" draggable={false}/>
            : members.length ? members.slice(0, 4).map(app => <Tile key={app.id} app={app}/>)
            : <FolderSimple className="lf-empty" weight="duotone"/>}
    </span>;
}

function membersOf(ids: string[], apps: AppConfig[]): AppConfig[] {
    return ids.map(id => apps.find(app => app.id === id)).filter((app): app is AppConfig => !!app);
}

export const LauncherFolderIcon: React.FC<{ folder: Folder; apps: AppConfig[]; onClick: () => void }> = ({ folder, apps, onClick }) => {
    const { theme } = useOS();
    const nook = theme.skin === 'animalcrossing';
    return <button type="button" className="lf-icon" aria-label={'文件夹 ' + folder.name} onClick={onClick}
        data-paper={isPaperWallpaper(theme.wallpaper)} data-nook={nook}
        style={{ color: nook ? '#725d42' : theme.contentColor || '#fff' }}>
        <Cover cover={isBlobRef(folder.cover) ? folder.cover : undefined} members={membersOf(folder.appIds, apps)}/>
        <span className="lf-label">{folder.name}</span>
    </button>;
};

interface FolderProps {
    folder?: Folder;
    apps: AppConfig[];
    editing: boolean;
    onSave: (folder: Folder) => void;
    onDissolve: () => void;
    onClose: () => void;
    onLaunch: (id: AppID) => void;
}

export const LauncherFolderModal: React.FC<FolderProps> = ({ folder, apps, editing, onSave, onDissolve, onClose, onLaunch }) => {
    const { theme } = useOS();
    const [edit, setEdit] = useState(!folder || editing);
    const [confirm, setConfirm] = useState(false);
    const [sort, setSort] = useState(false);
    const [name, setName] = useState(folder?.name || '');
    const [ids, setIds] = useState<string[]>(() => membersOf(folder?.appIds || [], apps).map(app => app.id));
    const [cover, setCover] = useState<string | undefined>(isBlobRef(folder?.cover) ? folder.cover : undefined);
    const [draft, setDraft] = useState<Blob>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const dialog = useRef<HTMLDialogElement>(null);
    const body = useRef<HTMLDivElement>(null);
    const file = useRef<HTMLInputElement>(null);
    const title = useRef<HTMLInputElement>(null);
    const members = membersOf(ids, apps);
    const minimum = folder ? 1 : 2;
    const label = !edit ? folder?.name : folder ? '编辑文件夹' : '新建文件夹';

    useEffect(() => {
        const el = dialog.current!;
        el.showModal();
        const cleanup = fitEditorViewport(el, body.current!, 'lf');
        return () => { cleanup(); el.close(); };
    }, []);

    // Keep the compressed file in memory until Save. Cancel and replacement leave no orphaned images.
    useEffect(() => {
        if (!draft) return;
        const preview = URL.createObjectURL(draft);
        setCover(preview);
        return () => URL.revokeObjectURL(preview);
    }, [draft]);

    useEffect(() => {
        if (body.current) body.current.scrollTop = 0;
    }, [edit, confirm, sort]);

    const back = () => {
        if (busy) return;
        if (title.current && title.current === document.activeElement) title.current.blur();
        else if (confirm) setConfirm(false);
        else onClose();
    };
    useLocalBackHandler(() => { back(); return true; }, 60);

    const chooseCover = async (image: File) => {
        setBusy(true);
        setError('');
        try { setDraft(await processImageToBlob(image, { maxWidth: 384, quality: 0.9 })); }
        catch { setError('没能读取封面，请换一张图片试试。'); }
        finally { setBusy(false); }
    };

    const save = async () => {
        if (busy || members.length < minimum || !name.trim()) return;
        setBusy(true);
        try {
            const token = draft ? await putImageBlob(draft) : cover;
            await onSave({
                id: folder?.id || 'folder-' + crypto.randomUUID(),
                name: name.trim(), appIds: members.map(app => app.id),
                cover: isBlobRef(token) ? token : undefined,
            });
        } catch {
            setError('保存失败，请检查本机存储空间后再试。');
        } finally { setBusy(false); }
    };

    const toggle = (id: string) => setIds(prev => prev.includes(id) ? prev.filter(key => key !== id) : [...prev, id]);
    const move = (index: number, step: number) => {
        const next = members.map(app => app.id);
        const to = index + step;
        [next[index], next[to]] = [next[to], next[index]];
        setIds(next);
    };

    return <dialog ref={dialog} className="lf-dialog" data-launcher-control="" aria-label={label}
        data-night={theme.darkMode} data-paper={isPaperWallpaper(theme.wallpaper)}
        data-nook={theme.skin === 'animalcrossing'} data-edit={edit} data-confirm={confirm}
        onPointerDown={e => e.stopPropagation()}
        onCancel={e => { e.preventDefault(); back(); }}
        onClick={e => {
            e.stopPropagation();
            if (e.target !== dialog.current) return;
            const box = dialog.current.getBoundingClientRect();
            if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) back();
        }}>
        <header>
            <button aria-label="关闭文件夹" className="lf-round" disabled={busy} onClick={back}><X/></button>
            <h2>{label}</h2>
            {!edit ? <button aria-label="编辑文件夹" className="lf-round" onClick={() => setEdit(true)}><PencilSimple/></button>
                : <span/>}
        </header>

        <div className="lf-body" ref={body}>
            {!edit ? <div className="lf-grid lf-open">
                {members.map(app => <button className="lf-open-app" key={app.id} data-app-id={app.id}
                    onClick={() => onLaunch(app.id)}><Tile app={app}/><span>{app.name}</span></button>)}
            </div> : confirm ? <div className="lf-warning">
                <h3>解散「{folder?.name}」？</h3>
                <p>里面的应用会回到桌面，应用和数据都会保留。</p>
                <div>
                    <button onClick={() => setConfirm(false)}>取消</button>
                    <button className="lf-confirm" onClick={onDissolve}>确认解散</button>
                </div>
            </div> : <>
                <section className="lf-basics">
                    <button className="lf-art" disabled={busy} aria-label="选择封面" onClick={() => file.current?.click()}>
                        <Cover cover={cover} members={members}/>
                    </button>
                    <div>
                        <input ref={title} aria-label="文件夹名称" value={name} placeholder="文件夹名称" maxLength={32}
                            enterKeyHint="done" onChange={e => setName(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}/>
                        <div className="lf-cover-options">
                            <button disabled={busy} onClick={() => file.current?.click()}><ImageSquare/>{cover ? '更换封面' : '上传封面'}</button>
                            {cover && <button disabled={busy} aria-label="移除封面" onClick={() => { setDraft(undefined); setCover(undefined); }}>移除</button>}
                        </div>
                        <input hidden ref={file} type="file" accept="image/*" onChange={e => {
                            const image = e.target.files?.[0];
                            e.target.value = '';
                            if (image) void chooseCover(image);
                        }}/>
                    </div>
                </section>
                <div className="lf-tabs">
                    <button aria-pressed={!sort} onClick={() => setSort(false)}>选择应用 · {members.length}</button>
                    <button className="lf-order" aria-pressed={sort} disabled={!members.length} onClick={() => setSort(true)}>调整顺序</button>
                </div>
                {sort ? members.map((app, i) => <div key={app.id} className="lf-row" data-app-id={app.id}>
                    <Tile app={app}/><span>{app.name}</span>
                    <button aria-label={'上移' + app.name} className="lf-up" disabled={!i} onClick={() => move(i, -1)}><ArrowUp/></button>
                    <button aria-label={'下移' + app.name} className="lf-down" disabled={i === members.length - 1} onClick={() => move(i, 1)}><ArrowDown/></button>
                    <button aria-label={'移出' + app.name} onClick={() => { toggle(app.id); if (members.length === 1) setSort(false); }}><Minus/></button>
                </div>) : <div className="lf-grid lf-selection">
                    {apps.map(app => <button className="lf-choice" key={app.id} data-app-id={app.id}
                        aria-pressed={ids.includes(app.id)} onClick={() => toggle(app.id)}>
                        <Tile app={app}/><span>{app.name}</span>
                        {ids.includes(app.id) && <i><Check weight="bold"/></i>}
                    </button>)}
                </div>}
            </>}
        </div>
        {edit && !confirm && <footer>
            {error && <p role="alert">{error}</p>}
            <div>
                {folder && <button className="lf-dissolve" onClick={() => setConfirm(true)} disabled={busy}>解散文件夹</button>}
                <button className="lf-save" onClick={save} disabled={busy || members.length < minimum || !name.trim()}>
                    {busy ? '处理中…' : members.length < minimum ? '至少选择 ' + minimum + ' 个应用' :
                        !name.trim() ? '请填写名称' : folder ? '保存' : '创建文件夹'}
                </button>
            </div>
        </footer>}
    </dialog>;
};
