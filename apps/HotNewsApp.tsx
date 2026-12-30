import React, {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowClockwise, ArrowUpRight, Check, GlobeHemisphereWest, SlidersHorizontal, X} from '@phosphor-icons/react';
import {useOS} from '../context/OSContext';
import {useLocalBackHandler} from '../hooks/useLocalBackHandler';
import {DB} from '../utils/db';
import {RealtimeContextManager as News} from '../utils/realtimeContext';
import {resolveHotNewsPlatforms, sameHotNewsPlatforms} from '../utils/realtimeWorldCore';
import {syncAmsgToolConfigAndPrompts} from '../utils/amsgStateSync';
import {trackEvent} from '../utils/analytics';
import type {HotNewsItem, HotNewsSnapshot} from '../types';
import {PressPrint} from './PressArtwork';
import PressDesk from './PressDesk';
import PressOverseas from './PressOverseas';
import './worldPress.css';

const labels = News.HOTNEWS_PLATFORM_LABELS;
const international = ['bluesky', 'mastodon', 'devto', 'stackoverflow', 'github', 'hackernews'];
const pages = ['现实热榜','国际窗口','角色报社'];
const two = (n: number) => String(n).padStart(2, '0');
const stamp = (at: number) => {
    const d = new Date(at);
    return (d.getMonth()+1) + '/' + d.getDate() + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
};

function Sources({close}: {close: () => void}) {
    const {realtimeConfig, updateRealtimeConfig, characters, userProfile, groups} = useOS();
    const [audience, setAudience] = useState(realtimeConfig.newsAudience);
    const [picked, pick] = useState(resolveHotNewsPlatforms(realtimeConfig.newsPlatforms));
    const [chat, setChat] = useState(realtimeConfig.newsEnabled);
    useLocalBackHandler(() => { close(); return true; }, 42);
    return <div className="wp-overlay" onClick={e => { if (e.target === e.currentTarget) close(); }}>
        <section className="wp-sheet" role="dialog" aria-modal="true" aria-label="订阅管理">
            <div className="wp-row wp-sheet-title"><h2>订阅管理</h2><button onClick={close} aria-label="关闭"><X size={22}/></button></div>
            <p className="wp-note">与系统「实时感知」共用来源。每四小时一个时段，手动刷新可随时取新。</p>
            {[Object.keys(labels).filter(k => !international.includes(k)), international].map((list, i) =>
                <React.Fragment key={i}><h3 className="wp-kind">{i ? '国际公开来源' : '中文平台'}</h3>
                    <div className="wp-sources">{list.map(k =>
                        <button key={k} aria-pressed={picked.includes(k)} onClick={() => pick(p => p.includes(k) ? p.filter(v => v !== k) : [...p, k])}>
                            {picked.includes(k) && <Check weight="bold" size={13}/>}{labels[k]}
                        </button>)}</div>
                </React.Fragment>)}
            <label className="wp-flag"><span>现实热点参与聊天<small>控制自动提供的现实热榜，独立于各角色的虚构报社</small></span>
                <input type="checkbox" checked={chat} onChange={e => setChat(e.target.checked)}/></label>
            {chat && <>
                <div className="wp-sources wp-audience">
                    <button aria-pressed={audience === undefined} onClick={() => setAudience(undefined)}>全部角色</button>
                    <button aria-pressed={audience !== undefined} onClick={() => setAudience(audience || [])}>指定角色</button>
                </div>
                {audience && <div className="wp-sources">{characters.map(c =>
                    <button key={c.id} aria-pressed={audience.includes(c.id)}
                        onClick={() => setAudience(audience.includes(c.id) ? audience.filter(i => i !== c.id) : [...audience,c.id])}>
                        {audience.includes(c.id) && <Check size={13}/>}{c.name}
                    </button>)}
                    {!audience.length && <p className="wp-note">未勾选时不会为任何角色提供现实热榜。</p>}
                </div>}
            </>}
            <button disabled={!picked.length} className="wp-solid" onClick={() => {
                const updates = {newsPlatforms: picked, newsEnabled: chat, newsAudience: audience};
                updateRealtimeConfig(updates);
                News.clearCache();
                syncAmsgToolConfigAndPrompts({...realtimeConfig, ...updates}, {characters, userProfile, groups});
                close();
            }}>{picked.length ? '保存订阅 · ' + picked.length : '至少选择一个来源'}</button>
        </section>
    </div>;
}

