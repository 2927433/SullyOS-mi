import React, { useEffect, useRef, useState } from 'react';
import {
    BellSimple, BookOpen, CalendarBlank, CaretLeft, CaretRight, Cat, ChatCircleDots,
    Clock, Coffee, Cube, ForkKnife, GearSix, Gift, GlobeHemisphereWest, House, Key,
    MoonStars, NotePencil, OrangeSlice, PaintBrush, Sparkle, Trash, Wine, X,
} from '@phosphor-icons/react';
import { AppID, type CharacterProfile, type DailySchedule, type RoomItem, type RoomNote } from '../types';
import { useOS } from '../context/OSContext';
import TokenImg from '../components/os/TokenImg';
import ScheduleCard from '../components/schedule/ScheduleCard';
import { CharacterGroupFilterBar, filterCharactersByGroup } from '../components/character/CharacterGroupFilter';
import { fitEditorViewport } from '../utils/fitEditorViewport';
import { appShortcutLaunch } from '../utils/appShortcutLaunch';
import { nowInTimeZone, resolveCharTimeZone } from '../utils/timezone';
import { getNestApiId, setNestApiId, nestApiIssue, openNestPresets } from '../utils/nestApi';
import { loadNestPresence, type NestLife, type NestPresence, type NestGift } from '../utils/nestLife';
import { nestGiftId } from '../utils/nestRoom';
import { getNestDM, setNestDM, getNestVisit, leaveNestVisit, cancelNestVisit, NEST_VISIT_EVENT, type NestVisitKind } from '../utils/nestVisit';
import './Nest.css';

type Tab = 'room' | 'home3D' | 'worldHome';
export type NestPanel = 'settings' | 'life' | 'visit' | null;
const localTime = (c: CharacterProfile) => nowInTimeZone(resolveCharTimeZone(c))
    .toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function WindowScene() {
    return <svg className="nest-window" viewBox="0 0 182 150" fill="none" aria-hidden="true">
        <defs>
            <linearGradient id="nw-sky" x2="0" y2="1">
                <stop stopColor="#8574a5"/><stop offset=".52" stopColor="#eba697"/><stop offset="1" stopColor="#ffe09d"/>
            </linearGradient>
            <linearGradient id="nw-wall" x2=".8" y2="1">
                <stop stopColor="#fff3d0"/><stop offset="1" stopColor="#f7bb80"/>
            </linearGradient>
        </defs>
        <g strokeLinecap="round" strokeLinejoin="round">
            <path d="M26 125V74a64 64 0 1 1 128 0v51" fill="url(#nw-wall)" stroke="#c7865e" strokeWidth="2"/>
            <path d="M35 124V74a55 55 0 1 1 110 0v50" fill="url(#nw-sky)" stroke="#a9674e" strokeWidth="3"/>
            <path d="M72 31a12 12 0 1 0 11 17A14 14 0 0 1 72 31" fill="#fff3be"/>
            <path d="M38 97V82l14-9 14 9v8l11-6 11 7 11 5 20-17 8 7V70h6v20l9 7v26H38Z" fill="#a06b70"/>
            <path d="M44 92v-6m6 6v-6m27 12v-5m48 6v-6m9 6v-6" stroke="#ffe7a3" strokeWidth="3"/>
            <path d="M90 20v102M36 72h108" stroke="#fce0a9" strokeWidth="5"/>
            <path d="M57 61h10m-5-5v10m47-24h7m-3-4v8m-12 10h3m25 5h2" stroke="#fff5d5" strokeWidth="2.4"/>
            <path d="M121 24q-22 23 2 58l-9 38 30 3V74q0-31-23-50Z" fill="#f9cd98" stroke="#ae6953" strokeWidth="1.6"/>
            <path d="M123 41q-7 22 5 39m-2 10-2 24m10-27 2 30" stroke="#e59a6f" strokeWidth="2.6"/>
            <path d="M121 80h24v7h-24z" fill="#bb7051"/>
            <path d="M12 122h156v8H12z" fill="#e29c6c" stroke="#915138" strokeWidth="2"/>
            <path d="M20 132h138" stroke="#d69c7b" strokeWidth="3"/>
            <path d="M54 121q1-27 20-31h19q13 5 17 22c7 12 26-15 32-1 4 11-14 11-33 11Z" fill="#bd7549" stroke="#774839" strokeWidth="2"/>
            <path d="M102 121q-4-23-20-23-9 1-13 22" fill="#fff4d7"/>
            <path d="M59 78q-2-25 4-24l14 11q9-3 18 0l12-11q4-1 3 23c12 31-65 32-51 1Z" fill="#ffddae" stroke="#754635" strokeWidth="2.2"/>
            <path d="M61 70 63 60l8 7m29 0 7-7-1 11" fill="#eb9278"/>
            <path d="M78 66l2 6m5-7v6m6-6-1 6" stroke="#c17c52" strokeWidth="3"/>
            <path d="M68 82q4 4 8 0m17 0q4 4 8 0m-21 5q3 4 5 0 3 4 5 0" stroke="#633e32" strokeWidth="2"/>
            <path d="M66 87h6m26 0h6" stroke="#ef9884" strokeWidth="3"/>
            <path d="M65 122q-3-10 6-10 9 0 8 10m8 0q-1-11 8-11 7 0 8 11" fill="#fff5de" stroke="#825339" strokeWidth="2"/>
            <path d="M21 99Q8 99 4 84q18-4 20 14Q6 70 28 64q11 14-2 34 8-24 22-19 1 16-20 21" fill="#79936b" stroke="#526c52" strokeWidth="1.7"/>
            <path d="M12 99h29l-4 22H16Z" fill="#e18159" stroke="#804635" strokeWidth="2"/>
            <path d="M14 106h24" stroke="#ffdb99" strokeWidth="3"/>
            <path d="M156 32v18m-9-9h18M15 24v10m-5-5h10" stroke="#c88748" strokeWidth="2.8"/>
        </g>
    </svg>;
}

