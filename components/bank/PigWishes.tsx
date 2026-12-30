import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, EnvelopeOpen, Heart, PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import type { CharacterProfile, SavingsGoal } from '../../types';
import { formatMoney, sumMoney } from '../../utils/format';
import { moveSavings, wishAmount, wishProgress } from '../../utils/pigReports';
import { PigSheet } from './PigKit';
import { SavingsKitten } from './SavingsKitten';
import './PigReports.css';

type Props = {
    goals: SavingsGoal[];
    characters: CharacterProfile[];
    onSave: (goals: SavingsGoal[]) => Promise<void>;
    onNote: (goal: SavingsGoal, milestone: number) => Promise<void>;
    busy?: boolean;
    currency?: string;
};

const actions = { create: '新建心愿', edit: '编辑心愿', deposit: '存入', withdraw: '取出', delete: '删除心愿' };
type Action = keyof typeof actions;
const stickers = ['🎁','✈️','🎧','🎫','🛍️','🌷','📷','🎮'];
const steps = [100, 75, 50, 25];

// Twelve hand-placed coins in a transparent jar. Leave the last coin for 100%.
export function CoinJar({ progress }: { progress: number }) {
    const slots = [
        [56, 99, -9], [35, 98, 14], [77, 98, -10], [46, 82, 9], [67, 81, -8], [32, 66, -14],
        [82, 66, 15], [56, 63, 0], [38, 49, -7], [73, 47, 13], [53, 44, 12], [56, 27, -4],
    ];
    const count = progress === 100 ? slots.length : progress ? Math.ceil(progress * (slots.length - 1) / 100) : 0;
    return <svg className="pgr-jar" aria-hidden viewBox="0 0 114 124" fill="none" stroke="#965c4a"
        strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round">
        <ellipse cx="57" cy="114" rx="47" ry="6" fill="#d37d5840" stroke="none"/>
        <path d="M29 21h56v9c0 3 3 5 6 6 8 4 9 10 9 23v36q0 19-17 19H31q-17 0-17-19V59c0-13 1-19 9-23 3-1 6-3 6-6Z" fill="#fffdf6"/>
        <path d="M16 93q10 12 41 12t41-12q0 19-16 19H32q-16 0-16-19Z" fill="#f9e6d4" stroke="none"/>
        {slots.slice(0,count).map(([x,y,angle]) => <g key={x + '-' + y} transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ')'}
            strokeWidth="1.5" stroke="#b36e37">
            <circle cy="1" r="10.8" fill="#eea13e"/><circle r="10.5" fill="#ffda76"/>
            <circle r="7.3" stroke="#e99c4a"/><path d="M0-4 1.4-1.4 4-.7 2 1.2 2.3 4 0 2.8-2.3 4-2 1.2-4-.7-1.4-1.4Z" stroke="none" fill="#e59d44"/>
            <path d="M-7-5q1-2 4-3" stroke="#fff6cd"/>
        </g>)}
        <path d="M23 50q-2 10-1 17m0 7v2m69 7v8" stroke="#fff" opacity=".95" strokeWidth="5"/>
        <path d="M23 15q0-6 5-6h57q6 0 6 6v6q0 4-5 4H28q-5 0-5-4Z" fill="#ffb3ad"/>
        <path d="M32 13v7m8-7v7m8-7v7m8-7v7m8-7v7m8-7v7m8-7v7" stroke="#e28582"/>
        <path d="M28 30q22 5 56 0" stroke="#d78377"/>
        <path d="M70 31q-14-12-13-1c0 7 5 8 13 3q10 9 14 2t-2-8q-5-1-12 4Z" fill="#f7a0a5"/>
        <circle cx="70" cy="32" r="4.2" fill="#ffc9bf"/>
        <path d="M7 27v8m-4-4h8m94 57v9m-4-4.5h8M101 9v11m-5.5-5.5h11" stroke="#e6a648"/>
    </svg>;
}

