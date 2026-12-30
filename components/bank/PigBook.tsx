import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowDownLeft, Basket, Cake, CalendarBlank, Car, CaretLeft, CaretRight, Coffee,
    DownloadSimple, EnvelopeOpen, EyeSlash, FilmStrip, ForkKnife, Heartbeat, House,
    Notepad, Receipt, ShoppingBag, Sparkle, Wallet, X,
} from '@phosphor-icons/react';
import type { BankFullState, BankTransaction, CharacterProfile } from '../../types';
import { useLocalDateKey } from '../../hooks/useLocalDateKey';
import { formatMoney } from '../../utils/format';
import { listPurchaseApprovals, reviewsOf } from '../../utils/purchaseApproval';
import { shareOrDownloadFile } from '../../utils/shareExport';
import { SavingsKitten } from './SavingsKitten';
import {
    dissuadedAmount, ledgerCategory, ledgerCSV, ledgerPeriod, type Period, summarizeLedger,
    transactionClock, wishProgress,
} from '../../utils/pigReports';
import './PigReports.css';

type Props = {
    transactions: BankTransaction[];
    state: BankFullState;
    characters: CharacterProfile[];
    charId: string;
    onEdit: (tx: BankTransaction) => void;
    onMonthNote: (month: string, charId: string) => Promise<void>;
    onAnalyze: (rows: BankTransaction[], period: string) => Promise<string>;
    busy?: boolean;
};

const periods: [Period, string][] = [['day', '日'], ['week', '周'], ['month', '月']];
const icons: Record<string, typeof Basket> = {
    餐饮: ForkKnife, 饮品: Coffee, 交通: Car, 购物: ShoppingBag, 娱乐: FilmStrip, 居家: House,
    健康: Heartbeat, 收入: ArrowDownLeft, 学习: Notepad, 甜品: Cake,
};
const tones = ['#ea8b95','#f4b279','#99bca4','#9dbfd0','#c3acda','#e0bb68','#9dc9b8','#d29984','#bca4a3'];

