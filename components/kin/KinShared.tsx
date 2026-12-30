import React, { useEffect, useMemo, useState } from 'react';
import {
    ArrowCounterClockwise, BookOpen, BookmarkSimple, CaretDown, ChatCircleText, EnvelopeSimple,
    EyeSlash, InstagramLogo, LinkBreak, LockSimple, LinkSimple, Sparkle,
} from '@phosphor-icons/react';
import type { KinContact, KinSocial } from '../../utils/kinCircle';
import { readKinSocial, socialKey } from '../../utils/kinSocial';
import { MOMENTS_CHANGED } from '../../utils/moments';
import { SPARK_CHANGED } from '../../utils/sparkStore';
import { PRESS_CHANGED } from '../../utils/worldPressStore';
import type { SocialEvent, SocialSource } from '../../utils/socialEvent';

export type KinConfirm = { title: string; detail: string; label: string; action: () => Promise<void> };
type Props = {
    ownerId: string;
    person: KinContact;
    confirm: (value: KinConfirm) => void;
    update: (person: KinContact) => Promise<void>;
    run: (task: () => Promise<void>) => Promise<void>;
};

const platforms = { moments: '朋友圈', ins: 'ins' };
const dateFormat = (full: boolean) => new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
    year: full ? 'numeric' : undefined,
});
const yearDate = dateFormat(true);
const shortDate = dateFormat(false);
const actions = { like: '点赞', comment: '评论', post: '动态' };
const kinds = { plan: '约定 · 未确认发生', witness: '亲历', told: '听说', chat: '私信' };
const filters = ['全部', '互动', '收藏', '不再回想'] as const;
const empty: KinSocial = { stars: [], muted: [], cues: [] };
type Group = typeof filters[number];
type View = Awaited<ReturnType<typeof readKinSocial>>;
type Entry = { key: string; at: number; label: string; text: string; event?: SocialEvent; private?: boolean };

function timeline(person: KinContact, events: SocialEvent[], filter: Group): Entry[] {
    const social = person.social || empty;
    const muted = new Set(social.muted);
    const stars = new Set(social.stars);
    const entries: Entry[] = [];
    if (filter === '全部') {
        for (const m of person.messages) entries.push({
            key: 'message:' + m.id, at: m.at, label: '私信 · ' + (m.role === 'user' ? '我' : person.name),
            text: m.text, private: true,
        });
        for (const m of person.memories) entries.push({
            key: 'memory:' + m.id, at: m.at, label: '记忆 · ' + kinds[m.kind], text: m.text,
        });
    }
    for (const e of events) {
        if (!social[e.source]) continue;
        const key = socialKey(e);
        if (muted.has(key) !== (filter === '不再回想') || (filter === '收藏' && !stars.has(key))) continue;
        entries.push({ key, at: e.at, event: e, label: platforms[e.source] + ' · ' + actions[e.action], text: e.text });
    }
    return entries.sort((a, b) => b.at - a.at);
}