export function NestAvatar({char}: {char: CharacterProfile}) {
    const [failed, setFailed] = useState('');
    return <span className="nest-avatar">
        {char.avatar && failed !== char.avatar ? <TokenImg value={char.avatar} loading="lazy" alt="" onError={() => setFailed(char.avatar)} /> : <Cat weight="duotone"/>}
    </span>;
}

export function useNestClock(active: boolean) {
    const [tick, setTick] = useState(0);
    useEffect(() => {
        if (!active) return;
        const refresh = () => { if (!document.hidden) setTick(t => t + 1); };
        const timer = window.setInterval(refresh, 60000);
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener('focus', refresh);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
            window.removeEventListener('focus', refresh);
        };
    }, [active]);
    return tick;
}

function Doorplate({char, enter, three, tick}: {
    char: CharacterProfile; enter: (char: CharacterProfile, stealth: boolean) => void; three: boolean; tick: number;
}) {
    const [place, setPlace] = useState<NestPresence>();
    useEffect(() => {
        let live = true;
        loadNestPresence(char).then(p => { if (live) setPlace(p); }).catch(() => { if (live) setPlace(undefined); });
        return () => { live = false; };
    }, [char.id, char.customTimezone, char.customTimezoneEnabled, char.scheduleStyle, char.scheduleFeatureEnabled, tick]);
    const hidden = !three && place?.canSneak;
    return <section className="nest-door">
        <button className="nest-knock" onClick={() => enter(char, false)}>
            <NestAvatar char={char}/>
            <span className="nest-person">
                <b>{char.name}</b>
                <span className="nest-sub"><span className="nest-presence" data-status={place?.status}>{place?.label || '看一看'}</span>
                    <span>{place?.activity || (three ? '拜访 3D 小屋' : '去屋里看看')}</span>
                </span>
            </span>
            <span className="nest-time"><Clock/>{localTime(char)}</span>
            <CaretRight className="nest-arr"/>
        </button>
        {hidden && <div className="nest-quiet-links">
            <button onClick={() => enter(char, false)}><BellSimple/>普通拜访</button>
            <button onClick={() => enter(char, true)}><Key weight="duotone"/>偷偷来过</button>
        </div>}
    </section>;
}