function NewsList({items, heading}: {items: HotNewsItem[]; heading: string}) {
    return <section className="wp-news-list">
        <div className="wp-row wp-rule"><h2>{heading}</h2><small>{items.length} 条</small></div>
        <ol>{items.map((it, i) => {
            const row = <><em>{two(i+1)}</em><div><strong>{it.title}</strong>
                {it.desc && it.desc !== it.title && <p>{it.desc}</p>}</div></>;
            return <li key={i}>{it.url && /^https?:\/\//i.test(it.url)
                ? <a href={it.url} target="_blank" rel="noreferrer">{row}<ArrowUpRight size={15}/></a>
                : <div>{row}</div>}</li>;
        })}</ol>
    </section>;
}

function Reality({abroad}: {abroad: boolean}) {
    const {realtimeConfig} = useOS();
    const [selector, setSelector] = useState(false);
    const [selected, select] = useState('');
    const [snap, setSnap] = useState<HotNewsSnapshot>();
    const [loading, setLoading] = useState(false);
    const [problem, setProblem] = useState('');
    const request = useRef(0);
    const platforms = resolveHotNewsPlatforms(realtimeConfig.newsPlatforms);
    const signature = JSON.stringify(platforms);
    const [foreign, setForeign] = useState<{key: string; items: HotNewsItem[]; at: number}>();
    const [fetching, setFetching] = useState(false);
    const foreignCache = useRef(new Map<string, {items: HotNewsItem[]; at: number}>());
    async function load(force = false) {
        const run = ++request.current;
        const {id, date, slot, label} = News.getHotNewsSlot();
        setLoading(true); setProblem('');
        try {
            if (force) trackEvent('手动刷新热点日报');
            const items = force ? await News.fetchHotNews(platforms) : await News.getSlottedHotNews(realtimeConfig);
            if (request.current !== run) return;
            const fresh = {id, date, slot, slotLabel: label, items, platforms, fetchedAt: Date.now()};
            if (force && items.length) {
                setSnap(fresh);
                await DB.saveHotNewsSnapshot(fresh);
                return;
            }
            let saved = await DB.getHotNewsSnapshot(id);
            if (!saved || !sameHotNewsPlatforms(saved.platforms, platforms)) saved = await DB.getLatestHotNewsSnapshot();
            if (request.current !== run) return;
            const usable = saved?.items.length && sameHotNewsPlatforms(saved.platforms, platforms);
            if (usable && saved) setSnap(saved);
            else if (items.length) setSnap(fresh);
            if (!items.length || (usable && saved?.id !== id))
                setProblem(usable ? '本时段暂未更新，以下为上次快照。' : '没有取到热榜，请检查网络或更换订阅来源。');
        } catch { if (request.current === run) setProblem('暂时无法更新，稍后可以再试。'); }
        finally { if (request.current === run) setLoading(false); }
    }
    useEffect(() => {
        setSnap(undefined); select('');
        void load();
        return () => { request.current++; };
    }, [signature]);

    const current = snap && sameHotNewsPlatforms(snap.platforms, platforms) ? snap : undefined;
    const groups = new Map<string, HotNewsItem[]>();
    for (const item of current?.items || []) {
        const key = item.source || '热点';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(item);
    }
    async function readForeign(key: string) {
        if (fetching) return;
        const subscribed = groups.get(labels[key]);
        const cached = foreignCache.current.get(key);
        if (subscribed && current) { setForeign({key, items: subscribed, at: current.fetchedAt}); return; }
        if (cached && Date.now()-cached.at < 900000) { setForeign({key, ...cached}); return; }
        setFetching(true);
        try {
            const result = {items: await News.fetchHotNews([key]), at: Date.now()};
            if (result.items.length) foreignCache.current.set(key, result);
            setForeign({key, ...result});
        } finally { setFetching(false); }
    }
    useLocalBackHandler(() => { setForeign(undefined); return true; }, 34, !!foreign && abroad);
    if (abroad) return <>
        <div className="wp-row wp-rule"><h2>国际公开榜</h2><small>WORLD DESK</small></div>
        <p className="wp-note">点选查看原文。想加入现实热榜，可在「订阅」里勾选。</p>
        <div className="wp-grid">{international.map((k,i) =>
            <button key={k} disabled={fetching} onClick={() => void readForeign(k)}>
                <GlobeHemisphereWest weight="duotone" size={18}/><span>{labels[k]}<small>{['热门话题','站点热门链接','热门文章','热门问答','热门项目','社区热帖'][i]}</small></span>
            </button>)}</div>
        {fetching && <p className="wp-note" role="status">正在读取公开榜单…</p>}
        <PressOverseas/>
        <p className="wp-note">这里的 Instagram 是现实平台，与小手机里的 ins 各自独立。单次查询不会改变订阅。</p>
        {foreign && <div className="wp-overlay" onClick={e => { if (e.target === e.currentTarget) setForeign(undefined); }}>
            <section className="wp-sheet" role="dialog" aria-modal="true" aria-label="国际榜单">
                <div className="wp-row wp-sheet-title"><small>更新于 {stamp(foreign.at)}</small><button aria-label="关闭" onClick={() => setForeign(undefined)}><X size={22}/></button></div>
                <NewsList items={foreign.items} heading={labels[foreign.key]}/>
                {!foreign.items.length && <p className="wp-note">当前来源暂时不可用。请稍后再试或换个来源。</p>}
            </section>
        </div>}
    </>;
    const {label} = News.getHotNewsSlot();
    return <>
        <div className="wp-hero">
            <PressPrint/>
            <div><small>THE DAILY BRIEF</small><h2>{current?.slotLabel || label}速报</h2>
                <span>{current ? stamp(current.fetchedAt) + ' 更新' : loading ? '正在汇集热榜…' : '等待更新'}</span></div>
        </div>
        <div className="wp-row wp-utility">
            <button onClick={() => setSelector(true)}><SlidersHorizontal size={17}/>订阅 · {platforms.length}</button>
            <button onClick={() => void load(true)} disabled={loading}><ArrowClockwise size={16}/>{loading ? '读取中' : '刷新'}</button>
        </div>
        {!!groups.size && <div className="wp-strip">{['', ...groups.keys()].map(key =>
            <button aria-pressed={selected === key} key={key} onClick={() => select(key)}>{key || '全部'}</button>)}</div>}
        {problem && <p className="wp-note" role="status">{problem}</p>}
        {[...groups].filter(([name]) => !groups.has(selected) || name === selected).map(([name, items]) =>
            <NewsList key={name} heading={name + '热榜'} items={items}/>)}
        <footer className="wp-note">公开榜单 · 各平台及 news.orz.ai<br/>每四小时一期 · 现实热点聊天联动{!realtimeConfig.newsEnabled ? '已关闭' : realtimeConfig.newsAudience ? ' · 指定角色' : '已开启'}</footer>
        {selector && <Sources close={() => setSelector(false)}/>}
    </>;
}

export default function HotNewsApp() {
    const {closeApp} = useOS();
    const [page, setPage] = useState(0);
    const container = useRef<HTMLElement>(null);
    const date = new Date();
    return <div className="press-app">
        <header className="wp-mast">
            <div className="wp-mast-top">
                <button aria-label="返回桌面" onClick={closeApp}><ArrowLeft size={22} weight="bold"/></button>
                <div><h1>跨世界报社</h1><small>THE WORLD GAZETTE</small></div>
                <time>{two(date.getMonth()+1)} / {two(date.getDate())}<small>周{'日一二三四五六'[date.getDay()]}</small></time>
            </div>
            <nav>{pages.map((p,i) => <button key={p} aria-pressed={i === page} onClick={() => {
                if (i !== page) { setPage(i); if (container.current) container.current.scrollTop = 0; }
            }}>{p}</button>)}</nav>
        </header>
        <main ref={container}>{page === 2 ? <PressDesk/> : <Reality abroad={page === 1}/>}</main>
    </div>;
}
