import React, { useEffect, useRef, useState } from 'react';
import {
    AddressBook, ArrowUp, BookOpen, CaretLeft, CaretRight, Check, EnvelopeSimple,
    GearSix, LockSimple, MagnifyingGlass, PaperPlaneTilt, PencilSimple, Plus,
    Trash, UserPlus, Users, Sparkle, X,
} from '@phosphor-icons/react';
import { useOS } from '../../context/OSContext';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import { AppID, type CharacterProfile } from '../../types';
import { processImage } from '../../utils/file';
import { askKin, kinApiIssue, openKinPresets } from '../../utils/kinAi';
import { mergeKinProfileDrafts, suggestKinProfiles, type KinProfileDraft } from '../../utils/kinProfileAi';
import {
    kinCandidates, kinId, promoteKin, readKinCircle, saveKinCircle,
    type KinCircle, type KinContact, type KinMemory, type KinProfile, type KinSocial,
} from '../../utils/kinCircle';
import TokenImg from '../os/TokenImg';
import { KinLetter } from './KinLetter';
import { KinShared, type KinConfirm } from './KinShared';
import './kin.css';

type Props = { owner: CharacterProfile; onClose: () => void; excerpt?: string };
type Tab = '私信' | '记忆' | '共同回忆' | '档案';
function withoutCue(person: KinContact, memoryId: string) {
    const current = person.social;
    if (!current?.cues.some(c => c.memoryId === memoryId)) return person;
    return { ...person, social: { ...current, cues: current.cues.filter(c => c.memoryId !== memoryId) } };
}
const kinds = { plan: '约定', witness: '亲历', told: '听说', chat: '私信' };
const levels = { public: '只知公开信息', close: '熟悉日常', trusted: '彼此信任' };
const blank: KinProfile = { name: '', relation: '', bio: '', known: '', knowledge: 'public', source: 'manual' };
const dateOf = (at: number) => new Date(at).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
const timeOf = (at: number) => new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
const errors = (e: unknown) => e instanceof Error ? e.message : '暂时无法操作，请重试';

function Portrait({ person }: { person: KinProfile }) {
    const tint = Array.from(person.name).reduce((total, c) => total + c.charCodeAt(0), 0) % 5;
    return <span className={'kin-avatar kin-tint-' + tint}>{person.avatar
        ? <TokenImg value={person.avatar} alt="" /> : Array.from(person.name.trim())[0] || <Users />}</span>;
}

type Overlay = '设置' | '添加亲友' | '编辑档案' | '从名单导入' | 'AI 建档' | '添加记忆' | '修改记忆' | '确认转告' | '社交提示';

export default function KinCirclePanel(props: Props) {
    return <KinPanel key={props.owner.id} {...props} env={useOS()} />;
}

type Environment = Pick<ReturnType<typeof useOS>, 'characters' | 'userProfile' | 'apiPresets' | 'addToast' |
    'registerPromotedKin' | 'setActiveCharacterId' | 'openApp'> & {
    /** Older callers can omit worldbooks. The AI draft flow simply has no mounted book context then. */
    worldbooks?: ReturnType<typeof useOS>['worldbooks'];
};