export function NestLobby({tab, change, full, group, setGroup, enter, settings, children}: {
    tab: Tab; change: (tab: Tab) => void; full: boolean; group: string; setGroup: (id: string) => void;
    enter: (char: CharacterProfile, stealth: boolean) => void; settings: () => void; children?: React.ReactNode;
}) {
    const {characters, characterGroups, closeApp, activeApp} = useOS();
    const tick = useNestClock(tab !== 'worldHome' && activeApp === AppID.Room);
    const list = filterCharactersByGroup(characters, characterGroups, group);
    return <div className="nest-lobby">
        {!(tab === 'worldHome' && full) && <header>
            <div className="nest-top"><button onClick={closeApp} aria-label="返回桌面"><CaretLeft/></button>
                <h1>小小窝</h1><button aria-label="小小窝设置" onClick={settings}><GearSix/></button>
            </div>
            <nav>{([['room', '小小窝', House], ['worldHome', '家园', GlobeHemisphereWest], ['home3D', '拜访 3D', Cube]] as const)
                .map(([key, label, Icon]) => <button key={key} aria-pressed={tab === key} onClick={() => change(key)}>
                    <Icon weight={key === tab ? 'fill' : 'regular'}/>{label}</button>)}</nav>
        </header>}
        {tab === 'worldHome' ? children : <main>
            <div className="nest-hero"><div><small>LITTLE NEST</small>
                <h2>{tab === 'room' ? '今天去谁家？' : '走进小屋'}</h2>
                <p>{tab === 'room' ? '窗边有只猫，在等你敲门。' : '一起布置 3D 房间 · 测试版'}</p></div>
                <WindowScene/>
            </div>
            <div className="nest-section"><h3>公寓住户</h3><span>{list.length} 间小屋</span></div>
            <CharacterGroupFilterBar characters={characters} groups={characterGroups} value={group} onChange={setGroup} className="pb-2"/>
            {list.map(c => <Doorplate key={c.id} char={c} enter={enter} three={tab === 'home3D'} tick={tick}/>)}
            {!list.length && <p className="nest-hint">{characters.length ? '这个分组还没有住户。' : '在「神经链接」创建角色，就有第一间小屋啦。'}</p>}
            <div className="nest-foot"><House weight="duotone"/> <span/> <Key/> <span/> <MoonStars weight="duotone"/></div>
        </main>}
    </div>;
}
function useVisit() {
    const [, render] = useState(0);
    useEffect(() => {
        const update = () => render(t => t + 1);
        window.addEventListener(NEST_VISIT_EVENT, update);
        window.addEventListener('storage', update);
        return () => {
            window.removeEventListener(NEST_VISIT_EVENT, update);
            window.removeEventListener('storage', update);
        };
    }, []);
}

export function NestSheet({title, exit, children}: {title: string; exit: () => void; children: React.ReactNode}) {
    const panel = useRef<HTMLDialogElement>(null), body = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = panel.current!;
        el.showModal();
        const cleanup = fitEditorViewport(el, body.current!, 'nest');
        return () => { cleanup(); el.close(); };
    }, []);
    return <dialog ref={panel} className="nest-sheet" aria-label={title}
        onCancel={e => { e.preventDefault(); exit(); }}
        onClick={e => { if (e.target === panel.current && e.clientY < panel.current.getBoundingClientRect().top) exit(); }}>
        <header><h2>{title}</h2><button aria-label="关闭" onClick={exit}><X/></button></header>
        <div className="nest-body" ref={body}>{children}</div>
    </dialog>;
}

function VisitSwitch({id}: {id: string}) {
    useVisit();
    const active = getNestDM(id);
    const [error, setError] = useState(false);
    return <><button className="nest-permission" role="switch" aria-checked={active}
        onClick={() => { try { setNestDM(id, !active); setError(false); } catch { setError(true); } }}>
        <ChatCircleDots weight="duotone"/>发现后可以主动私聊<span/>
    </button>
    <p className="nest-hint">{error ? '未能保存，请检查本机存储。' : active ? '只对这位住户生效。即使发现了，TA 也可能悄悄放在心里。' : '默认关闭。想收到 TA 的消息，请在留下心意前开启。'}</p></>;
}