function Keepsake({ item, starred, muted, toggle }: {
    item: Entry;
    starred: boolean;
    muted: boolean;
    toggle?: (field: 'stars' | 'muted') => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const { event, text } = item;
    const date = new Date(item.at);
    const expandable = !!event || text.length > 48 || text.includes('\n');
    const Icon = event ? event.source === 'ins' ? InstagramLogo : ChatCircleText : item.private ? EnvelopeSimple : BookOpen;
    return <article className={'kin-keepsake' + (event ? ' kin-social' : '')}>
        <div className="kin-pin"><Icon weight="duotone"/></div>
        <div>
            <header><b>{item.label}</b>
                <time>{(date.getFullYear() === new Date().getFullYear() ? shortDate : yearDate).format(date)}</time>
            </header>
            <p className={expandable && !expanded ? 'kin-preview' : ''}>{text || '图片动态'}</p>
            {event && expanded && <div className="kin-source">
                <strong>{platforms[event.source]} · 可见互动</strong>
                {event.lines.length ? event.lines.map((line, i) => <p key={i}>{line}</p>) : <p>暂无可见评论</p>}
            </div>}
            <footer>
                {expandable &&
                    <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                        {expanded ? '收起' : event ? '查看来源' : '展开'}<CaretDown/>
                    </button>}
                {event && toggle && <>
                    {!muted && <button aria-pressed={starred} onClick={() => toggle('stars')}>
                        <BookmarkSimple weight={starred ? 'fill' : 'regular'}/>{starred ? '取消收藏' : '收藏'}
                    </button>}
                    <button onClick={() => toggle('muted')}>{muted ? <ArrowCounterClockwise/> : <EyeSlash/>}
                        {muted ? '恢复回想' : '不再回想'}
                    </button>
                </>}
            </footer>
        </div>
    </article>;
}

// The parent keys this view by owner, contact, and both confirmed platform IDs.
// A pending read belongs to exactly that view. No candidate change previews a post.
export function KinShared({ ownerId, person, confirm, update, run }: Props) {
    const [data, setData] = useState<View>();
    const [failed, setFailed] = useState(false);
    const [retry, setRetry] = useState(0);
    const [filter, setFilter] = useState<Group>('全部');
    const [size, setSize] = useState(24);
    const social = person.social || empty;
    const archived = !!person.promotedId;
    const entries = useMemo(() => timeline(person, data?.events || [], filter), [person, data, filter]);

    useEffect(() => {
        if (archived) return;
        let generation = 0;
        function refresh() {
            const version = ++generation;
            setData(undefined);
            setFailed(false);
            readKinSocial(ownerId, person).then(result => {
                if (version === generation) setData(result);
            }, () => { if (version === generation) setFailed(true); });
        }
        refresh();
        const events = [MOMENTS_CHANGED, SPARK_CHANGED, PRESS_CHANGED];
        for (const event of events) window.addEventListener(event, refresh);
        return () => {
            generation++;
            for (const event of events) window.removeEventListener(event, refresh);
        };
    }, [ownerId, person.id, archived, social.moments, social.ins, retry]);

    function choose(source: SocialSource, id?: string) {
        const before = social[source];
        if (id === before || archived) return;
        const title = platforms[source];
        const selected = data?.[source].find(p => p.id === id);
        if (id && !selected) return;
        const remove = !id;
        const old = data?.[source].find(p => p.id === before)?.name || '原好友';
        const verb = remove ? '解除关联' : before ? '更换关联' : '关联';
        const detail = remove
            ? '解除后将停止读取「' + old + '」的' + title + '互动。原帖和私信会保留。'
            : (before ? '将替换「' + old + '」。' : '') + '请确认「' + person.name + '」和' + title + '的「' + selected?.name
                + '」是同一个人。确认后，TA 可在私信中想起这里的可见互动。';
        const consequences = (before ? '将清除该平台的收藏和回想设置。' : '')
            + (social.cues.length ? '所有社交提示也会撤回，需重新授权。' : '');
        confirm({
            title: verb + ' · ' + title + '？',
            detail: detail + consequences,
            label: '确认' + verb,
            action: () => update({ ...person, social: {
                ...social, [source]: id, cues: [],
                stars: social.stars.filter(k => !k.startsWith(source + ':')),
                muted: social.muted.filter(k => !k.startsWith(source + ':')),
            } }),
        });
    }

    function change(key: string, field: 'stars' | 'muted') {
        const active = social[field].includes(key);
        const next = { ...social, [field]: active ? social[field].filter(k => k !== key) : [...social[field], key] };
        if (field === 'muted' && !active) next.stars = social.stars.filter(k => k !== key);
        return run(() => update({ ...person, social: next }));
    }

    return <>
        {!archived && <section className="kin-list kin-connections" aria-label="关联管理">
            {(['moments', 'ins'] as const).map(source => {
                const linked = social[source];
                const list = data?.[source] || [];
                const label = platforms[source];
                const who = list.find(friend => friend.id === linked);
                return <div className="kin-platform" key={source}>
                    <span>{source === 'moments' ? <ChatCircleText weight="duotone"/> : <InstagramLogo/>}</span>
                    <div><b>{label}</b><small>{linked ? who?.name || (data ? '原好友已不可用' : '已关联') :
                        failed ? '读取失败' : !data ? '读取名单中…' : list.length ? '未关联' : '暂无可选好友'}</small></div>
                    <label className="kin-choose">
                        <LinkSimple/>{linked ? '更换' : '选择'}
                        <select aria-label={'选择' + label + '好友'} value="" disabled={!list.length}
                            onChange={e => choose(source, e.target.value)}>
                            <option disabled value="">选择{label}好友</option>
                            {list.map(f => <option key={f.id} value={f.id} disabled={f.id === linked}>{f.name}</option>)}
                        </select>
                    </label>
                    {linked && <button aria-label={'解除' + label + '关联'} onClick={() => choose(source)}><LinkBreak/></button>}
                </div>;
            })}
        </section>}
        {failed && <button className="kin-link" onClick={() => setRetry(n => n + 1)}><ArrowCounterClockwise/>重新读取社交记录</button>}
        <p className="kin-note"><LockSimple/>{archived ? '这里仅保留升级前的私信和个人记忆。' :
            '私信原文不会公开。关闭某个平台的私聊回想，亲友私信也会停用该来源。想让 TA 记得一件小事，可在「记忆」里写社交提示。'}</p>
        {!archived && <div className="kin-filters">
            {filters.map(f => <button key={f} aria-pressed={filter === f} onClick={() => { setFilter(f); setSize(24); }}>{f}</button>)}
        </div>}
        {filter === '收藏' && <p className="kin-note">收藏后，较早的互动也能按话题回想。原帖删除或不可见时会一并隐藏。</p>}
        {filter === '不再回想' && <p className="kin-note">这里的互动不再用于亲友私信，原帖仍保留。恢复后可再次收藏。</p>}
        <section className="kin-timeline" aria-label="共同回忆时间线">
            {entries.slice(0, size).map(item => <Keepsake key={item.key} item={item}
                starred={social.stars.includes(item.key)} muted={filter === '不再回想'}
                toggle={archived ? undefined : field => change(item.key, field)}/>)}
        </section>
        {entries.length > size && <button className="kin-offer" onClick={() => setSize(n => n + 24)}>查看更早的回忆</button>}
        {!entries.length && !data && !failed && !archived && <div className="kin-empty">正在翻看回忆…</div>}
        {!entries.length && (data || archived) && <div className="kin-empty"><Sparkle size={28} weight="duotone"/>
            {filter === '收藏' ? '喜欢的互动，点一下书签就能收好。' : filter === '不再回想' ? '没有暂停回想的互动。'
                : filter === '互动' ? (social.moments || social.ins ? '还没有可见的社交互动。' : '关联好友后，可见互动会留在这里。') : '下一句问候，就是回忆的开始。'}
        </div>}
    </>;
}
