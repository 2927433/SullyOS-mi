import {addLocalDays, getLocalDateKey, parseLocalDateKey} from './localDate';

const two = (n: number) => String(n).padStart(2, '0');

function numberOf(s: string) {
    if (/^\d+$/.test(s)) return Number(s);
    if (/^零./.test(s)) s = s.slice(1);
    const digits = '零一二三四五六七八九';
    const [tens, unit] = s.replace(/两/g,'二').split('十');
    return unit === undefined ? digits.indexOf(tens)
        : (tens ? digits.indexOf(tens) : 1) * 10 + (unit ? digits.indexOf(unit) : 0);
}

const explicitExp = /(?:^|[^\d.])(?:(\d{4})[-\/.年])?(\d{1,2})(?:月|[-\/])(\d{1,2})(?!\d)[日号]?/;
const relExp = /大后天|后天|明天|明早|明晚|明儿|明午|今天|今早|今晚|今儿|今午|昨天|昨晚|昨早/;
const weekExp = /(下下|下|这|本|上)?(?:个)?(?:星期|礼拜|周)([一二三四五六日天1-7])/;
const clockExp = /(?:^|\D)(凌晨|清晨|上午|早上|中午|下午|傍晚|晚上|夜里|明晚|今晚|昨晚|明早|今早)?\s*(\d{1,2}|[零一二两三四五六七八九十]{1,3})(?::(\d{1,2})(?!\d)|[点时](?!心|餐|外卖|子|都|儿|也|钱)(?:(半|一刻|三刻)|(\d{1,2}|[零一二三四五六七八九十]{1,3})分?)?)/;
export function hasAmbiguousPactDate(text:string) {
    const value=text.normalize('NFKC').slice(0,2000);
    const count=(re:RegExp)=>{
        const scan=new RegExp(re.source,'g');
        if (!scan.test(value)) return 0;
        // The date and clock patterns consume a left boundary. In 三点半四点
        // the last character of the first match also serves as that boundary.
        if (re===explicitExp || re===clockExp) scan.lastIndex--;
        return scan.test(value) ? 2 : 1;
    };
    return count(explicitExp)+count(weekExp)+count(relExp)>1 || count(clockExp)>1;
}

function datePart(text: string, now: Date): string | undefined {
    const today = getLocalDateKey(now);
    const explicit = explicitExp.exec(text);
    if (explicit) {
        const key = (year:number) => year + '-' + two(+explicit[2]) + '-' + two(+explicit[3]);
        let date = key(+(explicit[1] || now.getFullYear()));
        if (!explicit[1] && date < today) date = key(now.getFullYear() + 1);
        return parseLocalDateKey(date) ? date : undefined;
    }
    const rel = relExp.exec(text);
    if (rel) {
        const offset = rel[0] === '大后天' ? 3 : ({后:2,明:1,今:0,昨:-1} as Record<string,number>)[rel[0][0]];
        return addLocalDays(today,offset);
    }
    const week = weekExp.exec(text);
    if (week) {
        const target = '一二三四五六日'.indexOf(week[2].replace('天','日'));
        const delta = (target < 0 ? Number(week[2])-1 : target) - (now.getDay()+6)%7;
        const shift = week[1] ? ({下下:2,下:1,这:0,本:0,上:-1} as Record<string,number>)[week[1]] : Number(delta<0);
        return addLocalDays(today,delta + shift*7);
    }
    return undefined;
}

function timePart(text: string): string | undefined {
    const match = clockExp.exec(text);
    if (!match) return;
    let hour = numberOf(match[2]);
    const minute = match[4] ? ({半:30,一刻:15,三刻:45} as Record<string,number>)[match[4]] : numberOf(match[3] || match[5] || '0');
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return;
    if (hour < 12 && (/下午|傍晚|晚|夜里/.test(match[1]) || (match[1] === '中午' && hour < 5))) hour += 12;
    if (hour === 12 && /凌晨|夜里|晚/.test(match[1])) hour = 0;
    return two(hour) + ':' + two(minute);
}

/** Relative words belong to the user's message date, including when saved days later. */
export function parsePactDate(text: string, now = new Date()): {date?:string;time?:string} {
    if (!Number.isFinite(now.getTime()) || hasAmbiguousPactDate(text)) return {};
    const value = text.normalize('NFKC').slice(0,2000);
    return {date:datePart(value, now),time:timePart(value)};
}
