import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, DownloadSimple, FloppyDisk, Plus, Trash, UploadSimple } from '@phosphor-icons/react';
import { shareOrDownloadBlob } from '../utils/shareExport';
import { useOS } from '../context/OSContext';
import { consumeDiaryPresetTarget } from '../utils/soloDiaryPresets';
import { consumePenPresetTarget } from '../utils/penPresets';
import {
    consumeBankPresetTarget,
    consumeGuidePresetTarget,
    consumeKinPresetTarget,
    consumeTrpgPresetTarget,
    consumeStellarPresetTarget,
    consumeNestPresetTarget,
    deletePromptPreset,
    exportPromptPresets,
    importPromptPresets,
    listPromptPresets,
    savePromptPreset,
    setPromptPresetEnabled,
    serializePromptPresets,
    type PromptPreset,
    type PromptPresetExport,
    type PresetModule,
} from '../utils/presetStore';

const MODULES: Array<{ id: PresetModule; label: string; subtitle: string; emoji: string }> = [
    { id: 'chat', label: '普通聊天', subtitle: '聊天回复、文风和表达习惯', emoji: '💬' },
    { id: 'phone_ai', label: '查手机心声', subtitle: '查手机里的 AI 口吻、心声与八股', emoji: '📱' },
    { id: 'schedule', label: '日程', subtitle: '日程、主动消息和生活节奏', emoji: '🗓️' },
    { id: 'emotion', label: '情绪', subtitle: '情绪评估和内心状态的表达方式', emoji: '🌙' },
    { id: 'date', label: '线下见面', subtitle: '线下见面时的文风和行为规则', emoji: '🌷' },
    { id: 'diary', label: '日记', subtitle: 'TA 的手记和交换日记回页', emoji: '🐿️' },
    { id: 'novel', label: '笔友会', subtitle: '书稿、来稿、小剧场和读者评论', emoji: '🐒' },
    { id: 'bank', label: '存钱罐', subtitle: '记账点评、月末留言、心愿与小店来访', emoji: '🐱' },
    { id: 'guidebook', label: '攻略本', subtitle: '恋爱游戏的旁白、台词和攻略手记', emoji: '🎮' },
    { id: 'trpg', label: 'TRPG', subtitle: '剧本馆的叙事风格与队友台词', emoji: '🎭' },
    { id: 'room', label: '小小窝', subtitle: '房间细节、便签和悄悄来访', emoji: '🏡' },
    { id: 'dream', label: '梦境剧场', subtitle: '梦中的画面、意象和偶尔的梦呓', emoji: '🌌' },
    { id: 'stellar', label: '星测', subtitle: '今日星笺、双人合盘与星座小测试', emoji: '🔭' },
    { id: 'kin', label: '亲友圈', subtitle: '与亲友单独聊天时的说话风格', emoji: '💌' },
];

const moduleMeta = (id: PresetModule) => MODULES.find(item => item.id === id) || MODULES[0];

