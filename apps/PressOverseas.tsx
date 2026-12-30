import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, CaretDown } from '@phosphor-icons/react';
import { queryPressOverseas, type OverseasItem, type OverseasQuery } from '../utils/pressOverseas';
import './PressOverseas.css';

type Site = OverseasQuery['site'];
const destinations = {
    x: { name: 'X', link: 'https://x.com/explore/tabs/trending', label: '查看趋势' },
    instagram: { name: 'Instagram', link: 'https://www.instagram.com/explore/', label: '探索热门' },
} as const;

function QueryForm({ site }: { site: Site }) {
    const active = useRef<AbortController | null>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [items, setItems] = useState<OverseasItem[]>([]);
    useEffect(() => () => {
        active.current?.abort();
        active.current = null;
    }, []);

    async function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (active.current) return;
        const form = event.currentTarget;
        const data = new FormData(form);
        const value = (field: string) => String(data.get(field) ?? '');
        const query: OverseasQuery = site === 'x'
            ? { site, endpoint: value('endpoint'), passphrase: value('passphrase') }
            : { site, accountId: value('accountId'), tag: value('tag'), token: value('token') };
        form.reset();
        setItems([]);
        setBusy(true);
        setMessage('');
        const controller = new AbortController();
        active.current = controller;
        const timer = window.setTimeout(() => controller.abort(), 18000);
        try {
            const rows = await queryPressOverseas(query, controller.signal);
            if (active.current !== controller) return;
            setItems(rows);
            if (!rows.length) setMessage('这次没有可展示的内容。');
        } catch (error) {
            if (active.current === controller) setMessage(error instanceof Error ? error.message : '查询失败，请稍后再试。');
        } finally {
            window.clearTimeout(timer);
            if (active.current === controller) {
                active.current = null;
                setBusy(false);
            }
        }
    }

    return <div className="press-abroad__panel">
        <p>{site === 'x'
            ? '需要自行部署 X 热榜服务。只填你自己的服务地址与专用口令，切勿输入 X 的 API 密钥。每次查询可能消耗 X API 额度。'
            : '按指定话题查看热门帖。需要已获公开内容权限的专业账号，查询会向 Meta 发送两次请求，消耗话题额度。'}</p>
        <form autoComplete="off" onSubmit={submit} method="post">
            <fieldset disabled={busy}>
                {site === 'x' ? <>
                    <label>自建服务地址<input type="url" name="endpoint" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://your-worker.workers.dev" required /></label>
                    <label>专用口令<input type="password" name="passphrase" autoComplete="new-password" maxLength={128} required /></label>
                </> : <>
                    <label>话题标签<input name="tag" placeholder="#摄影" maxLength={101} required /></label>
                    <label>Instagram 专业账号 ID<input name="accountId" placeholder="数字 ID" inputMode="numeric" maxLength={30} required /></label>
                    <label>Meta 访问令牌<input type="password" name="token" autoComplete="new-password" maxLength={4096} required /></label>
                </>}
                <button type="submit">{busy ? '查询中…' : site === 'x' ? '查询全球趋势' : '查看话题热门帖'}</button>
                <small>仅本次使用，提交后清空，不写入聊天或记忆。</small>
            </fieldset>
        </form>
        {message && <p role="status">{message}</p>}
        {items.length > 0 && <ol aria-label={destinations[site].name + ' 查询结果'}>
            {items.map((item, index) => <li key={index}>
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                    <span>{String(index + 1).padStart(2, '0')}</span>
                    <span>{item.title}{item.count != null && <small>{item.count.toLocaleString()} 帖</small>}</span>
                    <ArrowUpRight size={15} />
                </a>
            </li>)}
        </ol>}
    </div>;
}

export default function PressOverseas() {
    const [open, setOpen] = useState<Site | null>(null);
    return <section className="press-abroad" aria-label="国际社交平台">
        <header><strong>社交平台</strong><small>EXPLORE</small></header>
        {(['x', 'instagram'] as const).map(site => {
            const { name, label, link } = destinations[site];
            return <div key={site} className="press-abroad__row">
                <div>
                    <a href={link} target="_blank" rel="noopener noreferrer">
                        <strong>{name}</strong><span>{label}</span><ArrowUpRight size={14} />
                    </a>
                    <button type="button" aria-expanded={open === site} aria-label={name + ' 授权查询'} onClick={() => setOpen(open === site ? null : site)}>
                        授权查询<CaretDown size={12} />
                    </button>
                </div>
                {open === site && <QueryForm site={site} />}
            </div>;
        })}
    </section>;
}