export function KinPanel({ owner, onClose, excerpt, env }: Props & { env: Environment }) {
    const { characters, userProfile, apiPresets, worldbooks = [], addToast, registerPromotedKin, setActiveCharacterId, openApp } = env;
    const [circle, setCircle] = useState<KinCircle>();
    const [failure, setFailure] = useState('');
    const [who, setWho] = useState('');
    const [tab, setTab] = useState<Tab>('私信');
    const [overlay, setOverlay] = useState<Overlay>();
    const [confirm, setConfirm] = useState<KinConfirm>();
    const [cue, setCue] = useState('');
    const [draft, setDraft] = useState('');
    const [historySize, setHistorySize] = useState(60);
    const [query, setQuery] = useState('');
    const [profile, setProfile] = useState(blank);
    const [people, setPeople] = useState<KinProfile[]>([]);
    const [aiDrafts, setAiDrafts] = useState<KinProfileDraft[]>([]);
    const [aiSelected, setAiSelected] = useState<string[]>([]);
    const [aiMode, setAiMode] = useState<'discover' | 'fill' | 'memory'>('discover');
    const [aiInputName, setAiInputName] = useState('');
    const [aiStarted, setAiStarted] = useState(false);
    const [recipients, setRecipients] = useState<string[]>([]);
    const [memo, setMemo] = useState(excerpt || '');
    const [kind, setKind] = useState<KinMemory['kind']>(excerpt ? 'plan' : 'told');
    const [editing, setEditing] = useState<KinMemory>();
    const [relay, setRelay] = useState('');
    const [offer, setOffer] = useState<{ id: string; text: string }>();
    const [api, setApi] = useState('');
    const [busy, setBusy] = useState(false);
    const [pending, setPending] = useState('');
    const lock = useRef(false);
    const controller = useRef<AbortController | null>(null);
    const scroll = useRef<HTMLDivElement>(null);
    const recording = excerpt !== undefined;
    const contacts = circle?.contacts || [];
    const current = contacts.find(c => c.id === who);
    const apiIssue = kinApiIssue(circle?.apiId || '', apiPresets);

    useEffect(() => {
        let alive = true;
        readKinCircle(owner.id).then(data => { if (alive) setCircle(data); })
            .catch(error => { if (alive) setFailure(errors(error)); });
        return () => { alive = false; controller.current?.abort(); };
    }, [owner.id]);

    useEffect(() => {
        const el = scroll.current;
        if (el) el.scrollTop = who && tab === '私信' && !overlay ? el.scrollHeight : 0;
    }, [who, tab, overlay, current?.messages.length, pending]);

    function back() {
        if (lock.current) controller.current?.abort();
        else if (confirm) setConfirm(undefined);
        else if (overlay) setOverlay(undefined);
        else if (current) { setWho(''); setDraft(''); setOffer(undefined); }
        else onClose();
    }
    useLocalBackHandler(() => { back(); return true; }, 65);

    async function run(task: () => Promise<void>) {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        try { await task(); }
        catch (error) { addToast(errors(error), 'error'); }
        finally { lock.current = false; setBusy(false); }
    }

    async function save(list: KinContact[], apiId = circle?.apiId) {
        if (!circle || circle.ownerId !== owner.id) throw new Error('请重新打开亲友圈');
        const next = await saveKinCircle({ ...circle, apiId: apiId || '', contacts: list });
        setCircle(next);
        setOverlay(undefined);
        setConfirm(undefined);
    }

    function update(person: KinContact) {
        return save(contacts.map(c => c.id === person.id ? person : c));
    }

    function openContact(c: KinContact, page: Tab) {
        setWho(c.id);
        setHistorySize(60);
        setTab(page);
        setDraft('');
        setOffer(undefined);
    }

    function settings() {
        setApi(circle?.apiId || '');
        setOverlay('设置');
    }

    function editProfile(person: KinProfile = blank) {
        setProfile(person);
        setOverlay(current ? '编辑档案' : '添加亲友');
    }

    async function saveProfile() {
        const name = profile.name.trim();
        if (!name) return;
        if (current) {
            await update({ ...current, ...profile, name });
            return;
        }
        const contact = { ...profile, name, id: kinId(), messages: [], memories: [] };
        await save([...contacts, contact]);
        if (recording) setRecipients(prev => [...prev, contact.id]);
        else openContact(contact, '私信');
    }

    async function showPeople() {
        const candidates = await kinCandidates(owner);
        setPeople(candidates.filter(p => !contacts.some(c => c.source === p.source && c.sourceId === p.sourceId)));
        setOverlay('从名单导入');
    }

    async function showAiProfiles(mode: 'discover' | 'fill' | 'memory', requestedName?: string) {
        if (!circle?.apiId || apiIssue) { settings(); return; }
        const name = requestedName?.trim();
        if (mode === 'fill' && !name) return;
        const existing = contacts.map(({ name, source, sourceId }) => ({ name, source, sourceId }));
        const drafts = await suggestKinProfiles({
            owner: { id: owner.id, name: owner.name, description: owner.description || '' },
            candidates: existing, context: [
                owner.description,
                ...((owner.mountedWorldbooks || []).map(m => worldbooks.find(book => book.id === m.id)?.content || m.content)),
                ...(mode === 'memory' ? contacts.flatMap(c => c.memories.filter(m => m.kind === 'witness' || m.kind === 'chat').map(m => c.name + '：' + m.text)) : []),
            ].filter(Boolean).join('\n'), apiId: circle.apiId, apiPresets,
            mode, targetName: name,
        });
        setAiMode(mode);
        setAiDrafts(drafts);
        setAiSelected(drafts.map(item => item.name));
        setAiStarted(true);
        setOverlay('AI 建档');
    }

    function beginAiFill() {
        setAiMode('fill');
        setAiInputName('');
        setAiDrafts([]);
        setAiSelected([]);
        setAiStarted(false);
        setOverlay('AI 建档');
    }

    async function saveAiProfiles() {
        if (!circle) return;
        const selected = aiDrafts.filter(item => aiSelected.includes(item.name));
        if (!selected.length) return;
        const next = mergeKinProfileDrafts(circle, selected);
        await save(next.contacts);
        setAiDrafts([]);
        setAiSelected([]);
    }

    function editMemory(item?: KinMemory) {
        setMemo(item?.text || '');
        setKind(item?.kind || 'told');
        setEditing(item);
        setOverlay(item ? '修改记忆' : '添加记忆');
    }

    async function record() {
        const ids = recording ? recipients : [who];
        if (!memo.trim() || !contacts.some(c => !c.promotedId && ids.includes(c.id))) return;
        await save(contacts.map(c => {
            if (!ids.includes(c.id) || c.promotedId) return c;
            const entry = { id: editing?.id || kinId(), at: editing?.at || Date.now(), text: memo.trim(), kind };
            const memories = editing ? c.memories.map(m => m.id === entry.id ? entry : m) : [...c.memories, entry];
            return { ...(editing ? withoutCue(c, editing.id) : c), memories };
        }));
        if (editing && editing.id === offer?.id) setOffer(undefined);
        if (recording) { addToast('已写入所选亲友的记忆'); onClose(); }
    }

    function offerRelay(item: KinMemory) {
        setEditing(item);
        setRelay(item.relay || (offer?.id === item.id ? offer.text : ''));
        setOverlay('确认转告');
    }

    async function share(item: KinMemory, text: string) {
        if (!current) return;
        const memories = current.memories.map(m => m.id === item.id ? { ...m, relay: text.trim() || undefined, relayedAt: text.trim() ? Date.now() : undefined } : m);
        await update({ ...current, memories });
        setOffer(undefined);
        addToast(text ? '已允许在聊天时提及这段转告' : '以后不再带入这段转告');
    }

    function confirmCue(person: KinContact, item: KinMemory, social: KinSocial) {
        const text = cue.trim();
        if (!text || person.promotedId || (!social.ins && !social.moments)) return;
        const cues = social.cues.filter(c => c.memoryId !== item.id);
        if (cues.length >= 3) return;
        setConfirm({
            title: '允许用这条社交提示？',
            detail: '「' + text + '」可供同圈的公开互动生成参考，不会直接发帖。请确保这句话可以公开。',
            label: '确认允许',
            action: async () => {
                await update({ ...person, social: { ...social, cues: [...cues, { memoryId: item.id, text }] } });
                setCue('');
                addToast('已保存社交提示');
            },
        });
    }

    async function send() {
        const text = draft.trim();
        if (!text || !current || !circle || current.promotedId || apiIssue) return;
        const request = new AbortController();
        controller.current = request;
        setPending(text);
        try {
            const answer = await askKin({ ownerId: owner.id, contactId: current.id, revision: circle.revision,
                apiPresets, userName: userProfile.name, text, signal: request.signal });
            if (request.signal.aborted) return;
            const at = Date.now();
            const memory = answer.memory || answer.relay;
            const id = kinId();
            controller.current = null;
            await update({ ...current, messages: [...current.messages,
                { id: kinId(), role: 'user', text, at }, { id: kinId(), role: 'assistant', text: answer.reply, at }],
                memories: memory ? [...current.memories, { id, at, text: memory, kind: 'chat' }] : current.memories });
            setOffer(answer.relay ? { id, text: answer.relay } : undefined);
            setDraft('');
        } catch (error) {
            if (!request.signal.aborted) throw error;
        } finally {
            controller.current = null;
            setPending('');
        }
    }

    const addButtons = <div className="kin-pair">
        <button onClick={() => editProfile()}><UserPlus />添加亲友</button>
        <button onClick={() => run(showPeople)}><AddressBook />从名单导入</button>
        <button onClick={() => run(() => showAiProfiles('discover'))}><Sparkle />AI 智能发现</button>
        <button onClick={beginAiFill}><Sparkle />AI 补全档案</button>
        <button onClick={() => run(() => showAiProfiles('memory'))}><Sparkle />根据回忆补充关系</button>
    </div>;

    function directory() {
        const visible = contacts.filter(c => (c.name + ' ' + c.relation).toLowerCase().includes(query.toLowerCase().trim()));
        return <>
            <section className="kin-cover">
                <div><small>INNER CIRCLE</small><h2>{owner.name}</h2>
                    <p>{contacts.length} 位亲友　·　{contacts.reduce((sum, c) => sum + c.memories.length, 0)} 条回忆</p></div>
                <KinLetter />
            </section>
            {addButtons}
            <div className="kin-heading"><h3>亲友名册</h3><span><LockSimple /> 仅此圈可见</span></div>
            {contacts.length > 6 && <label className="kin-search"><MagnifyingGlass /><input type="search" value={query}
                placeholder="搜索姓名或关系" onChange={e => setQuery(e.target.value)} /></label>}
            <div className="kin-list">
                {visible.map(person => <div className="kin-row" key={person.id}>
                    <button className="kin-person" onClick={() => openContact(person, '私信')}>
                        <Portrait person={person} />
                        <span><b>{person.name}</b><small>{person.promotedId ? '已升级为正式角色' : person.relation || levels[person.knowledge]}</small></span>
                    </button>
                    <button className="kin-book" onClick={() => openContact(person, '记忆')} aria-label={person.name + '的记忆'}>
                        <BookOpen weight="duotone" />{person.memories.length}</button>
                </div>)}
                {!visible.length && <div className="kin-empty"><AddressBook size={32} />
                    {contacts.length ? '没有找到这位亲友' : '把偶尔想聊两句的人，收进这本名册。'}</div>}
            </div>
            <p className="kin-note"><LockSimple />私信由你发起。转告只给 {owner.name}，社交提示另需确认。</p>
        </>;
    }
    function chat(person: KinContact) {
        const suggested = person.memories.find(m => m.id === offer?.id);
        return <>
            <div className="kin-privacy"><LockSimple size={14} />仅你和{person.name}可见</div>
            {!person.messages.length && !pending && <div className="kin-empty"><Portrait person={person}/>
                <b>{person.name}</b><p>{person.relation || '从一句问候开始吧。'}</p></div>}
            {person.messages.length > historySize && <button className="kin-offer" onClick={() => setHistorySize(n => n + 60)}>查看更早的私信</button>}
            {person.messages.slice(-historySize).map((m, i, page) => <React.Fragment key={m.id}>
                {(!i || m.at - page[i - 1].at > 600000) && <div className="kin-time">{dateOf(m.at)}　{timeOf(m.at)}</div>}
                <div className={'kin-msg ' + m.role}>
                    {m.role === 'assistant' && <Portrait person={person}/>}<p>{m.text}</p>
                </div>
            </React.Fragment>)}
            {pending && <><div className="kin-msg user"><p>{pending}</p></div>
                <div className="kin-msg assistant"><Portrait person={person}/><p>正在输入…</p></div></>}
            {!person.promotedId && suggested && !pending && <button className="kin-offer" onClick={() => offerRelay(suggested)}>
                <EnvelopeSimple weight="duotone"/>TA 想帮你捎句话，先看看 <CaretRight/></button>}
        </>;
    }

    function composer(person: KinContact) {
        const id = person.promotedId;
        if (id) return <button className="kin-primary" disabled={!characters.some(c => c.id === id)} onClick={() => {
            onClose(); setActiveCharacterId(id); openApp(AppID.Chat);
        }}>{characters.some(c => c.id === id) ? '去正式聊天' : '正式角色已移除 · 仅可回看'}</button>;
        if (apiIssue) return <button className="kin-primary" onClick={settings}>设置独立 API 后私信<CaretRight/></button>;
        return <div className="kin-compose">
            <textarea rows={1} value={draft} readOnly={busy} maxLength={4000} placeholder={'写给' + person.name + '…'}
                onChange={e => setDraft(e.target.value)} />
            {pending ? <button aria-label="取消发送" onClick={() => controller.current?.abort()}><X/></button> :
                <button aria-label="发送私信" disabled={busy || !draft.trim()} onClick={() => run(send)}><ArrowUp weight="bold"/></button>}
        </div>;
    }

    function cueActions(person: KinContact, memory: KinMemory) {
        const social = person.social;
        if (person.promotedId || !social || (!social.moments && !social.ins)) return null;
        const saved = social.cues.find(c => c.memoryId === memory.id);
        return <div className="kin-cue">
            {saved && <blockquote>社交提示 · 已允许<br/>{saved.text}</blockquote>}
            <div>
                <button disabled={!saved && social.cues.length >= 3} onClick={() => {
                    setEditing(memory);
                    setCue(saved?.text || '');
                    setOverlay('社交提示');
                }}><Sparkle weight="duotone"/>{saved ? '修改社交提示' : social.cues.length >= 3 ? '社交提示已满' : '社交提示'}</button>
                {saved && <button onClick={() => setConfirm({
                    title: '撤回社交提示？', detail: '今后不再向社交场景提供这句话。原有互动和记忆保留。',
                    label: '确认撤回', action: () => update(withoutCue(person, memory.id)),
                })}>撤回提示</button>}
            </div>
        </div>;
    }

    function notebook(person: KinContact) {
        return <>
            <div className="kin-heading"><h3>TA 记得的事</h3>
                {!person.promotedId && <button onClick={() => editMemory()}><Plus/>写一条</button>}</div>
            {person.promotedId && <p className="kin-note">升级时的回忆已复制到正式角色，这里保留原件供回看。</p>}
            {!person.memories.length && <div className="kin-empty"><BookOpen size={32}/>下次见面，想让 TA 记住什么？</div>}
            {person.memories.slice().reverse().map(m => <article key={m.id} className="kin-paper">
                <header><span className={'kin-tag kin-' + m.kind}>{kinds[m.kind]}</span><small>{dateOf(m.at)}</small>
                    {!person.promotedId && <>
                        <button aria-label="编辑记忆" onClick={() => editMemory(m)}><PencilSimple /></button>
                        <button aria-label="删除记忆" onClick={() => setConfirm({
                            title: '删除这条记忆？', detail: '同时撤回关联转告和社交提示。私信原文仍在，可从档案清空。', label: '删除记忆',
                            action: () => update({ ...withoutCue(person, m.id), memories: person.memories.filter(item => item.id !== m.id) }),
                        })}><Trash/></button>
                    </>}
                </header>
                <p>{m.text}</p>
                {m.relay && <blockquote>已转告给 {owner.name}<br/>{m.relay}</blockquote>}
                <footer>{m.kind === 'plan' ? '尚未确认发生' : m.relay ? '仅转告上方摘要' : '记忆原文仅 TA 可见'}
                    {m.relay ? <button onClick={() => setConfirm({ title: '撤回转告？',
                        detail: '今后不再主动带入这句话，已经说过的话和已形成的记忆会保留。', label: '确认撤回',
                        action: () => share(m, '') })}>撤回转告</button>
                        : !person.promotedId && <button onClick={() => offerRelay(m)}><PaperPlaneTilt/>转告</button>}
                </footer>
                {cueActions(person, m)}
            </article>)}
            {!person.promotedId && !person.social?.ins && !person.social?.moments &&
                <button className="kin-link" onClick={() => setTab('共同回忆')}><Sparkle/>关联社交好友后可写社交提示<CaretRight/></button>}
            <p className="kin-note">私信里值得记住的事会随回复记在这里。长按和 {owner.name} 的聊天文字，也可以手动选谁知道。</p>
        </>;
    }

    function dossier(person: KinContact) {
        return <>
            <section className="kin-card kin-id">
                <Portrait person={person}/><h2>{person.name}</h2><p>{person.relation}</p>
                <span className="kin-tag">{levels[person.knowledge]}</span>
                <h4>人物小传</h4><p>{person.bio || '还没写小传'}</p>
                <h4>明确知道的事</h4><p>{person.known || '没有补充知情内容'}</p>
                {!person.promotedId && <button className="kin-primary" onClick={() => editProfile(person)}>编辑档案</button>}
            </section>
            {!person.promotedId && <>
                <button className="kin-link" onClick={() => setConfirm({
                    title: '升级为正式角色？', label: '确认升级',
                    detail: '将 TA 的档案和个人记忆复制到新角色，不带私信原文。即使已有同名角色，也会另建一位。此处转为只读，解除社交关联并清空提示。两边的记忆各自独立。',
                    action: async () => {
                        if (!circle) return;
                        const result = await promoteKin(owner.id, person.id, circle.revision);
                        registerPromotedKin(result.character);
                        setCircle(result.circle);
                        setOffer(undefined);
                        setTab('私信');
                        setConfirm(undefined);
                    },
                })}><UserPlus/>升级为正式角色<CaretRight/></button>
                {!!person.messages.length && <button className="kin-link" onClick={() => setConfirm({
                    title: '清空私信？', detail: '私信原文会永久删除，记忆和确认过的转告保留。', label: '清空私信',
                    action: () => update({ ...person, messages: [] }),
                })}><Trash/>清空私信</button>}
            </>}
            <button className="kin-link kin-danger" onClick={() => setConfirm({
                title: '移除' + person.name + '？', label: '移除亲友',
                detail: '永久删除本圈里的私信、记忆、转告和社交关联。不会删除正式角色、原通讯录或已经发出的消息。',
                action: async () => { await save(contacts.filter(c => c.id !== person.id)); setWho(''); setDraft(''); setOffer(undefined); },
            })}><Trash/>从亲友圈移除</button>
        </>;
    }

    function profileFields() {
        return <div className="kin-form">
            <label className="kin-photo"><Portrait person={profile}/>更换头像
                <input hidden type="file" accept="image/*" onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) run(async () => {
                        const avatar = await processImage(file, { maxWidth: 240, quality: .8, forceJpeg: true });
                        setProfile(prev => ({ ...prev, avatar }));
                    });
                }}/>
            </label>
            <label>姓名<input placeholder="TA 怎么称呼？" maxLength={100} value={profile.name}
                onChange={e => setProfile({ ...profile, name: e.target.value })}/></label>
            <label>关系<input placeholder="比如，提姆家的管家" maxLength={300} value={profile.relation}
                onChange={e => setProfile({ ...profile, relation: e.target.value })}/></label>
            <label>人物小传<textarea placeholder="性格、说话方式、生活背景…" rows={3} maxLength={8000} value={profile.bio}
                onChange={e => setProfile({ ...profile, bio: e.target.value })}/></label>
            <label>熟悉程度<select value={profile.knowledge}
                onChange={e => setProfile({ ...profile, knowledge: e.target.value as KinProfile['knowledge'] })}>
                {Object.entries(levels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label>明确知道的事<textarea placeholder="只填写可以让这位亲友知道的内容" rows={3} maxLength={8000}
                value={profile.known} onChange={e => setProfile({ ...profile, known: e.target.value })}/></label>
            <p className="kin-note">以上资料会用于 TA 的私信。信任不会自动解锁秘密身份。不要在任何栏填写 TA 不该知道的事。</p>
        </div>;
    }

    function memoryFields() {
        return <div className="kin-form">
            {recording && <>
                <div className="kin-heading"><h3>{owner.name} 的亲友</h3><span>可多选</span></div>
                <div className="kin-list">
                    {contacts.filter(c => !c.promotedId).map(c => <label className="kin-check" key={c.id}>
                        <Portrait person={c}/>{c.name}
                        <input type="checkbox" checked={recipients.includes(c.id)} onChange={e => setRecipients(e.target.checked ?
                            [...recipients, c.id] : recipients.filter(id => id !== c.id))}/>
                    </label>)}
                </div>
                {addButtons}
            </>}
            <label>TA 怎么知道的
                <select value={kind} onChange={e => setKind(e.target.value as KinMemory['kind'])}>
                    <option value="plan">约定 · 还没确认发生</option><option value="witness">亲历 · TA 在场</option>
                    <option value="told">听说 · 有人告诉 TA</option>{editing?.kind === 'chat' && <option value="chat">私信</option>}
                </select>
            </label>
            <label>记住这件事<textarea value={memo} maxLength={64000} rows={5}
                placeholder="写清楚谁在场、谁说了什么…" onChange={e => setMemo(e.target.value)}/></label>
            <p className="kin-note">{editing && (editing.relay || current?.social?.cues.some(c => c.memoryId === editing.id)) ?
                '修改会同时撤回关联的转告和社交提示，不影响既有互动。' :
                '请删去无关的私密内容。只有选中的亲友会记住这段文字，不会转发整段对话。'}</p>
        </div>;
    }
    function content() {
        if (!circle) return <div className="kin-empty">{failure || '正在翻开亲友名册…'}</div>;
        if (overlay === '设置') return <div className="kin-form">
            <h3>{owner.name} 的亲友圈</h3>
            <label>独立 API 方案<select value={api} onChange={e => setApi(e.target.value)}>
                <option value="">暂不开启私信</option>
                {apiPresets.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
            </select></label>
            <p className="kin-note">{api && kinApiIssue(api, apiPresets) || '只用你为这个圈选择的方案。发一条私信请求一次，记忆和想捎的话一起返回。'}</p>
            <button className="kin-link" onClick={() => { openKinPresets(owner.id); onClose(); openApp(AppID.Preset); }}>
                <BookOpen/>亲友圈预设<CaretRight/></button>
            <p className="kin-note">预设仅用于私信。可写通用语气和文风，请勿放入只有个别人知道的秘密。先保存 API 选择，再去编辑预设。</p>
            <h4>谁知道什么？</h4>
            <p className="kin-note">每位亲友只读自己的资料、记忆和近期私信。手动转告后，{owner.name} 的私聊可参考近一天的摘要，旧事按话题回想。</p>
        </div>;
        if (overlay === '从名单导入') return <>
            <p className="kin-note">只读取 {owner.name} 的 ins 好友和手机通讯录里的亲友姓名。点选后可编辑，确认才保存。</p>
            <div className="kin-list">{people.map(person =>
                <button className="kin-link" key={person.source + ':' + person.sourceId} onClick={() => editProfile(person)}>
                    <Portrait person={person}/>{person.name}<small>{person.source === 'phone' ? '通讯录' : 'ins'}</small><CaretRight/>
                </button>)}</div>
            {!people.length && <div className="kin-empty">没有可导入的新名字。<button onClick={() => editProfile()}>手动添加</button></div>}
        </>;
        if (overlay === 'AI 建档' && aiMode === 'fill' && !aiStarted) return <div className="kin-form">
            <h3>AI 补全档案</h3>
            <p className="kin-note"><LockSimple />输入一个姓名后，才会调用亲友圈独立 API。已有档案只补空白字段，新人物会先作为草稿展示。</p>
            <label>人物姓名<input autoFocus maxLength={100} value={aiInputName} placeholder="例如：阿尔弗雷德·潘尼沃斯"
                onChange={e => setAiInputName(e.target.value)} /></label>
        </div>;
        if (overlay === 'AI 建档') return <>
            <div className="kin-heading"><h3>{aiMode === 'discover' ? 'AI 智能发现' : aiMode === 'memory' ? '根据回忆补充关系' : 'AI 补全档案'}</h3><span>待确认草稿</span></div>
            <p className="kin-note"><LockSimple />本次只调用一次亲友圈独立 API。结果只在这里作为草稿展示，不会自动写入档案、记忆或世界观。</p>
            {!aiDrafts.length && <div className="kin-empty"><Sparkle size={32} />没有找到可靠的新资料。</div>}
            <div className="kin-list">{aiDrafts.map(item => <label className="kin-check" key={item.name}>
                <input type="checkbox" checked={aiSelected.includes(item.name)} onChange={e => setAiSelected(prev =>
                    e.target.checked ? [...prev, item.name] : prev.filter(name => name !== item.name))}/>
                <span><b>{item.name}</b><small>{item.relation || '关系待补充'} · {levels[item.knowledge]}</small>
                    {item.possibleDuplicate && <em>可能与已有亲友「{item.possibleDuplicate}」重复。请你决定保留为独立档案，系统不会自动合并。</em>}
                    {(item.bio || item.known) && <em>{[item.bio, item.known].filter(Boolean).join(' · ')}</em>}</span>
            </label>)}</div>
            <p className="kin-note">秘密身份、代号和重复姓名会被过滤。已有亲友的档案、私信和记忆不会被覆盖。</p>
        </>;
        if (overlay === '添加亲友' || overlay === '编辑档案') return profileFields();
        if (overlay === '社交提示' && current?.social && editing) return <div className="kin-form">
            <h3>{current.name} · {current.social.cues.length} / 3</h3>
            <p className="kin-note">只写一句能公开的小事，供同圈的{[current.social.moments && '朋友圈', current.social.ins && 'ins'].filter(Boolean).join('、')}互动参考。TA 会自行判断要不要提及。</p>
            <label>社交提示 · {cue.length} / 80
                <textarea rows={3} value={cue} maxLength={80} placeholder="比如，最近在学做柠檬蛋糕"
                    onChange={e => setCue(e.target.value)}/>
            </label>
            <p className="kin-note"><LockSimple/>请勿填写私信原文、私人称呼、秘密身份或其他隐私。原记忆不会随提示发送，转告给 {owner.name} 也需单独确认。</p>
        </div>;
        if (overlay === '确认转告' && current && editing) return <div className="kin-form">
            <div className="kin-route"><Portrait person={current}/>{current.name}<PaperPlaneTilt/>{owner.name}</div>
            <div className="kin-paper"><span className="kin-tag">{kinds[editing.kind]} · 原文仅供你核对</span><p>{editing.text}</p></div>
            <label>只让 {owner.name} 知道这段话
                <textarea rows={4} value={relay} maxLength={600} placeholder="写下可以公开的部分，不要带上私信原文…" onChange={e => setRelay(e.target.value)}/>
            </label>
            <p className="kin-note">确认后会作为转述在 TA 的私聊中按需提及。不会自动发消息。撤回不能抹去已经说过的话。</p>
        </div>;
        if (recording || overlay === '添加记忆' || overlay === '修改记忆') return memoryFields();
        if (!current) return directory();
        if (tab === '共同回忆') return <KinShared
            key={JSON.stringify([owner.id, current.id, current.social?.moments, current.social?.ins])}
            ownerId={owner.id} person={current} confirm={setConfirm} update={update} run={run}/>;
        return tab === '私信' ? chat(current) : tab === '记忆' ? notebook(current) : dossier(current);
    }

    function controls() {
        if (!circle || overlay === '从名单导入') return null;
        if (overlay === '设置') return <button className="kin-primary" disabled={!!api && !!kinApiIssue(api, apiPresets)}
            onClick={() => run(() => save(contacts, api))}>保存设置</button>;
        if (overlay === '添加亲友' || overlay === '编辑档案') return <button className="kin-primary" disabled={!profile.name.trim()}
            onClick={() => run(saveProfile)}>保存档案</button>;
        if (overlay === 'AI 建档' && aiMode === 'fill' && !aiStarted) return <button className="kin-primary" disabled={!aiInputName.trim()}
            onClick={() => run(() => showAiProfiles('fill', aiInputName))}>开始补全 · 只调用一次</button>;
        if (overlay === 'AI 建档') return <button className="kin-primary" disabled={!aiSelected.length}
            onClick={() => run(saveAiProfiles)}>确认选中的草稿并保存</button>;
        if (overlay === '社交提示' && current?.social && editing) {
            const social = current.social;
            return <button className="kin-primary" disabled={!cue.trim()} onClick={() => confirmCue(current, editing, social)}>预览社交提示</button>;
        }
        if (overlay === '确认转告' && editing) return <button className="kin-primary" disabled={!relay.trim()}
            onClick={() => run(() => share(editing, relay))}>确认转告给 {owner.name}</button>;
        if (recording || overlay === '添加记忆' || overlay === '修改记忆') return <button className="kin-primary"
            disabled={!memo.trim() || (recording && !recipients.length)} onClick={() => run(record)}>
            <Check/>{recording ? '确认写入' + (recipients.length ? ' · ' + recipients.length + ' 人' : '') : '保存记忆'}</button>;
        return current && tab === '私信' ? composer(current) : null;
    }

    const foot = controls();
    return <div className="kin-app" role="dialog" aria-label="亲友圈" aria-modal="true">
        <div className="kin-head">
            <button aria-label="返回" onClick={back}><CaretLeft size={23}/></button>
            <strong>{overlay || (recording ? '记到亲友圈' : current?.name || '亲友圈')}</strong>
            {!overlay && !recording && circle ? <button aria-label="亲友圈设置" disabled={busy || !!confirm} onClick={settings}>
                <GearSix size={23}/></button> : <span/>}
        </div>
        {current && !overlay && <nav>
            {(['私信', '记忆', '共同回忆', '档案'] as const).map(label =>
                <button key={label} aria-pressed={label === tab} disabled={busy || !!confirm} onClick={() => setTab(label)}>{label}</button>)}
        </nav>}
        <div className="kin-scroll" ref={scroll} {...((busy || confirm) && { inert: "" })}>{content()}</div>
        {foot && <div className="kin-foot" {...(((busy && !pending) || confirm) && { inert: "" })}>{foot}</div>}
        {confirm && <div className="kin-scrim">
            <section className="kin-card" role="alertdialog" aria-label={confirm.title}>
                <h3>{confirm.title}</h3><p className="kin-note">{confirm.detail}</p>
                <div className="kin-pair">
                    <button disabled={busy} onClick={() => setConfirm(undefined)}>取消</button>
                    <button disabled={busy} onClick={() => run(confirm.action)}>{confirm.label}</button>
                </div>
            </section>
        </div>}
    </div>;
}