const PresetApp: React.FC = () => {
    const { closeApp, characters, activeCharacterId, addToast } = useOS();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [presets, setPresets] = useState<PromptPreset[]>([]);
    const [module, setModule] = useState<PresetModule>('chat');
    const [scope, setScope] = useState<'global' | 'character'>('global');
    const [characterId, setCharacterId] = useState(activeCharacterId || '');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [text, setText] = useState('');
    const [enabled, setEnabled] = useState(false);
    const [selectedModules, setSelectedModules] = useState<PresetModule[]>(['chat']);
    const [busy, setBusy] = useState(false);

    const currentCharacter = useMemo(
        () => characters.find(character => character.id === characterId),
        [characters, characterId],
    );

    const refresh = useCallback(async () => {
        try {
            setPresets(await listPromptPresets());
        } catch (error) {
            console.error('[PresetApp] load failed', error);
            addToast('预设读取失败', 'error');
        }
    }, [addToast]);

    useEffect(() => { void refresh(); }, [refresh]);

    const visiblePresets = useMemo(() => presets.filter(item => (
        (item.modules?.includes(module) || item.module === module)
        && (scope === 'character' ? item.scope === 'character' && item.characterId === characterId : item.scope !== 'character')
    )), [presets, module, scope, characterId]);

    const resetEditor = useCallback((nextModule: PresetModule) => {
        setEditingId(null);
        setName('');
        setText('');
        setEnabled(false);
        setSelectedModules([nextModule]);
    }, []);

    useEffect(() => {
        const nest = consumeNestPresetTarget();
        const requested = ([
            ['kin', consumeKinPresetTarget()],
            ...(nest ? [nest] : []),
            ['stellar', consumeStellarPresetTarget()],
            ['guidebook', consumeGuidePresetTarget()],
            ['trpg', consumeTrpgPresetTarget()],
            ['bank', consumeBankPresetTarget()],
            ['novel', consumePenPresetTarget()],
            ['diary', consumeDiaryPresetTarget()],
        ] as const).find(([, target]) => target !== undefined);
        if (!requested) return;
        const [page, target = ''] = requested;
        setModule(page);
        setCharacterId(target);
        setScope(target ? 'character' : 'global');
        resetEditor(page);
    }, [resetEditor]);

    const editPreset = (preset: PromptPreset) => {
        setEditingId(preset.id);
        setName(preset.name);
        setText(preset.text);
        setEnabled(preset.enabled);
        setSelectedModules(preset.modules?.length ? preset.modules : (preset.module ? [preset.module] : ['chat']));
        setScope(preset.scope === 'character' ? 'character' : 'global');
    };

    const startNew = () => {
        resetEditor(module);
        setName(`${moduleMeta(module).label}预设`);
    };

    const handleSave = async () => {
        if (!name.trim()) { addToast('请先填写预设名称', 'error'); return; }
        if (!text.trim()) { addToast('提示词内容还是空的', 'error'); return; }
        if (scope === 'character' && !currentCharacter) {
            addToast('请先选择角色', 'error');
            return;
        }
        if (selectedModules.length === 0) {
            addToast('至少选择一个启用模块', 'error');
            return;
        }
        setBusy(true);
        try {
            await savePromptPreset({
                id: editingId || undefined,
                name,
                text,
                enabled,
                scope,
                modules: selectedModules,
                characterId: scope === 'character' ? characterId : undefined,
            });
            await refresh();
            addToast('预设已保存', 'success');
            resetEditor(module);
        } catch (error) {
            console.error('[PresetApp] save failed', error);
            addToast('预设保存失败', 'error');
        } finally { setBusy(false); }
    };

    const handleToggle = async (preset: PromptPreset) => {
        setBusy(true);
        try {
            await setPromptPresetEnabled(preset.id, !preset.enabled);
            await refresh();
        } catch (error) {
            console.error('[PresetApp] toggle failed', error);
            addToast('预设状态更新失败', 'error');
        } finally { setBusy(false); }
    };

    const handleDelete = async (preset: PromptPreset) => {
        if (!window.confirm(`删除「${preset.name}」？`)) return;
        setBusy(true);
        try {
            await deletePromptPreset(preset.id);
            if (editingId === preset.id) resetEditor(module);
            await refresh();
            addToast('预设已删除', 'success');
        } catch (error) {
            console.error('[PresetApp] delete failed', error);
            addToast('预设删除失败', 'error');
        } finally { setBusy(false); }
    };

    const handleExport = async () => {
        try {
            const payload = await exportPromptPresets();
            const result = await shareOrDownloadBlob({
                blob: new Blob([serializePromptPresets(payload)], { type: 'application/json;charset=utf-8' }),
                fileName: 'sullyos-prompt-presets.json',
                preferDownloadOnWeb: true,
            });
            if (result !== 'cancelled') addToast('预设已导出', 'success');
        } catch (error) {
            console.error('[PresetApp] export failed', error);
            addToast('预设导出失败', 'error');
        }
    };

    const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setBusy(true);
        try {
            const raw = JSON.parse(await file.text()) as PromptPresetExport;
            const imported = await importPromptPresets(raw);
            await refresh();
            addToast(`已导入 ${imported.length} 条预设`, 'success');
        } catch (error) {
            console.error('[PresetApp] import failed', error);
            addToast(error instanceof Error ? error.message : '预设导入失败', 'error');
        } finally { setBusy(false); }
    };

    return (
        <div className="h-full w-full overflow-hidden bg-[#fffaf5] text-[#523d36] flex flex-col">
            <header className="shrink-0 px-5 pt-5 pb-3 border-b border-[#ead8cc] bg-[#fffaf5]/95 backdrop-blur">
                <div className="flex items-center justify-between gap-3">
                    <button type="button" onClick={closeApp} className="rounded-full p-2 -ml-2 text-[#8d6656] active:scale-95" aria-label="返回">
                        <ArrowLeft size={22} />
                    </button>
                    <div className="flex-1 text-center">
                        <div className="text-[11px] tracking-[0.25em] text-[#b48772]">PROMPT LIBRARY</div>
                        <h1 className="text-xl font-bold tracking-wide">预设</h1>
                    </div>
                    <div className="w-8" />
                </div>
                <p className="text-center text-xs text-[#a98779] mt-1">只保存你写下的原文，不改写，不接入记忆宫殿</p>
            </header>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className="grid grid-cols-2 gap-2">
                    {MODULES.map(item => (
                        <button key={item.id} type="button" aria-pressed={module === item.id} onClick={() => { setModule(item.id); resetEditor(item.id); }}
                            className={`text-left rounded-2xl border p-3 transition ${module === item.id ? 'bg-[#f4dfd2] border-[#c88b70] shadow-sm' : 'bg-white/70 border-[#ead8cc]'}`}>
                            <div className="text-lg">{item.emoji}</div>
                            <div className="font-semibold text-sm mt-1">{item.label}</div>
                            <div className="text-[10px] text-[#a98779] mt-1 leading-relaxed">{item.subtitle}</div>
                        </button>
                    ))}
                </div>

                <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/70 border border-[#ead8cc] p-2">
                    <div className="flex gap-1">
                        {(['global', 'character'] as const).map(item => (
                            <button key={item} type="button" aria-pressed={scope === item} onClick={() => { setScope(item); resetEditor(module); }}
                                disabled={item === 'character' && !characters.length}
                                className={`px-3 py-1.5 rounded-xl text-xs ${scope === item ? 'bg-[#8e6253] text-white' : 'text-[#8e6253]'} disabled:opacity-40`}>
                                {item === 'global' ? '全局' : '指定角色'}
                            </button>
                        ))}
                    </div>
                    <div className="flex gap-1">
                        <button type="button" onClick={() => fileInputRef.current?.click()} className="p-2 rounded-xl text-[#8e6253]" title="导入预设"><UploadSimple size={17} /></button>
                        <button type="button" onClick={() => void handleExport()} className="p-2 rounded-xl text-[#8e6253]" title="导出预设"><DownloadSimple size={17} /></button>
                        <input ref={fileInputRef} type="file" accept="application/json,.json" onChange={handleImportFile} className="hidden" />
                    </div>
                </div>
                {scope === 'character' && (
                    <select aria-label="选择预设角色" value={currentCharacter?.id || ''}
                        onChange={event => { setCharacterId(event.target.value); resetEditor(module); }}
                        className="w-full rounded-xl border border-[#ead8cc] bg-white px-3 py-2.5 text-sm">
                        <option value="" disabled>选择角色</option>
                        {characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}
                    </select>
                )}
                {(module === 'room' || module === 'dream') && (
                    <p className="text-xs leading-relaxed text-[#8e6253] px-1">
                        小小窝和梦境可以分别设置文风。全局和当前角色的预设会一起生效，用 {'{{char}}'} 和 {'{{user}}'} 代入你们的名字。
                    </p>
                )}
                {module === 'kin' && (
                    <p className="text-xs leading-relaxed text-[#8e6253] px-1">
                        全局预设对所有亲友生效。指定角色后，预设只用于 TA 的亲友圈。{'{{char}}'} 是正在和你聊天的亲友，{'{{user}}'} 是你。请不要把秘密写进共享预设。
                    </p>
                )}
                {module === 'stellar' && (
                    <p className="text-xs leading-relaxed text-[#8e6253] px-1">
                        今日星笺使用全局预设。双人合盘和趣测会叠加所选角色的预设。用 {'{{user}}'} 和 {'{{char}}'} 代入你们的名字。只勾选「星测」不会影响私聊。
                    </p>
                )}
                {module === 'guidebook' && (
                    <p className="text-xs leading-relaxed text-[#8e6253] px-1">
                        单人游戏叠加全局和指定角色的预设，恋爱修罗场只用全局预设。用 {'{{char}}'} 代入参演角色名，{'{{user}}'} 代入你的名字。只勾选「攻略本」不会影响私聊。
                    </p>
                )}
                {module === 'trpg' && (
                    <p className="text-xs leading-relaxed text-[#8e6253] px-1">
                        全局预设用于整场叙事，指定角色的预设只在 TA 参演时生效。用 {'{{char}}'} 代入队友名，{'{{user}}'} 代入你的名字。只勾选「TRPG」不会影响私聊。
                    </p>
                )}
                {module === 'bank' && (
                    <p className="text-xs leading-relaxed text-[#8e6253] px-1">
                        存钱罐会同时使用全局和当前角色的预设。用 {'{{char}}'} 和 {'{{user}}'} 代入你们的名字。只勾选「存钱罐」不会影响私聊。
                    </p>
                )}
                {module === 'novel' && (
                    <p className="text-xs leading-relaxed text-[#8e6253] px-1">
                        全局文风和所选角色的预设会一起生效。小剧场未选角色时只用全局文风。用 {'{{char}}'} 和 {'{{user}}'} 代入角色和你的名字。只勾选「笔友会」不会影响私聊。
                    </p>
                )}
                {module === 'diary' && (
                    <p className="text-xs leading-relaxed text-[#8e6253] px-1">
                        全局和指定角色的日记预设会一起生效。只勾选「日记」时，不影响私聊。用 {'{{char}}'} 和 {'{{user}}'} 代入角色和你的名字。
                    </p>
                )}

                <section className="rounded-2xl bg-white/75 border border-[#ead8cc] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                        <h2 className="font-semibold text-sm">{moduleMeta(module).label} · 已保存</h2>
                        <button type="button" onClick={startNew} className="inline-flex items-center gap-1 rounded-xl bg-[#8e6253] text-white px-3 py-1.5 text-xs"><Plus size={14} />新建</button>
                    </div>
                    {visiblePresets.length === 0 ? (
                        <div className="text-center py-5 text-xs text-[#b49487]">还没有预设，点“新建”放入你的原文提示词</div>
                    ) : visiblePresets.map(preset => (
                        <div key={preset.id} className={`rounded-xl border p-3 ${preset.enabled ? 'border-[#c88b70] bg-[#fff4ed]' : 'border-[#ead8cc] bg-white/60'}`}>
                            <div className="flex items-center gap-2">
                                <button type="button" onClick={() => void handleToggle(preset)} disabled={busy}
                                    className={`w-10 h-6 rounded-full p-1 transition ${preset.enabled ? 'bg-[#8e6253]' : 'bg-[#d8c8c0]'}`} aria-label={preset.enabled ? '停用' : '启用'}>
                                    <span className={`block w-4 h-4 rounded-full bg-white transition ${preset.enabled ? 'translate-x-4' : ''}`} />
                                </button>
                                <button type="button" onClick={() => editPreset(preset)} className="flex-1 text-left min-w-0">
                                    <div className="font-semibold text-sm truncate">{preset.name}</div>
                                    <div className="text-[10px] text-[#b49487]">{preset.enabled ? '当前启用' : '已停用'} · {preset.text.length} 字 · {(preset.modules || [preset.module]).filter(Boolean).map(item => moduleMeta(item as PresetModule).label).join('、')}</div>
                                </button>
                                <button type="button" onClick={() => void handleDelete(preset)} disabled={busy} className="p-2 text-[#b86d67]" aria-label="删除"><Trash size={16} /></button>
                            </div>
                        </div>
                    ))}
                </section>

                <section className="rounded-2xl bg-white/75 border border-[#ead8cc] p-3 space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="font-semibold text-sm">{editingId ? '编辑预设' : '新建预设'}</h2>
                        {editingId && <button type="button" onClick={() => resetEditor(module)} className="text-xs text-[#a98779]">取消编辑</button>}
                    </div>
                    <input value={name} onChange={event => setName(event.target.value)} placeholder={module === 'room' ? '预设名称，例如「藏在角落的生活感」' : module === 'dream' ? '预设名称，例如「梦里的碎片」' : module === 'stellar' ? '预设名称，例如「像朋友写给我的星笺」' : module === 'guidebook' ? '预设名称，例如「像日常拌嘴一样自然」' : module === 'trpg' ? '预设名称，例如「留一点悬念」' : module === 'novel' ? '预设名称，例如「少些套话，多写细节」' : module === 'diary' ? '预设名称，例如「随手写，不用套话」' : '预设名称，例如：去八股·聊天'} maxLength={120}
                        className="w-full rounded-xl border border-[#ead8cc] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#c88b70]" />
                    <textarea value={text} onChange={event => setText(event.target.value)} placeholder="把你的提示词原文放在这里……" rows={10}
                        className="w-full resize-y rounded-xl border border-[#ead8cc] bg-white px-3 py-3 text-sm leading-relaxed outline-none focus:border-[#c88b70]" />
                    <div>
                        <div className="mb-2 text-xs font-semibold text-[#8e6253]">启用到哪些模块</div>
                        <div className="grid grid-cols-2 gap-2">
                            {MODULES.map(item => {
                                const checked = selectedModules.includes(item.id);
                                return <label key={item.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs ${checked ? 'border-[#c88b70] bg-[#fff1e8] text-[#7d5142]' : 'border-[#ead8cc] bg-white text-[#a98779]'}`}>
                                    <input type="checkbox" checked={checked} onChange={() => setSelectedModules(prev => checked ? prev.filter(id => id !== item.id) : [...prev, item.id])} className="accent-[#8e6253]" />
                                    <span>{item.emoji} {item.label}</span>
                                </label>;
                            })}
                        </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[#8e6253]">
                        <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} className="accent-[#8e6253]" />
                        保存后启用这条预设（选中的每个模块都会使用它）
                    </label>
                    <button type="button" onClick={() => void handleSave()} disabled={busy}
                        className="w-full inline-flex justify-center items-center gap-2 rounded-xl bg-[#8e6253] text-white py-3 text-sm font-semibold disabled:opacity-50">
                        <FloppyDisk size={17} />{busy ? '保存中…' : '保存预设'}
                    </button>
                </section>

            </div>
        </div>
    );
};

export default PresetApp;
