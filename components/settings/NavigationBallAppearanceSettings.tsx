import React, { useRef, useState } from 'react';
import { ImageSquare } from '@phosphor-icons/react';
import NavigationBallFace from '../os/NavigationBallFace';
import { blobToDataUrl } from '../../utils/blobRef';
import { processImageToBlob } from '../../utils/file';
import {
    isBallThumbnail,
    readNavigationBallAppearance,
    saveNavigationBallAppearance,
    useNavigationBallAppearance,
} from '../../utils/navigationBallAppearance';
import { trackEvent } from '../../utils/analytics';

const DEFAULT_COLOR = '#23262b';
const control = 'flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-medium text-slate-700 hover:bg-slate-200';

export default function NavigationBallAppearanceSettings() {
    const appearance = useNavigationBallAppearance();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const fileInput = useRef<HTMLInputElement>(null);

    const save = (next: typeof appearance) => {
        const ok = saveNavigationBallAppearance(next);
        setError(ok ? '' : '无法保存悬浮球样式，请检查本机存储空间后重试。');
        return ok;
    };

    const chooseImage = async (file: File) => {
        if (appearance.image && !window.confirm('更换悬浮球图片？当前图片会被移除，手机相册里的原图不会受影响。')) return;
        setBusy(true); setError('');
        try {
            const blob = await processImageToBlob(file, { maxWidth: 144, quality: 0.85 });
            const image = await blobToDataUrl(blob);
            if (!isBallThumbnail(image)) throw new Error('invalid thumbnail');
            save({ ...readNavigationBallAppearance(), image });
            trackEvent('更改悬浮球样式', { 动作: '传图', 结果: '成功' });
        } catch {
            setError('无法读取这张图片，请换一张 JPG、PNG 或 WebP 图片。');
            trackEvent('更改悬浮球样式', { 动作: '传图', 结果: '失败' });
        } finally { setBusy(false); }
    };

    const reset = () => {
        if (!window.confirm('恢复悬浮球默认样式？位置和快捷入口会保留。')) return;
        save({});
        trackEvent('更改悬浮球样式', { 动作: '恢复默认', 结果: '成功' });
    };

    return <div className="mt-4 border-t border-slate-100 pt-3">
        <div className="flex min-h-8 items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-slate-600">悬浮球样式</h3>
            {(appearance.color || appearance.image) && <button type="button" disabled={busy} onClick={reset} className="py-2 text-xs text-slate-500">恢复默认样式</button>}
        </div>
        <div className="mt-2.5 flex items-center gap-3">
            <NavigationBallFace {...appearance} />
            <div className="flex flex-1 flex-wrap items-center gap-2">
                <label className={control + ' relative cursor-pointer focus-within:ring-2 focus-within:ring-slate-400'}>
                    <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: appearance.color || DEFAULT_COLOR }} />
                    改底色
                    <input type="color" aria-label="悬浮球底色" disabled={busy} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        value={appearance.color || DEFAULT_COLOR} onChange={event => {
                            save({ ...readNavigationBallAppearance(), color: event.target.value });
                            trackEvent('更改悬浮球样式', { 动作: '改色', 结果: '成功' });
                        }} />
                </label>
                <button type="button" className={control} disabled={busy} onClick={() => fileInput.current?.click()}>
                    <ImageSquare size={16} aria-hidden="true" />{appearance.image ? '更换图片' : '上传图片'}
                </button>
                {appearance.image && <button type="button" disabled={busy} onClick={() => {
                    if (!window.confirm('移除悬浮球图片？')) return;
                    save({ color: readNavigationBallAppearance().color });
                    trackEvent('更改悬浮球样式', { 动作: '移除图片', 结果: '成功' });
                }} className="min-h-10 text-xs text-slate-500">移除图片</button>}
            </div>
        </div>
        <input ref={fileInput} type="file" accept="image/*" hidden aria-label="选择悬浮球图片" onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void chooseImage(file);
        }} />
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">图片会压缩成小型方形缩略图，仅保存在这台设备。</p>
        {error && <p role="alert" className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>;
}
