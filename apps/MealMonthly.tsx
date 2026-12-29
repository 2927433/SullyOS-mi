import React, { useState } from 'react';
import {
    BowlFood, CaretDown, CaretLeft, CaretRight, Coffee, ForkKnife, Heart, MoonStars,
} from '@phosphor-icons/react';
import type { CharacterProfile } from '../types';
import { useLocalDateKey } from '../hooks/useLocalDateKey';
import { resolveCharTimeZone } from '../utils/timezone';
import { mealClock, type Meal } from '../utils/meals';
import { matchMealDays, monthlyRows, shiftMealMonth, summarizeMealMonth } from '../utils/mealMonthly';
import './MealMonthly.css';

type Props = {
    entries: Meal[];
    month: string;
    owner: string;
    characters: CharacterProfile[];
    onMonth: (month: string) => void;
    onOwner: (id: string) => void;
    onOpen: (id: string) => void;
};
const names = ['一','二','三','四','五','六','七','八','九','十','十一','十二'];

function LambJournal() {
    return <svg className="food-story-lamb" aria-hidden="true" viewBox="0 0 151 126" fill="none"
        stroke="#814e34" strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round">
        <ellipse cx="76" cy="115" rx="62" ry="6" fill="#d79557" opacity=".21" stroke="none"/>
        <path d="M14 32v9m-4-4.5h8m113-23v10m-5-5h10" stroke="#d99a43"/>
        <path d="M17 52c-2-5-10-2-7 4l8 6c2-7 8-10 5-13-2-2-5 0-6 3Z" stroke="none" fill="#ef845d"/>
        <path d="M37 78C22 65 34 49 32 42c-3-9 2-18 12-19 0-8 7-13 17-10 2-9 16-9 21-3 7-5 20-2 21 9 8-1 16 4 16 13 12 3 12 17 7 23 8 11 0 21-7 23-6 12-77 15-82 0Z" fill="#fffef4"/>
        <path d="M43 37C27 32 8 44 23 51q10 4 20-5M119 41c11-3 31 10 21 15-7 3-16 0-22-7" fill="#f7bb82"/>
        <path d="M44 48c5-20 19-17 38-16 24 1 36 8 34 29-1 16-22 19-40 17-20-1-39-9-32-30Z" fill="#ffe4c4"/>
        <path d="M48 35c0 6 10 10 17 4 2 8 17 9 22 2 7 7 16 7 20 0" fill="#fffef4"/>
        <path d="M72 25c7-10 17 1 8 3" stroke="#eed4ad"/>
        <path d="M57 54q4-5 9 0m26 2q4-5 9 0" strokeWidth="3"/>
        <path d="M74 59q2 5 6 1 3 5 6 0"/>
        <path d="M52 60h4m45 3h4" stroke="#f4a288" strokeWidth="5"/>
        <path d="M26 80 28 110Q53 108 75 117Q94 111 125 111L127 79" fill="#ef9e65"/>
        <path d="M27 72Q50 69 75 81Q91 70 126 74L122 106Q94 106 75 113Q47 103 30 106Z" fill="#fffdf4"/>
        <path d="M75 82v30m14-24 18-3m-19 9 22-3m-22 8 10-2" stroke="#e5bc8f" strokeWidth="1.7"/>
        <path d="m106 73 10-1-1 12-4-3-5 5Z" stroke="none" fill="#92af77"/>
        <path d="M39 59 61 89 62 97 55 93 33 63Z" fill="#ffb644"/>
        <path d="m55 92 5-3"/>
        <path d="M33 81c-5 5 3 13 10 9 7-4 7-13-1-15-3-1-7 2-9 6Zm97 1c-3-8-13-5-14 1-1 5 5 11 11 9 5-2 6-6 3-10Z" fill="#ffe4c4"/>
    </svg>;
}