export function NestSettings({initial, exit}: {initial?: CharacterProfile; exit: () => void}) {
    const { characters, openApp, apiPresets } = useOS();
    const [id, select] = useState(initial?.id || characters[0]?.id || '');
    const [error, setError] = useState('');
    const [, update] = useState(0);
    const charId = characters.find(c => c.id === id)?.id;
    return <NestSheet title="小小窝设置" exit={exit}>
        {charId && <div className="nest-block">
            <h3><Key/>偷偷来过</h3>
            <select aria-label="住户" value={id} onChange={e => select(e.target.value)}>
                {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <VisitSwitch key={charId} id={charId}/>
        </div>}
        {(['room', 'dream'] as const).map(kind => {
            const issue = nestApiIssue(kind, apiPresets);
            const value = getNestApiId(kind);
            const label = kind === 'room' ? '小屋' : '梦境剧场';
            return <div key={kind} className="nest-block">
                <h3>{kind === 'room' ? <House/> : <MoonStars/>}{label} · 独立 API</h3>
                <select aria-label={label + ' API'} value={value} onChange={e => {
                    try { setNestApiId(kind, e.target.value); setError(''); update(n => n + 1); }
                    catch { setError('设置没有保存，请检查本机存储。'); }
                }}>
                    <option value="">请选择 API 方案</option>
                    {apiPresets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                {value && issue && <p role="alert">{issue}</p>}
                <button className="nest-link" onClick={() => { openNestPresets(kind, charId); exit(); openApp(AppID.Preset); }}>
                    编辑{label}预设 <CaretRight/>
                </button>
            </div>;
        })}
        {error && <p role="alert">{error}</p>}
        <p className="nest-hint">只在你更新小屋或开启新梦时使用所选方案。没有配置时，仍能看房间、生活记录和旧梦。</p>
        <button className="nest-link" onClick={() => { exit(); openApp(AppID.Settings); }}>管理 API 方案 <CaretRight/></button>
    </NestSheet>;
}

const actions = [
    ['note', '留张便签', NotePencil], ['fruit', '放份水果捞', OrangeSlice],
    ['tidy', '整理书桌', Sparkle], ['milk', '咖啡换牛奶', Wine],
] as const;
const visitStatus = { waiting: '等 TA 回来', noticed: 'TA 发现了', missed: 'TA 没有留意', messaged: 'TA 发来了消息' };

function VisitPanel({char, place, exit}: {char: CharacterProfile; place?: NestPresence; exit: () => void}) {
    useVisit();
    const [kind, setKind] = useState<NestVisitKind>('note');
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const visit = getNestVisit(char.id);
    const waiting = visit?.status === 'waiting';
    const submit = async () => {
        if (saving) return;
        setSaving(true);
        try { await leaveNestVisit(char, kind, note); setNote(''); setError(''); }
        catch (e) { setError(e instanceof Error ? e.message : '没能留下心意，请稍后再试'); }
        finally { setSaving(false); }
    };
    return <NestSheet title="偷偷来过" exit={exit}>
        {visit && <div className="nest-memo">
            <small>{visitStatus[visit.status]} · {actions.find(([k]) => k === visit.kind)?.[1]}</small>
            {visit.note && <p>{visit.note}</p>}
            {waiting && <>
                <p>{visit.ready ? '等日程显示 TA 回到家、醒着的时候，看看 TA 会不会发现。'
                    : '已经留下了。下次更新小屋时会一起判断，不会单独发起请求。'}</p>
                <button className="nest-link" onClick={() => { try { cancelNestVisit(char.id); } catch { setError('暂时无法撤回'); } }}>撤回这次来访</button>
            </>}
        </div>}
        {!waiting && (place?.canSneak ? <>
            <p className="nest-whisper"><Key weight="duotone"/>{char.name} 不在家，想留下什么？</p>
            <div className="nest-actions">{actions.map(([k, label, Icon]) => <button key={k}
                aria-pressed={kind === k} onClick={() => setKind(k)}><Icon weight="duotone"/>{label}</button>)}</div>
            {kind === 'note' && <label className="nest-note"><textarea placeholder="写给 TA 的小纸条…" value={note}
                rows={3} maxLength={120} onChange={e => setNote(e.target.value)}/><small>{note.length} / 120</small></label>}
        </> : <p className="nest-hint">等日程显示 TA 外出，就可以悄悄来一趟。没有明确日程时，小屋会为 TA 留着灯。</p>)}
        <div className="nest-consent"><VisitSwitch id={char.id}/></div>
        {error && <p role="alert">{error}</p>}
        {!waiting && place?.canSneak ? <button className="nest-main" onClick={submit} disabled={saving || (kind === 'note' && !note.trim())}>悄悄留下</button>
            : <button className="nest-main" onClick={exit}>回到小屋</button>}
    </NestSheet>;
}

const spaces = [
    ['plan', '计划', CalendarBlank], ['meal', '餐桌', ForkKnife], ['diary', '日记', BookOpen],
    ['gift', '礼物', Gift], ['schedule', '日程', Clock], ['notes', '随笔', NotePencil],
] as const;
type Space = typeof spaces[number][0];

type Inside = {
    char: CharacterProfile; life?: NestLife; items: RoomItem[]; placeGift: (g: NestGift) => void;
    schedule: DailySchedule | null; notes: RoomNote[]; renderNote: (s: string) => React.ReactNode;
    removeNote: (id: string) => void; panel: NestPanel; show: (v: NestPanel) => void;
};

function LifePanel({data, first, exit}: {data: Inside; first: Space; exit: () => void}) {
    const {openApp, setActiveCharacterId} = useOS();
    const {life, char, items, placeGift, schedule, notes, renderNote, removeNote} = data;
    const [space, set] = useState(first);
    const [page, turn] = useState(0);
    const [deleting, confirm] = useState('');
    const rows = life?.traces.filter(t => t.kind === space) || [];
    const note = notes[Math.min(page, notes.length - 1)];
    const launch = (appId: AppID) => {
        setActiveCharacterId(char.id);
        if (appId === AppID.Journal) appShortcutLaunch.request({ appId, characterId: char.id });
        if (appId === AppID.Meals && rows[0]) {
            const meal = rows[0];
            try { localStorage.setItem('sully:meal-focus', JSON.stringify({
                id: meal.id.replace(/^meal-/, ''), charId: char.id, date: meal.date,
            })); } catch {}
        }
        exit(); openApp(appId);
    };
    return <NestSheet title={char.name + ' 的生活碎片'} exit={exit}>
        <div className="nest-spaces">{spaces.map(([s, label, Icon]) =>
            <button key={s} aria-pressed={s === space} onClick={() => set(s)}><Icon/>{label}</button>)}</div>
        {space === 'schedule' ? schedule ? <ScheduleCard schedule={schedule} character={char} compact/>
            : <p className="nest-hint">还没收到今天的日程。</p>
        : space === 'notes' ? note ? <div className="nest-memo">
            <small>{new Date(note.timestamp).toLocaleString()}</small>
            <div>{renderNote(note.content)}</div>
            <footer>
                <button disabled={page >= notes.length - 1} onClick={() => turn(page + 1)}>上一页</button>
                <button aria-label="删除随笔" onClick={() => {
                    if (deleting !== note.id) return confirm(note.id);
                    removeNote(note.id); turn(0); confirm('');
                }}>{deleting === note.id ? '确认删除？' : <Trash/>}</button>
                <button disabled={!page} onClick={() => turn(page - 1)}>下一页</button>
            </footer>
        </div> : <p className="nest-hint">记事簿里暂时没有随笔。</p>
        : space === 'gift' ? <>
            <p className="nest-hint">送给 TA 且已经签收的拾集礼物，可以摆进屋里。用「装修」调整位置或收起。</p>
            {life?.gifts.map(g => {
                const placed = items.some(i => i.id === nestGiftId(g.id));
                return <div key={g.id} className="nest-record"><div><small>{g.date} · 已签收</small>{g.emoji} {g.name}</div>
                    <button disabled={placed} onClick={() => placeGift(g)}>{placed ? '已摆放' : '摆进屋里'}</button>
                </div>;
            })}
            {!life?.gifts.length && <p className="nest-hint">这里还没有签收的礼物。</p>}
        </> : <>
            {rows.map(t => <div className="nest-record" key={t.id}><div>
                <small>{t.detail} · {t.date}{t.time && ' ' + t.time}</small>{t.title}
                {t.progress != null && <progress value={t.progress} max={100}/>}
                </div>{t.progress != null && <strong>{t.progress}%</strong>}</div>)}
            {!rows.length && <p className="nest-hint">{{plan: '今天还没有安排，计划本里也没有进行中的目标。', meal: '今天的餐桌还是空的。', diary: 'TA 还没留下手记。'}[space]}</p>}
            {space === 'plan' && <button className="nest-link" onClick={() => launch(AppID.Agreement)}>打开计划 <CaretRight/></button>}
            {space === 'meal' && !!rows.length && <button className="nest-link" onClick={() => launch(AppID.Meals)}>去吃咩看看 <CaretRight/></button>}
            {space === 'diary' && <button className="nest-link" onClick={() => launch(AppID.Journal)}>打开交换日记 <CaretRight/></button>}
        </>}
    </NestSheet>;
}

export function NestRoomControls(props: Inside & {
    stealth: boolean; back: () => void; edit: () => void; dream: () => void; refresh: () => void;
    generated: boolean; observation: string; clear: () => void;
}) {
    const {char, life, stealth, panel, show, generated, observation} = props;
    const [first, select] = useState<Space>('plan');
    const [line, next] = useState(0);
    const place = life?.presence;
    const visit = getNestVisit(char.id);
    useVisit();
    const info = generated ? char.savedRoomState : undefined;
    const moments = Array.isArray(info?.traces) ? info.traces.filter(s => typeof s === 'string') : [];
    const latest = life?.traces;
    const meal = latest?.find(t => t.kind === 'meal');
    const gift = latest?.find(t => t.kind === 'gift');
    const plan = latest?.find(t => t.kind === 'plan');
    if (meal) moments.push(meal.time + ' · ' + meal.title);
    if (plan) moments.push(plan.detail + ' · ' + plan.title + (plan.progress == null ? '' : ' ' + plan.progress + '%'));
    if (latest?.some(t => t.kind === 'diary' && t.detail.includes('未读'))) moments.push('桌上的日记本多了新的一页。');
    if (gift) moments.push('签收的礼物 · ' + gift.title);
    const exit = () => show(null);
    const history = visit && visitStatus[visit.status];
    return <>
        <div className="nest-room-top">
            <button aria-label="返回" onClick={props.back}><CaretLeft/></button>
            <div><b>{char.name}的小屋</b><small>{localTime(char)} · {stealth && place?.canSneak ? '悄悄拜访' : place?.label || '小小窝'}</small></div>
            <button onClick={props.edit} aria-label="装修"><PaintBrush/></button>
            <button aria-label="小小窝设置" onClick={() => show('settings')}><GearSix/></button>
        </div>
        <div className="nest-ledge">
            <button className="nest-dream" title="查看梦境" onClick={props.dream}><MoonStars weight="duotone"/>梦境</button>
            <button className="nest-secret" onClick={() => show('visit')}><Key weight="duotone"/>{history || '偷偷来过'}</button>
        </div>
        <section className="nest-dock">
            <div className="nest-fragment">
                {observation ? <><p>{observation}</p><button aria-label="收起" onClick={props.clear}><X/></button></>
                    : <><button className="nest-trace" onClick={() => next(n => n + 1)} disabled={moments.length < 2} aria-label={moments.length > 1 ? '下一处生活痕迹' : undefined}>
                        <Coffee weight="duotone"/><span>{(moments.length ? moments[line % moments.length] : '') || place?.activity || info?.actorStatus || '屋里静悄悄的。'}</span>
                        {moments.length > 1 && <CaretRight/>}
                    </button>
                    <button className="nest-update" onClick={props.refresh}>{generated ? '重新看看' : '更新这一天'}</button></>}
            </div>
            <div className="nest-shelf">{spaces.slice(0, 4).map(([s, label, Icon]) =>
                <button key={s} onClick={() => {select(s); show('life');}}><Icon weight="duotone"/>{label}
                    {life?.traces.some(t => t.kind === s) && <i/>}</button>)}</div>
        </section>
        {panel === 'life' && <LifePanel data={props} first={first} exit={exit}/>}
        {panel === 'visit' && <VisitPanel char={char} place={place} exit={exit}/>}
        {panel === 'settings' && <NestSettings initial={char} exit={exit}/>}
    </>;
}
