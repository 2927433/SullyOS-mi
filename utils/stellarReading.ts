import { aspects, chart, zodiac, type Birth, type Placement } from './stellarChart';

export const topics = ['我们为什么会互相吸引？','谁更容易吃醋？','吵架之后，谁会先低头？','我们各自没说出口的需求','住在一起会有什么小习惯？','藏在日常里的默契'];
export const questions = [
    '我适合怎样度过一个人的周末？','我的哪一点小反差最吸引人？',
    '如果我们冷战三天，谁会先联系谁？','TA 最喜欢我身上的哪种反差？',
    '假如我突然变成小猫，TA 会怎么办？','我们适合一起旅行还是宅家？',
    '在 TA 眼里，我是什么味道的香水？','我们交换一天手机，谁会先心虚？',
    '如果互相暗恋，谁会先露馅？','TA 会给我的聊天框取什么备注？',
    '如果我们一起养一只猫，谁会更宠它？','如果末班车开走了，TA 会说什么？',
];

export function placements(b:Birth):Placement[] {
    if (!b.date) return [];
    if (b.date.length===5) {
        const sign=zodiac(b.date);
        return sign ? [{body:'太阳',sign}] : [];
    }
    try {return chart(b);} catch {return []}
}

export function formatSpot(point:Placement) {
    if (point.degree==null) return point.sign;
    const degrees=Math.floor(point.degree);
    return point.sign+' '+degrees+'°'+String(Math.floor((point.degree-degrees)*60)).padStart(2,'0')+'′';
}
export const pairAspects=(a:Placement[],b:Placement[])=>aspects(a,b).slice(0,4);

export function describeSky(me:Placement[],them?:Placement[]) {
    const list=(points:Placement[])=>points.map(p=>p.body+formatSpot(p)).join('、')||'生日未知';
    const pairs=them && pairAspects(me,them);
    return ['读者 '+list(me),them && '角色 '+list(them), pairs?.length && '读者 × 角色 '+pairs.join('、')].filter(Boolean).join('\n');
}

// Only propose an unambiguous, labelled birthday. Never persist it until the editor confirms.
export function suggestBirthday(material:string) {
    const dates=new Set<string>();
    for (const m of material.matchAll(/(?:生日|出生日期|出生于|birthday|date of birth)\s*[】」:：=为是]*\s*(?:(\d{4})[年.\/-])?(\d{1,2})[月.\/-](\d{1,2})(?:日|号)?(?!\d)/gi)) {
        const date=(m[1]?m[1]+'-':'')+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
        if (zodiac(date)) dates.add(date);
    }
    return dates.size===1 ? [...dates][0] : '';
}
