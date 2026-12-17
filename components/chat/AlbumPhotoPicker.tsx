import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { limitAlbumPhotos, MAX_ALBUM_PHOTOS, trackAlbumPhotoSend } from '../../utils/albumPhotoSend';

type AlbumPhotoPickerProps = {
    inputRef: React.MutableRefObject<HTMLInputElement | null>;
    onImageSelect: (file: File) => void | Promise<void>;
};

function AlbumPreviewImage({ file }: { file: File }) {
    const [url, setUrl] = useState('');
    useEffect(() => {
        const next = URL.createObjectURL(file);
        setUrl(next);
        return () => URL.revokeObjectURL(next);
    }, [file]);
    return url ? <img src={url} alt={file.name} className="h-full w-full object-cover" /> : null;
}

/** 私聊和群聊共用的多图选择器。每张图片沿用原有单图处理流程，按顺序发送。 */
export default function AlbumPhotoPicker({ inputRef, onImageSelect }: AlbumPhotoPickerProps) {
    const [pending, setPending] = useState<{ files: File[]; truncated: boolean } | null>(null);
    const [busyIndex, setBusyIndex] = useState<number | null>(null);
    const latestSelect = useRef(onImageSelect);
    latestSelect.current = onImageSelect;

    const sendAll = async () => {
        if (!pending || busyIndex !== null) return;
        const files = pending.files;
        setBusyIndex(0);
        trackAlbumPhotoSend(files.length);
        try {
            for (let index = 0; index < files.length; index += 1) {
                setBusyIndex(index);
                await latestSelect.current(files[index]);
            }
            setPending(null);
        } finally {
            setBusyIndex(null);
        }
    };

    const dialog = pending ? <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/45 p-5" role="dialog" aria-modal="true" aria-label="发送相册图片">
        <div className="w-full max-w-md space-y-4 rounded-3xl bg-white p-5 text-slate-800 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-bold">发送相册图片</h2>
                    <p className="mt-1 text-xs text-slate-500">已选择 {pending.files.length} 张，按顺序发送</p>
                </div>
                <button type="button" disabled={busyIndex !== null} onClick={() => setPending(null)} aria-label="关闭多图发送" className="h-9 w-9 rounded-full bg-slate-100 text-lg text-slate-500">×</button>
            </div>
            <div className="grid max-h-[42vh] grid-cols-3 gap-2 overflow-y-auto rounded-2xl bg-slate-50 p-2">
                {pending.files.map((file, index) => <div key={`${file.name}-${file.lastModified}-${index}`} className="min-w-0">
                    <div className="aspect-square overflow-hidden rounded-xl bg-slate-200">
                        <AlbumPreviewImage file={file} />
                    </div>
                    <p className="mt-1 truncate text-[10px] text-slate-500">{file.name}</p>
                </div>)}
            </div>
            {pending.truncated && <p className="text-xs text-amber-600">一次最多发送 {MAX_ALBUM_PHOTOS} 张，超出的图片已忽略。</p>}
            <p className="text-xs leading-relaxed text-slate-500">每张图片会沿用当前项目的压缩和本地存储流程，发送过程中请保持页面打开。</p>
            <div className="flex gap-3">
                <button type="button" disabled={busyIndex !== null} onClick={() => setPending(null)} className="flex-1 rounded-2xl bg-slate-100 py-3 text-sm font-bold text-slate-600">取消</button>
                <button type="button" disabled={busyIndex !== null} onClick={() => void sendAll()} className="flex-1 rounded-2xl bg-violet-600 py-3 text-sm font-bold text-white disabled:opacity-60">
                    {busyIndex === null ? '发送' : `正在发送 ${busyIndex + 1}/${pending.files.length}`}
                </button>
            </div>
        </div>
    </div> : null;

    return <>
        <input type="file" ref={inputRef} className="hidden" accept="image/*" multiple onChange={event => {
            const selected = Array.from(event.target.files || []);
            event.target.value = '';
            if (!selected.length) return;
            setPending(limitAlbumPhotos(selected));
        }} />
        {dialog && createPortal(dialog, document.body)}
    </>;
}
