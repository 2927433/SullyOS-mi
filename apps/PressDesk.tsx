import React, {useEffect, useRef, useState} from 'react';
import {Archive, CaretDown, Check, GearSix, Newspaper, PencilLine, X} from '@phosphor-icons/react';
import {useOS} from '../context/OSContext';
import {useLocalBackHandler} from '../hooks/useLocalBackHandler';
import {
    PRESS_CHANGED, readNewsroom, savePressConfig, retractIssue, publishEdition,
    type Newsroom, type PressConfig, type EditionDraft, type PressArticle,
} from '../utils/worldPressStore';
import {pressApiProblem, prepareEdition} from '../utils/worldPressApi';
import {nowInTimeZone} from '../utils/timezone';
import {fitEditorViewport} from '../utils/fitEditorViewport';
import {PressPrint} from './PressArtwork';

const day = (at: number, tz?: string) => nowInTimeZone(tz, new Date(at)).toLocaleString('zh-CN',
    {month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});

function Sheet({title, close, children}: {title: string; close: () => void; children: React.ReactNode}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const body = useRef<HTMLDivElement>(null);
    React.useLayoutEffect(() => {
        const el = dialog.current!;
        el.showModal();
        const release = fitEditorViewport(el, body.current!, 'wp');
        return () => { release(); el.close(); };
    }, []);
    useLocalBackHandler(() => { close(); return true; }, 43);
    return <dialog className="wp-modal" ref={dialog} aria-label={title}
        onCancel={e => {e.preventDefault(); close();}}
        onClick={e => {if(e.target === e.currentTarget && e.clientY < e.currentTarget.getBoundingClientRect().top) close();}}>
        <div className="wp-row wp-sheet-title"><h2>{title}</h2><button aria-label="关闭" onClick={close}><X size={22}/></button></div>
        <div ref={body} className="wp-sheet">{children}</div>
    </dialog>;
}

