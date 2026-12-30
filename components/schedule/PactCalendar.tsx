import React,{useMemo} from 'react';
import {CaretLeft,CaretRight,Heart} from '@phosphor-icons/react';
import type {Task,Anniversary} from '../../types';
import {changeMonth,monthGrid} from '../../utils/pactBook';
import {anniversaryOccurrence} from '../../utils/sharedAnniversaries';
import {getLocalDateKey,parseLocalDateKey} from '../../utils/localDate';

export function shortDate(date:string) {
    const d=parseLocalDateKey(date);
    return d?(d.getMonth()+1)+' 月 '+d.getDate()+' 日 · 周'+'日一二三四五六'[d.getDay()]:date;
}
export default function PactCalendar({today,day,select,tasks,entries}:{
    today:string;day:string;select:(value:string)=>void;tasks:Task[];entries:Anniversary[]
}){
    const month=day.slice(0,7);
    const {cells,dates,hearts}=useMemo(()=>{
        const cells=monthGrid(month+'-01');
        const dates=new Set(tasks.map(t=>t.deadline || (t.isCompleted && t.completedAt ? getLocalDateKey(new Date(t.completedAt)) : '')));
        const hearts=new Set(entries.map(a=>anniversaryOccurrence(a,month+'-01')));
        return {cells,dates,hearts};
    },[tasks,entries,month]);
    return <section className="tp-month tp-list">
        <div className="tp-row">
            <button aria-label="上个月" className="tp-icon" onClick={()=>select(changeMonth(day,-1))}><CaretLeft/></button>
            <label><strong>{month.slice(0,4)} 年 {Number(month.slice(5))} 月</strong>
                <input type="date" aria-label="跳至日期" value={day} onChange={e=>{if(parseLocalDateKey(e.target.value))select(e.target.value);}}/>
            </label>
            <button aria-label="下个月" className="tp-icon" onClick={()=>select(changeMonth(day,1))}><CaretRight/></button>
        </div>
        <div className="tp-days">
            {Array.from('一二三四五六日',name=><span key={name}>{name}</span>)}
            {cells.map((date,index)=>date?<button key={date} aria-pressed={date===day} aria-label={date+(dates.has(date)?' 有安排':'')+(hearts.has(date)?' 有纪念日':'')}
                className={date===today?'tp-current':''} onClick={()=>select(date)}>
                {Number(date.slice(-2))}
                <span>{dates.has(date)&&<i/>}{hearts.has(date)&&<Heart size={9} weight="fill"/>}</span>
            </button>:<span key={index}/>)}
        </div>
        <div className="tp-row"><small>● 日程与心愿　♡ 纪念日</small>
            <button className="tp-link" onClick={()=>select(today)}>回到今天</button>
        </div>
    </section>;
}