function FruitBasket({ filled }: { filled: boolean }) {
    return <svg className="food-story-fruit" aria-hidden="true" viewBox="0 0 80 68" fill="none"
        stroke="#814e34" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
        <ellipse cx="40" cy="61" rx="31" ry="4" fill="#e0a673" opacity=".26" stroke="none"/>
        <path d="M7 21v7m-3.5-3.5h7M71 10v8m-4-4h8" stroke="#eba148"/>
        <path d="M16 35C16-5 64-5 64 35" strokeWidth="6"/>
        <path d="M16 35C16-5 64-5 64 35" stroke="#f8cb84"/>
        {filled ? <>
            <circle cx="26" cy="31" r="13" fill="#ffb958"/>
            <path d="M26 18q-1-11-12-8 1 9 12 8Z" fill="#a8c575"/>
            <path d="M31 29 53 10 68 34Q46 50 31 29Z" fill="#9fbe7d"/>
            <path d="M35 26 53 10 65 30Q47 42 35 26Z" fill="#ff9382" stroke="#fff4c8" strokeWidth="2.5"/>
            <path d="m44 27 1-1m6 3v-1m6-2-1-1"/>
        </> : <path d="M40 22c-6-9-16 1 0 9 16-8 6-18 0-9Z" fill="#ee946c" stroke="none"/>}
        <path d="M12 38 18 56Q20 61 25 61H55Q60 61 62 56L68 38Z" fill="#ffcf8b"/>
        <rect x="9" y="33" width="62" height="7" rx="3.5" fill="#f5ad68"/>
        <path d="M29 48v1m22-1v1" strokeWidth="3.5"/>
        <path d="M36 50q2 4 4 0 2 4 4 0"/>
        <path d="M24 53h4m24 0h4" stroke="#ef9775" strokeWidth="3.5"/>
    </svg>;
}