export function PigBook({ transactions, state, characters, charId, onEdit, onMonthNote, onAnalyze, busy }: Props) {
    const today = useLocalDateKey();
    const [mode, setMode] = useState<Period>('month');
    const [anchor, setAnchor] = useState('');
    const [reader, setReader] = useState(charId);
    const [skipped, setSkipped] = useState<Map<string, number> | null>();
    const [analysis, setAnalysis] = useState<{ rows: BankTransaction[]; text: string }>();
    const [pending, setPending] = useState('');
    const [error, setError] = useState<{ task: string; text: string }>();
    const [limit, setLimit] = useState(20);
    const lock = useRef(false);
    const { start, end, prev, label } = ledgerPeriod(anchor || today, mode);
    const month = start.slice(0, 7);
    const monthly = mode === 'month';
    const money = (n: number) => (state.config.currencySymbol || '¥') + formatMoney(n);
    const rows = useMemo(() => transactions.filter(tx => tx.dateStr >= start && tx.dateStr < end)
        .sort((a,b) => b.timestamp - a.timestamp), [transactions, start, end]);
    const stats = useMemo(() => summarizeLedger(rows), [rows]);
    const buddy = characters.find(c => c.id === reader) || characters[0];
    const hasVisible = buddy && stats.expenses.some(tx => !tx.hiddenFrom?.includes(buddy.id));
    const note = buddy && state.monthNotes?.[month + ':' + buddy.id];
    const locked = busy || Boolean(pending);

    // Aggregate by application month. Keep photos, prompts and reviewer comments out of the report.
    useEffect(() => {
        let active = true;
        void listPurchaseApprovals().then(list => {
            if (active) setSkipped(dissuadedAmount(list, ticket => reviewsOf(ticket).some(r => r.result?.decision === 'reject')));
        }).catch(() => { if (active) setSkipped(null); });
        return () => { active = false; };
    }, []);

    function move(next: string, view = mode) {
        setMode(view);
        setAnchor(next);
        setLimit(20);
        setError(undefined);
    }
    async function run(task: string, action: () => Promise<void>) {
        if (lock.current || busy) return;
        lock.current = true;
        setPending(task);
        setError(undefined);
        try { await action(); } catch (e) {
            setError({ task, text: e instanceof Error ? e.message : '这一页没能打开，稍后再试试吧' });
        } finally {
            lock.current = false;
            setPending('');
        }
    }
    const message = (task: string) => error?.task === task && <p className="pgr-error" role="alert">{error.text}</p>;
    const next = end > today ? '' : end;

    return <div className="pgr">
        <div className="pgr-range">
            <div className="pgr-switch">
                {periods.map(([id, text]) => <button key={id} aria-pressed={mode === id} aria-label={'按' + text + '查看'}
                    onClick={() => move('', id)}>{text}</button>)}
            </div>
            <div className="pgr-pages">
                <button aria-label="上一期" onClick={() => move(prev)}><CaretLeft/></button>
                <button disabled={!anchor} aria-label="回到本期" onClick={() => move('')}>{label}</button>
                <button aria-label="下一期" disabled={!next} onClick={() => move(next)}><CaretRight/></button>
            </div>
        </div>

        <section className="pgr-ticket">
            <div className="pgr-ticket-top">
                <div><span><Receipt size={16}/> 总支出 · {stats.expenses.length} 笔</span>
                    <strong data-long={stats.spent >= 1e7}>{money(stats.spent)}</strong>
                </div>
                <SavingsKitten pose="book" className="pgr-ticket-mascot"/>
            </div>
            <div className="pgr-ticket-bottom">
                <div>收入<b>{money(stats.income)}</b></div>
                <div>结余<b>{money(stats.net)}</b></div>
                {mode === 'day' && <div>{state.config.dailyBudget < stats.spent ? '超出预算' : '预算剩余'}
                    <b>{money(Math.abs(state.config.dailyBudget - stats.spent))}</b></div>}
            </div>
        </section>

        {monthly && <section className="pgr-box">
            <h3><Basket/> 这个月的心头好</h3>
            <div className="pgr-favorites">
                <div><Coffee/>奶茶<b>{money(stats.tea)}</b></div>
                <div><Cake/>水果捞<b>{money(stats.fruit)}</b></div>
                <div title="按申请月统计有人不建议且最终没买的小票金额"><ShoppingBag/>劝退省下
                    <b>{skipped === null ? '暂不可用' : skipped ? money(skipped.get(month) || 0) : '…'}</b>
                </div>
            </div>
            {stats.favorite && <div className="pgr-fave"><span>回购最多</span>
                <b>{stats.favorite.name}</b><span>共 {stats.favorite.count} 笔</span></div>}
            <details className="pgr-explain"><summary>这些金额怎么算？</summary>
                奶茶和水果捞按账本中的整笔金额统计。劝退按【买吗】的申请月份，汇总有人不建议且最终没买的小票原价，一张只算一次，不计入结余。
            </details>
        </section>}

        {stats.groups.length > 0 && <section className="pgr-box">
            <div className="pgr-head">
                <h3><Wallet/> 钱都去哪儿了</h3>
                <button className="pgr-pill" disabled={locked} onClick={() => run('analyze', async () => {
                    const text = await onAnalyze(stats.expenses, label);
                    if (text) setAnalysis({ rows, text });
                })}><Sparkle/>{pending === 'analyze' ? '整理中…' : '消费分析'}</button>
            </div>
            <div className="pgr-bar" aria-hidden>{stats.groups.map(({ label: name, share }, i) =>
                <i key={name} style={{ flex: share, backgroundColor: tones[i % tones.length] }}/>)}</div>
            <div className="pgr-groups">{stats.groups.map(({label: name, amount, share}, i) =>
                <div key={name}><i style={{ backgroundColor: tones[i % tones.length] }}/><span>{name}</span>
                    <b>{money(amount)}</b><small>{+(share * 100).toFixed(1)}%</small></div>)}</div>
            <p className="pgr-tip">分析仅自己看，包含偷偷花的钱。</p>
            {analysis?.rows === rows && <div className="pgr-paper">
                <button aria-label="收起分析" onClick={() => setAnalysis(undefined)}><X/></button>{analysis.text}</div>}
            {message('analyze')}
        </section>}

        {monthly && buddy && <section className="pgr-box pgr-letter">
            <div className="pgr-head">
                <h3><EnvelopeOpen/> TA 眼里的这个月</h3>
                <select aria-label="选择月末留言角色" value={buddy.id} disabled={locked} onChange={e => {
                    setReader(e.target.value); setError(undefined);
                }}>{characters.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}</select>
            </div>
            {note && note.charId === buddy.id ? <div className="pgr-paper">{note.text}
                {note.translation && <p>{note.translation}</p>}</div> :
                hasVisible ? <button className="pgr-soft" disabled={locked}
                    onClick={() => run('month', () => onMonthNote(month, buddy.id))}>
                    {pending === 'month' ? '正在落笔…' : '请 TA 写一封月末留言'}</button> :
                    <p className="pgr-tip">这个月还没有 TA 能看到的支出。</p>}
            {message('month')}
        </section>}

        {monthly && state.goals.length > 0 && <details className="pgr-box pgr-goals">
            <summary>心愿进度 · {state.goals.length} 个</summary>
            {state.goals.map(g => <div className="pgr-mini" key={g.id}><span>{g.name}</span>
                <small>已存 {money(g.currentAmount)}</small><b>{wishProgress(g)}%</b></div>)}
        </details>}

        <section className="pgr-box">
            <div className="pgr-head"><h3><CalendarBlank/> 收支明细</h3>
                <button className="pgr-pill" disabled={locked || !transactions.length} onClick={() => run('csv', async () => {
                    await shareOrDownloadFile({ content: ledgerCSV(transactions), fileName: '记账记录_' + today + '.csv',
                        mimeType: 'text/csv;charset=utf-8', shareTitle: '存钱罐 · 收支明细' });
                })}><DownloadSimple/>导出全部 CSV</button>
            </div>
            {message('csv')}
            {!rows.length && <p className="pgr-empty">这一页还是空白的。</p>}
            {rows.slice(0, limit).map(tx => {
                const name = ledgerCategory(tx), Icon = icons[name] || Receipt;
                return <button key={tx.id} className="pgr-row" onClick={() => onEdit(tx)}>
                    <span><Icon size={20}/></span>
                    <div><b>{tx.note || name}</b><small>
                        {tx.dateStr.slice(5).replace('-', '/')} · {transactionClock(tx)} · {name}
                        {!!tx.hiddenFrom?.length && <EyeSlash size={14} aria-label="偷偷花钱"/>}
                    </small></div>
                    <strong data-income={tx.kind === 'income'}>{tx.kind === 'income' ? '+' : '−'}{money(tx.amount)}</strong>
                </button>;
            })}
            {limit < rows.length && <button className="pgr-soft" onClick={() => setLimit(limit + 20)}>再看几笔</button>}
        </section>
    </div>;
}
