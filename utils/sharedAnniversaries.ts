import type {Anniversary} from '../types';
import {pactMatch,pactText,type PactContext} from './sharedTasks';
import {parseLocalDateKey,getCalendarDayDifference,getLocalDateKey} from './localDate';
export const ANNIVERSARY_CHANGED='anniversaries-changed';
export const ANNIVERSARY_KINDS={meeting:'相识与初见',relationship:'关系确认',promise:'重要承诺',reunion:'重逢',milestone:'人生节点',birthday:'生日',other:'其他重大日子'} as const;
export type AnniversaryKind=keyof typeof ANNIVERSARY_KINDS;
export function inferAnniversaryKind(title:string):AnniversaryKind|undefined{
 if(/生日|诞辰|birthday/i.test(title))return 'birthday';
 if(/表白|告白|交往|恋爱|关系确认|确认关系|在一起|订婚|结婚|领证|婚礼|anniversary|engagement|married|wedding/i.test(title))return 'relationship';
 if(/初见|相识|初次见面|第一次见面|first met/i.test(title))return 'meeting';
 if(/承诺|誓言|约定终身|promise|vow/i.test(title))return 'promise';
 if(/重逢|团聚|reunion|reunited/i.test(title))return 'reunion';
 if(/毕业|录取|入学|入职|升职|面试|出院|康复|搬家|迁居|graduat|promotion/i.test(title))return 'milestone';
}
export function validateAutomaticAnniversary(title:string,date:string,kind?:string,reason?:string):{title:string;date:string;category:AnniversaryKind;note:string}|null{
 title=title.trim();date=date.trim();
 if(!title||title.length>100||!parseLocalDateKey(date))return null;
 const inferred=inferAnniversaryKind(title);
 // Plain routines do not become milestones by adding 'first' or 'important'.
 if(/吃饭|早餐|午餐|晚餐|喝水|喝奶茶|喝咖啡|聊天|散步|看电影|打游戏|约会|早安|晚安|打卡|breakfast|lunch|dinner|coffee|good night|chatting|daily meal|good morning/i.test(title)&&!inferred)return null;
 if(kind){if(!Object.hasOwn(ANNIVERSARY_KINDS,kind)||!reason?.trim()||reason.trim().length<6)return null;return {title,date,category:kind as AnniversaryKind,note:reason.trim().slice(0,600)};}
 // Legacy three-field actions remain supported only for recognizable major events.
 if(!inferred)return null;
 return {title,date,category:inferred,note:''};
}
export function anniversaryIdentity(title:string){return title.normalize('NFKC').toLocaleLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');}
export function anniversaryOccurrence(entry:Anniversary,today:string):string{
 if(!parseLocalDateKey(entry.date)||!parseLocalDateKey(today))return entry.date;
 if(!entry.repeatYearly||entry.date>=today)return entry.date;
 let year=Number(today.slice(0,4));
 const at=(y:number)=>{const key=y+entry.date.slice(4);return parseLocalDateKey(key)?key:y+'-02-28';};
 let next=at(year);if(next<today)next=at(++year);return next;
}
export function anniversaryDayLabel(entry:Anniversary,today:string){const elapsed=getCalendarDayDifference(entry.date,today);if(elapsed===null)return '日期待修正';if(elapsed===0)return '就在今天';if(elapsed<0)return '还有 '+(-elapsed)+' 天';return '已走过 '+elapsed+' 天';}
export function renderAnniversaryContext(entries: Anniversary[], charId: string, now=new Date(), opts: PactContext = {}) {
    const today = getLocalDateKey(now);
    const own = entries.filter(e => charId && e.charId === charId && parseLocalDateKey(e.date)).map(e => {
        const date = anniversaryOccurrence(e,today);
        const days = getCalendarDayDifference(today,date)!;
        const recent = e.createdAt ? getCalendarDayDifference(getLocalDateKey(new Date(e.createdAt)),today) : null;
        const rank = pactMatch(e.title, opts.topic) ? 4 : days === 0 ? 3
            : days >= -1 && days <= 3 ? 2 : recent === 0 || recent === 1 ? 1 : 0;
        return {e,date,rank};
    }).filter(row => !opts.relevantOnly || row.rank > 0)
        .sort((a,b) => b.rank-a.rank || b.e.date.localeCompare(a.e.date)).slice(0,2);
    if (!own.length) return '';
    return '\n[你们的纪念日，未到不当作已发生，勿重复登记]\n'
        + own.map(({e,date}) => e.date + (e.repeatYearly ? '（每年，本次' + date + '）' : '')
            + ' ' + pactText(e.title) + (e.note ? ' · ' + pactText(e.note,80) : '')).join('\n') + '\n';
}
export function notifyAnniversaryChanged(){if(typeof window!=='undefined')window.dispatchEvent(new Event(ANNIVERSARY_CHANGED));}