export function PigWishes({ goals, characters, onSave, onNote, busy, currency = '¥' }: Props) {
    const [panel, setPanel] = useState<{ action: Action; id?: string }>();
    const [name, setName] = useState('');
    const [sticker, setSticker] = useState(stickers[0]);
    const [amount, setAmount] = useState('');
    const [companion, setCompanion] = useState('');
    const [pending, setPending] = useState('');
    const [error, setError] = useState('');
    const lock = useRef(false);
    const locked = !!pending || busy;
    const total = sumMoney(goals.map(g => g.currentAmount));
    const goal = panel && goals.find(g => g.id === panel.id);
    const action = panel?.action;
    const editing = action === 'edit' || action === 'create';
    const money = (v: number) => currency + formatMoney(v);
    const available = goal && (action === 'withdraw' ? goal.currentAmount : goal.targetAmount - goal.currentAmount);

    function open(action: Action, item?: SavingsGoal) {
        setPanel({ action, id: item?.id });
        setName(item?.name || '');
        setAmount(item && action === 'edit' ? formatMoney(item.targetAmount) : '');
        setSticker(item?.icon || stickers[0]);
        setCompanion(characters.some(c => c.id === item?.buddyId) ? item!.buddyId! : '');
        setError('');
    }
    function close() {
        if (lock.current) return;
        setPanel(undefined);
        setError('');
    }
    async function run(id: string, work: () => Promise<void>) {
        if (lock.current || busy) return;
        lock.current = true;
        setPending(id);
        setError('');
        try { await work(); }
        catch (e) { setError(e instanceof Error ? e.message : '这次没有保存好，请再试一次'); }
        finally { setPending(''); lock.current = false; }
    }
    async function commit() {
        if (!action) return;
        if (action !== 'create' && !goal) throw new Error('这个心愿已经移除了');
        let next: SavingsGoal[];
        if (action === 'edit' || action === 'create') {
            if (!name.trim()) throw new Error('给心愿取个名字吧');
            const targetAmount = wishAmount(amount);
            const currentAmount = goal?.currentAmount ?? 0;
            if (targetAmount < currentAmount) throw new Error('目标比已经存下的钱还少，可以先取出一部分');
            const saved: SavingsGoal = { ...goal, id: goal?.id || 'goal-' + Date.now(),
                name: name.trim(), targetAmount, currentAmount, icon: sticker, isCompleted: currentAmount >= targetAmount,
                buddyId: companion || undefined };
            next = goal ? goals.map(g => g.id === goal.id ? saved : g) : [saved, ...goals];
        } else if (action === 'delete') next = goals.filter(g => g.id !== goal!.id);
        else next = goals.map(g => g.id === goal!.id ? moveSavings(g, action, amount) : g);
        await onSave(next);
        setPanel(undefined);
    }

    return <div className="pgr">
        <section className="pgr-wish-head">
            <div><span><Heart size={17} weight="fill"/> 已攒下 · {goals.length} 个心愿</span>
                <strong>{money(total)}</strong>
                <button className="pgr-primary" onClick={() => open('create')} disabled={locked}><Plus weight="bold"/>新建心愿</button>
            </div>
            <SavingsKitten pose="wish" className="pgr-wish-mascot"/>
        </section>
        {!goals.length && <div className="pgr-empty pgr-box">
            <CoinJar progress={0}/><b>第一枚金币，留给哪个心愿？</b>
            <p>攒一趟旅行，或一份给自己的礼物。</p>
        </div>}
        {!panel && error && <p role="alert" className="pgr-error">{error}</p>}
        {goals.map(g => {
            const progress = wishProgress(g);
            const buddy = characters.find(c => c.id === g.buddyId);
            const milestone = steps.find(p => p <= progress);
            const notes = buddy ? steps.flatMap(p => {
                const note = g.notes?.[p + ':' + buddy.id];
                return note?.charId === buddy.id ? [{ p, note }] : [];
            }) : [];
            const canAsk = buddy && milestone && !notes.some(entry => entry.p === milestone);
            return <section className="pgr-box pgr-wish" key={g.id}>
                <div className="pgr-head">
                    <h3>{g.icon && !g.icon.startsWith('http') ? g.icon : <Heart weight="fill"/>} {g.name}</h3>
                    <button className="pgr-circle" aria-label={'编辑心愿 · ' + g.name} disabled={locked}
                        onClick={() => open('edit', g)}><PencilSimple size={18}/></button>
                </div>
                <div className="pgr-wish-body">
                    <CoinJar progress={progress}/>
                    <div>
                        <div><strong>{money(g.currentAmount)}</strong><small> / {money(g.targetAmount)}</small></div>
                        <div className="pgr-track" role="progressbar" aria-label={g.name} aria-valuenow={progress}>
                            <i style={{width: progress + '%'}}/></div>
                        <div className="pgr-head">
                            {progress === 100 ? <b><Check weight="bold"/> 心愿达成</b> :
                                <span>还差 {money(g.targetAmount - g.currentAmount)}</span>}<b>{progress}%</b>
                        </div>
                    </div>
                </div>
                <div className="pgr-actions">
                    <button className="pgr-soft" onClick={() => open('withdraw', g)} disabled={locked || !g.currentAmount}>
                        <ArrowUp/>取出</button>
                    <button className="pgr-primary" onClick={() => open('deposit', g)} disabled={locked || progress >= 100}>
                        <ArrowDown/>存入</button>
                </div>
                {buddy && <div className="pgr-wish-buddy">
                    <div className="pgr-head"><span><EnvelopeOpen size={16}/>{buddy.name} 陪我攒</span>
                        {canAsk && <button className="pgr-pill" disabled={locked}
                            onClick={() => run(g.id, () => onNote(g, milestone!))}>
                            {pending === g.id ? '正在落笔…' : '听听 TA 的话'}</button>}
                    </div>
                    {!milestone && !notes.length && <p className="pgr-tip">攒到四分之一，就能请 TA 留言了。</p>}
                    {notes.map(({ p, note }, i) => {
                        const paper = <div className="pgr-paper">{note.text}{note.translation && <p>{note.translation}</p>}</div>;
                        return i === 0 ? <React.Fragment key={p}>{paper}</React.Fragment> :
                            <details key={p}><summary>攒到 {p}% 时的留言</summary>{paper}</details>;
                    })}
                </div>}
            </section>;
        })}
        {panel && action && <PigSheet title={actions[action]} onClose={close} footer={
            <div className="pgr">
                {error && <p className="pgr-error" role="alert">{error}</p>}
                <div className="pgr-actions">
                    {action === 'edit' && <button className="pgr-circle" aria-label="删除心愿" disabled={locked}
                        onClick={() => open('delete', goal)}><Trash/></button>}
                    {action === 'delete' && <button className="pgr-soft" onClick={close}>取消</button>}
                    <button className="pgr-primary" type="submit" form="pgr-editor" disabled={locked}>
                        {editing ? '保存心愿' : action === 'delete' ? '确认删除' : '确认' + actions[action]}
                    </button>
                </div>
            </div>}>
            <form className="pgr pgr-form" id="pgr-editor" onSubmit={e => { e.preventDefault(); void run('save', commit); }}>
                {editing ? <>
                    <div className="pgr-stickers">{stickers.map(s =>
                        <button key={s} type="button" aria-pressed={s === sticker} onClick={() => setSticker(s)}>{s}</button>)}</div>
                    <label>心愿名称<input value={name} placeholder="日本旅行基金" maxLength={40} onChange={e => setName(e.target.value)}/></label>
                    <label>陪我攒钱<select value={companion} onChange={e => setCompanion(e.target.value)}>
                        <option value="">自己攒</option>
                        {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select></label>
                    {companion && <p className="pgr-tip">每攒到四分之一，都可以点一下，请 TA 留句话。</p>}
                </> : <div className="pgr-head"><h3>{goal?.name}</h3><small>已存 {money(goal?.currentAmount || 0)}</small></div>}
                {action === 'delete' ? <p>心愿和收到的留言都会被删除，收支账本不受影响。确定删除吗？</p> :
                    <label>{editing ? '目标金额' : actions[action] + '金额'}
                        <input inputMode="decimal" placeholder={currency + ' 0.00'} value={amount} onChange={e => setAmount(e.target.value)}/>
                    </label>}
                {!editing && action !== 'delete' && available !== undefined && <>
                    <button className="pgr-soft" type="button" onClick={() => setAmount(formatMoney(available))}>
                        {action === 'deposit' ? '补齐差额 ' : '全部取出 '}{money(available)}
                    </button>
                    <p className="pgr-tip">只调整心愿罐的存款，不会重复记入收支。</p>
                </>}
            </form>
        </PigSheet>}
    </div>;
}