type Options = {room: Newsroom; close: () => void; apply: (cfg: PressConfig) => Promise<void>; busy: boolean; name: string};
function Settings({room, close, apply, busy, name}: Options) {
    const {apiPresets} = useOS();
    const [cfg, set] = useState(room.config);
    const setValue = (key: keyof PressConfig, value: string | boolean) => set(s => ({...s, [key]:value}));
    const field = (key: 'paper'|'publicName'|'alias'|'world'|'secrets', label: string, hint: string, limit: number) => {
        const props = {value: cfg[key], placeholder: hint, maxLength: limit, name: key,
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValue(key, e.target.value)};
        return <label className="wp-field">{label}{limit > 100 ? <textarea {...props} rows={key === 'world' ? 4 : 2}/> : <input {...props}/>}</label>;
    };
    const flag = (key: 'enabled'|'together'|'chat'|'ins'|'moments', title: string, hint = '') =>
        <label className="wp-flag"><span>{title}{hint && <small>{hint}</small>}</span>
            <input name={key} type="checkbox" checked={cfg[key]} onChange={e => setValue(key, e.target.checked)}/></label>;
    const problem = pressApiProblem(cfg.apiId, apiPresets);
    const [warning, warn] = useState('');
    return <Sheet title="分社设置" close={close}>
        <p className="wp-note">仅对 {name} 生效。保存设置不会生成报纸。</p>
        {flag('enabled', '开启这间报社', '手动出稿，每期一次独立模型请求')}
        <label className="wp-field">报社独立 API
            <select name="apiId" value={cfg.apiId} onChange={e => setValue('apiId',e.target.value)}>
                <option value="">请选择方案，不自动使用聊天 API</option>
                {apiPresets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
        </label>
        {cfg.enabled && problem && <p className="wp-note wp-red">{problem}。可在系统设置中添加方案。</p>}
        {field('paper','报纸名称','世界报',20)}
        {field('publicName','TA 的公开称呼','只写路人知道的名字',30)}
        {field('world','公开世界背景 · 必填','时间线、地点、公开行业和当地事件。不要填写秘密身份、真实住址或私人关系。',1000)}
        {room.preview && <button className="wp-text" onClick={() => setValue('world',[cfg.world,room.preview].filter(Boolean).join('\n').slice(0,1000))}
            disabled={cfg.world.length >= 1000 || cfg.world.includes(room.preview)}>＋ 带入本角色 ins 的公开设定，保存前请核对</button>}
        {field('secrets','禁写词 · 仅本机过滤','如代号、真名、组织名，用逗号分隔。自动叠加本角色 ins 禁写词。',500)}
        <p className="wp-note">报社只向所选模型提供这里的公开资料，不读取私聊、记忆或小号。修改背景、报纸名称、公开称呼或同框设置后，旧报仅存过刊。</p>
        {flag('together', '和 TA 一起上热搜', '可写公开场合的同框传闻，不要求每期都有')}
        {cfg.together && field('alias','你的公开昵称','留空使用「同行人」',30)}
        <h3 className="wp-kind">刊登后的联动</h3>
        <p className="wp-note">最新一期的前 3 条标题，24 小时内供已开启的场景自然引用。已有的聊天或帖子不会被撤回。</p>
        {flag('chat','私聊','TA 可以聊起或发来虚构新闻卡片')}
        {flag('ins','ins','本角色空间刷新动态时可见')}
        {flag('moments','朋友圈','本角色朋友圈生成时可见')}
        {warning && <p className="wp-note wp-red" role="alert">{warning}</p>}
        <button className="wp-solid wp-save" disabled={busy || (cfg.enabled && !!problem)} onClick={async () => {
            warn('');
            try { await apply(cfg); } catch(e) { warn(e instanceof Error ? e.message : '分社未保存'); }
        }}>保存这间分社</button>
    </Sheet>;
}

function Article({item}: {item: PressArticle}) {
    return <article className="wp-story">
        <small>虚构 · {item.section}</small>
        <h2>{item.title}</h2><p>{item.body}</p>
        {!!item.comments.length && <div className="wp-letters"><b>街头声音</b>{item.comments.map((c,i) => <p key={i}>“{c}”</p>)}</div>}
    </article>;
}

function Desk({id,name}: {id:string; name:string}) {
    const {apiPresets, addToast} = useOS();
    const [room, setRoom] = useState<Newsroom>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [draft, setDraft] = useState<EditionDraft>();
    const [selected, choose] = useState<string[]>([]);
    const [detail, open] = useState<PressArticle>();
    const [panel, show] = useState<'config'|'archive'|'review'>();
    const [failed, setFailure] = useState('');
    const [withdraw, confirm] = useState('');
    const work = useRef<AbortController | null>(null);
    const [retry, restart] = useState(0);
    useEffect(() => {
        let active = true, sequence = 0;
        const reload = () => {
            const n = ++sequence;
            readNewsroom(id).then(next => {
                if (!active || n !== sequence) return;
                setRoom(next); setError('');
                setDraft(old => old?.revision === next.revision ? old : undefined);
            }).catch(() => {
                if (!active || n !== sequence) return;
                setRoom(undefined); setError('分社读取失败，暂未加载这位角色的报纸。');
            });
        };
        const changed = (e: Event) => {
            const data = (e as CustomEvent).detail;
            if (data === id || (data?.id === id && data.settings)) {
                open(undefined); show(undefined); setDraft(undefined); reload();
            }
        };
        reload();
        window.addEventListener('spark:changed',changed);
        window.addEventListener(PRESS_CHANGED,changed);
        return () => {
            active = false; work.current?.abort();
            window.removeEventListener('spark:changed',changed);
            window.removeEventListener(PRESS_CHANGED,changed);
        };
    },[id,retry]);

    if (!room) return <p className="wp-note">{error || '正在取报…'} {error && <button onClick={() => restart(i => i+1)}>重试</button>}</p>;
    const {config, issues, desk, timezone} = room;
    const issue = issues.find(i => i.desk === desk);
    const lead = issue?.articles[0];
    const problem = pressApiProblem(config.apiId, apiPresets);
    const ready = config.enabled && !problem;
    const links = [config.chat && '私聊', config.ins && 'ins', config.moments && '朋友圈'].filter(Boolean);
    const run = async (job: (signal: AbortSignal) => Promise<void>, inline = false) => {
        if (work.current) return;
        const task = new AbortController();
        work.current = task; setBusy(true); setFailure('');
        try { await job(task.signal); }
        catch (e) {
            if (task.signal.aborted) return;
            if (inline) throw e;
            const message = e instanceof Error ? e.message : '操作未完成，请重试';
            if (panel) setFailure(message);
            else addToast(message, 'error');
        }
        finally { if (work.current === task) { work.current = null; setBusy(false); } }
    };
    const edit = (fn: () => Promise<Newsroom>, message: string) => run(async signal => {
        const updated = await fn();
        if (signal.aborted) return;
        setRoom(updated); setDraft(undefined); show(undefined); confirm(''); addToast(message,'success');
    }, panel === 'config');
    const generate = () => run(async signal => {
        const next = await prepareEdition(room, apiPresets, signal);
        if (signal.aborted) return;
        setDraft(next); choose(next.articles.map(a => a.title)); show('review');
    });
    const back = () => { show(undefined); setFailure(''); };
    return <>
        <div className="wp-hero wp-city">
            <PressPrint city/>
            <div><small>FICTIONAL EDITION</small>
                <h2>{room.blocked(config.paper) ? '世界报' : config.paper.trim() || '世界报'}</h2>
                <span>虚构专刊 · {issue ? day(issue.at,timezone) : config.enabled ? '待创刊' : '尚未开启'}</span></div>
        </div>
        <div className="wp-row wp-utility">
            <button onClick={() => show('config')} disabled={busy}><GearSix size={18}/>分社设置</button>
            <button onClick={() => {confirm(''); show('archive');}} disabled={busy}><Archive size={17}/>过刊 · {issues.length}</button>
        </div>
        {lead && issue ? <>
            <button className="wp-lead" onClick={() => open(lead)}>
                <div className="wp-row"><b>{lead.section === '同框' ? '同框热搜' : '本期头条'}</b><small>TOP STORY</small></div>
                <h2>{lead.title}</h2><p>{lead.body}</p>
                <span>阅读全文{lead.comments.length ? '及街头短评' : ''} →</span>
            </button>
            {issue.articles.slice(1).map((article,i) => <button key={article.title} className="wp-mini" onClick={() => open(article)}>
                <em>0{i+2}</em><strong>{article.title}</strong><small>{article.section}</small>
            </button>)}
        </> : <div className="wp-welcome">
            <Newspaper size={38} weight="duotone"/>
            <h2>{ready ? '等待第一期头条' : '为 TA 开一间分社'}</h2>
            <p>{ready ? '只写这个世界的公开见闻。先审稿，再决定哪些故事能登报。' : '给报纸起个名字，写下这里的人都知道的事。每位角色的报纸单独保存。'}</p>
        </div>}
        <button className="wp-solid" disabled={busy} onClick={() => !ready ? show('config') : draft ? show('review') : void generate()}>
            <PencilLine size={17}/>{busy ? '处理中…' : !ready ? '设置分社' : draft ? '继续审稿' : issue ? '出下一期' : '出第一期'}
        </button>
        <p className="wp-note wp-center">{ready ? '每期一次独立请求 · ' + (links.length ? '刊登后可用于' + links.join('、') : '仅在本报阅读') : '角色报社默认关闭 · 手动出稿'}</p>
        {draft && <p className="wp-note wp-center">草稿暂存在当前页，离开分社将丢弃。</p>}
        {panel === 'config' && <Settings {...{room,name,busy}} close={back} apply={cfg => edit(() => savePressConfig(room, cfg),'分社设置已保存')}/>}
        {panel === 'archive' && <Sheet title="分社过刊" close={back}>
            {failed && <p role="alert" className="wp-red">{failed}</p>}
            {!issues.length && <p className="wp-note">还没有刊登过报纸。</p>}
            {issues.map(item => <section key={item.id} className="wp-past">
                <div className="wp-row"><strong>{item.paper} · {day(item.at,timezone)}</strong>
                    <button className="wp-text" disabled={busy} onClick={() => confirm(item.id)}>撤刊</button></div>
                {withdraw === item.id && <div className="wp-note">移除本期并停止后续引用，不删除已生成的消息和帖子。
                    <div className="wp-row"><button onClick={() => confirm('')}>取消</button>
                        <button className="wp-text" disabled={busy} onClick={() => void edit(() => retractIssue(room,item.id),'已撤刊')}>确认撤刊</button></div>
                </div>}
                {item.articles.map(it => <button key={it.title} onClick={() => open(it)}>{it.title} →</button>)}
            </section>)}
        </Sheet>}
        {panel === 'review' && draft && <Sheet title="刊前审稿" close={back}>
            <p className="wp-note">以下为虚构草稿，请核对知情范围和身份。取消勾选可剔除整篇，只有确认后才会刊登。{links.length ? '可联动' + links.join('、') + '。' : '仅在本报阅读。'}</p>
            {draft.articles.map(a => <div key={a.title} className="wp-review">
                <label><input type="checkbox" checked={selected.includes(a.title)}
                    onChange={e => choose(e.target.checked ? [...selected, a.title] : selected.filter(t => t !== a.title))}/>
                    {selected.includes(a.title) ? '选入本期' : '不刊登'}</label>
                <Article item={a}/>
            </div>)}
            {failed && <p role="alert" className="wp-red">{failed}</p>}
            <div className="wp-row wp-confirm">
                <button disabled={busy} onClick={() => { setDraft(undefined); back(); }}>弃稿</button>
                <button className="wp-solid" disabled={busy || !selected.length} onClick={() => void edit(() =>
                    publishEdition({...draft, articles:draft.articles.filter(a => selected.includes(a.title))}), '本期已刊登')}>
                    <Check size={16}/>确认刊登 · {selected.length}
                </button>
            </div>
        </Sheet>}
        {detail && <Sheet title="虚构专刊" close={() => open(undefined)}><Article item={detail}/></Sheet>}
    </>;
}

export default function PressDesk() {
    const {characters,activeCharacterId} = useOS();
    const [picked,pick] = useState(activeCharacterId);
    const char = characters.find(c => c.id === picked) || characters[0];
    if (!char) return <p className="wp-note">请先添加一个角色，再开设分社。</p>;
    return <>
        <label className="wp-person"><span>分社</span><select aria-label="选择角色" value={char.id} onChange={e => pick(e.target.value)}>
            {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select><CaretDown size={16} weight="bold"/></label>
        <Desk key={char.id} id={char.id} name={char.name}/>
    </>;
}