export default function MealMonthly({ entries, month, owner, characters, onMonth, onOwner, onOpen }: Props) {
    const [friend, setFriend] = useState('');
    const selected = characters.find(c => c.id === (owner || friend)) || (!owner ? characters[0] : undefined);
    const tz = resolveCharTimeZone(owner ? selected : undefined);
    const thisMonth = useLocalDateKey(tz).slice(0, 7);
    const number = Number(month.slice(5));
    const now = new Date();
    const mine = monthlyRows(entries, month, '', mealClock(undefined, now));
    const theirs = selected ? monthlyRows(entries, month, selected.id, mealClock(selected, now)) : [];
    const { total, days, cups, favoriteMeal, favoriteTea, latest, fruitCount, favoriteFruit } =
        summarizeMealMonth(owner ? theirs : mine);
    const matches = matchMealDays(mine, theirs);
    const highlights = [
        {
            title: '奶茶小记', Icon: Coffee, entry: favoriteTea?.sample,
            value: cups ? cups + ' 杯' : '还没记过奶茶',
            note: favoriteTea && '最爱 ' + favoriteTea.sample.food,
        },
        {
            title: '常吃的一餐', Icon: BowlFood, entry: favoriteMeal?.sample,
            value: favoriteMeal?.sample.food || '还没记过正餐',
            note: favoriteMeal && '吃了 ' + favoriteMeal.count + ' 次',
        },
        {
            title: '最晚的一餐', Icon: MoonStars, entry: latest,
            value: latest ? (latest.time < '06:00' ? '凌晨 ' : '') + latest.time : '还没记过正餐',
            note: latest && Number(latest.date.slice(-2)) + ' 日 · ' + latest.food,
        },
    ];

    return <div className="food-story">
        <label className="meal-picker">
            <BowlFood weight="duotone" size={25}/>
            <select aria-label="查看谁的月度食记" value={owner} onChange={e => {
                const next = e.target.value;
                if (next) setFriend(next);
                const nextMonth = mealClock(characters.find(c => c.id === next)).date.slice(0, 7);
                if (month > nextMonth) onMonth(nextMonth);
                onOwner(next);
            }}>
                <option value="">我的食记</option>
                {characters.map(c => <option key={c.id} value={c.id}>{c.name} 的食记</option>)}
            </select>
            <CaretDown size={16} weight="bold"/>
        </label>

        <div className="food-story-month">
            <button aria-label="上个月" onClick={() => onMonth(shiftMealMonth(month, -1))} disabled={month <= '1000-01'}><CaretLeft size={17}/></button>
            <label>
                {month.slice(0, 4)} 年 {number} 月 <CaretDown size={12}/>
                <input type="month" aria-label="食记月份" min="1000-01" max={thisMonth} value={month} onChange={e => {
                    const next = e.target.value;
                    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(next) && next >= '1000-01' && next <= thisMonth) onMonth(next);
                }}/>
            </label>
            <button aria-label="下个月" onClick={() => onMonth(shiftMealMonth(month, 1))} disabled={month >= thisMonth}><CaretRight size={17}/></button>
        </div>

        <section className="meal-paper food-story-paper" aria-label="本月食记">
            <header>
                <div>
                    <h2>{names[number - 1]}月的食光</h2>
                    {days ? <p>记了 <b>{days}</b> 天，留下 <b>{total}</b> 笔</p> : <p>这一页还空着呢</p>}
                </div>
                <LambJournal/>
            </header>
            {total > 0 && highlights.map(({title, Icon, entry, value, note}) => {
                const line = <>
                    <Icon size={24} weight="duotone"/>
                    <span>{title}</span>
                    <span><b>{value}</b>{note && <small>{note}</small>}</span>
                    {entry && <CaretRight size={13}/>}
                </>;
                return entry
                    ? <button className="food-story-line" key={title} onClick={() => onOpen(entry.id)}>{line}</button>
                    : <div className="food-story-line" key={title}>{line}</div>;
            })}
            <footer>{!days ? '记下第一口好味道，小羊就来写食记。'
                : matches.length ? '隔着两张餐桌，也有一样的好味道。'
                : days === 1 ? '第一天的好味道，小羊收好啦。' : '小羊把这个月的味道收好啦。'}</footer>
        </section>

        <section className="meal-paper food-story-basket">
            <FruitBasket filled={fruitCount > 0}/>
            <div>
                <h3>这个月的水果篮</h3>
                {favoriteFruit ? <button onClick={() => onOpen(favoriteFruit.sample.id)}>
                    <span>吃了 {fruitCount} 次水果，最爱 <b>{favoriteFruit.sample.food}</b></span>
                    <CaretRight size={13}/>
                </button> : <p>小羊在等第一颗水果。</p>}
            </div>
        </section>

        {selected && <section className="meal-paper food-story-pair">
            <div className="meal-row">
                <h3><Heart size={19} weight="duotone"/> 同日同款</h3>
                <b>{matches.length} 次</b>
            </div>
            {owner ? <p>我和 {selected.name}</p> : <label>
                我和
                <select aria-label="对照哪位角色的餐桌" value={selected.id} onChange={e => setFriend(e.target.value)}>
                    {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <CaretDown weight="bold" size={13}/>
            </label>}
            {matches.length ? <>
                {matches.map(({mine: me, theirs: them}) => <article key={me.id}>
                    <div><small>{number} 月 {Number(me.date.slice(-2))} 日</small><b>{me.food}</b></div>
                    <div>
                        <button onClick={() => onOpen(me.id)}>我 {me.time}<CaretRight size={11}/></button>
                        <button onClick={() => onOpen(them.id)}>TA {them.time}<CaretRight size={11}/></button>
                    </div>
                </article>)}
                <small>按各自的日期，同日同款只算一次。</small>
            </> : <p className="food-story-none"><ForkKnife size={17} weight="duotone"/>这个月还没有吃到同款。</p>}
        </section>}
    </div>;
}
