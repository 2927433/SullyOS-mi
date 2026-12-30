import React, { useId } from 'react';
import { aspects, type Placement } from '../../utils/stellarChart';
import { signs } from '../../utils/stellarZodiac';

const gold = '#b48746';
const plum = '#66517d';
const rose = '#c87888';
const paper = '#fffaf1';
const ink: Record<string, string> = {
    太阳:'#a97532', 月亮:plum, 上升:'#88689c', 金星:'#b55e7c', 火星:'#b6624c',
};
const symbols: Record<string,string> = {太阳:'日', 月亮:'月', 上升:'升', 金星:'金', 火星:'火'};
const mod = (angle:number) => (angle % 360 + 360) % 360;

// The wheel runs counterclockwise. At 0°, the eastern horizon is on the left.
function xy(angle:number, radius:number) {
    const rad = angle * Math.PI / 180;
    return [-Math.cos(rad) * radius, Math.sin(rad) * radius] as const;
}
function arc(start:number, end:number, radius:number) {
    return 'M' + xy(start,radius) + ' A' + radius + ' ' + radius + ' 0 0 0 ' + xy(end,radius);
}
function sector(start:number) {
    return arc(start,start+30,139) + ' L' + xy(start+30,108) + ' A108 108 0 0 1 ' + xy(start,108) + 'Z';
}

type Marker = { point:Placement; angle:number; label:number; exact:boolean };

// Cut the circle in the widest gap, then centre each colliding group of
// labels over its actual positions. Only the labels move, never the anchors.
function markers(points:Placement[], origin:number): Marker[] {
    const sorted = points.filter(p => signs.includes(p.sign)).map(point => {
        const exact = Number.isFinite(point.longitude);
        const angle = mod((exact ? point.longitude! : 30 * signs.indexOf(point.sign) + 15) - origin);
        return {point,angle,exact,label:angle};
    }).sort((a,b)=>a.angle-b.angle);
    if (sorted.length < 2) return sorted;
    let split = 0;
    let widest = sorted[0].angle + 360 - sorted[sorted.length-1].angle;
    for (let i=1; i<sorted.length; i++) {
        const gap = sorted[i].angle - sorted[i-1].angle;
        if (gap > widest) { widest = gap; split = i; }
    }
    const ordered = [...sorted.slice(split), ...sorted.slice(0,split)];
    const offset = ordered[0].angle;
    const spacing = 18;
    const groups: {start:number; count:number; centre:number}[] = [];
    ordered.forEach((item,index)=>{
        const group = {start:index, count:1, centre:mod(item.angle-offset) - spacing*index};
        while (groups.length && groups[groups.length-1].centre > group.centre) {
            const prev = groups.pop()!;
            group.centre = (prev.centre * prev.count + group.centre * group.count) / (prev.count + group.count);
            group.count += prev.count;
            group.start = prev.start;
        }
        groups.push(group);
    });
    for (const {start,count,centre} of groups) {
        for (let i=start; i<start+count; i++) ordered[i].label = offset + centre + spacing*i;
    }
    return ordered;
}

function star(size:number) {
    return 'M0 -'+size+' Q0 0 '+size+' 0 Q0 0 0 '+size+' Q0 0 -'+size+' 0 Q0 0 0 -'+size+'Z';
}

export default function SkyWheel({points}:{points:Placement[]}) {
    const id = useId().replace(/:/g,'');
    const origin = points.find(p => p.body==='上升' && Number.isFinite(p.longitude))?.longitude ?? 0;
    const pins = markers(points,origin);
    const precise = pins.filter(m=>m.exact);
    const populated = new Set(pins.map(m=>m.point.sign));
    const caption = pins.length ? pins.map(m=>m.point.body+'在'+m.point.sign).join('，') : '黄道十二星座空盘';
    return <svg viewBox="-150 -150 300 300" width="100%" role="img" aria-label={caption}
        style={{display:'block',height:'auto',overflow:'visible',fontFamily:'"Songti SC","STSong",serif'}}>
        <defs>
            <radialGradient id={id+'sky'} cx=".42" cy=".38" r=".7">
                <stop stopColor="#fffbf4"/><stop offset="1" stopColor="#f4eaf5"/>
            </radialGradient>
            <linearGradient id={id+'metal'} x2=".85" y2="1">
                <stop stopColor={gold}/><stop offset=".45" stopColor="#e8cc96"/><stop offset="1" stopColor="#ac7647"/>
            </linearGradient>
        </defs>
        <circle r="145" fill={paper} stroke={'url(#'+id+'metal)'} strokeWidth="1.4"/>
        <circle r="142" stroke={gold} strokeOpacity=".6" strokeDasharray=".8 2.3" fill="none"/>
        <circle r="139" fill={'url(#'+id+'sky)'} stroke={gold} strokeWidth=".65"/>
        <circle r="108" fill={paper} stroke={gold} strokeWidth=".8"/>
        {signs.map((sign,i)=>{
            const edge = i * 30 - origin;
            const occupied = populated.has(sign);
            const tint = [rose,gold,plum,'#748cae'][i%4];
            const [x,y] = xy(edge+15,123);
            return <g key={sign}>
                <path d={sector(edge)} fill={tint} fillOpacity={occupied ? .19 : .035}/>
                <path d={'M'+xy(edge,98)+' L'+xy(edge,139)} stroke={gold} strokeOpacity=".7" strokeWidth=".8"/>
                <path d={star(4.5)} transform={'translate('+xy(edge,139)+')'} fill={gold}/>
                {occupied && <path d={arc(edge+1,edge+29,107)} stroke={tint} strokeWidth="2.4" fill="none"/>}
                <text x={x} y={y+4.4} textAnchor="middle" fontSize="12.5" fontWeight={occupied?700:500}
                    fill={occupied?'#563859':plum}>{sign.slice(0,-1)}</text>
            </g>;
        })}
        {Array.from({length:72},(_,i)=>i%6!==0 &&
            <path key={i} d={'M'+xy(i*5-origin,i%2?104:101)+' L'+xy(i*5-origin,108)}
                stroke={gold} strokeWidth=".7" strokeOpacity=".7"/>)}
        <circle r="96" fill={'url(#'+id+'sky)'} stroke={gold} strokeOpacity=".5" strokeWidth=".75"/>
        <circle r="56" fill={paper} stroke={plum} strokeOpacity=".34" strokeWidth=".8"/>
        <circle r="51" fill="none" stroke={gold} strokeOpacity=".6" strokeWidth=".7" strokeDasharray="1 3"/>
        {precise.length < 2 ? <g>
            <path d="M7 -24 A25 25 0 1 0 24 10 A22 22 0 0 1 7 -24Z" fill="#eed6a8" stroke={gold} strokeWidth=".9"/>
            <path d={star(12)} transform="translate(13 -9)" fill={plum}/>
            <path d={star(5)} transform="translate(30 -16)" fill={rose}/>
            <path d={star(6)} transform="translate(-29 20)" fill={gold}/>
        </g> : <g opacity=".6" fill={gold}>
            <path d={star(12)}/><path d={star(6)} transform="rotate(45)"/>
        </g>}
        {precise.flatMap((a,i)=>precise.slice(i+1).map(b=>{
            const label = aspects([a.point],[b.point])[0];
            if (!label) return null;
            const d = Math.abs(a.angle-b.angle);
            const gap = Math.min(d,360-d);
            const hard = gap>150 || (gap>75 && gap<105);
            return <path key={label} d={'M'+xy(a.angle,56)+' L'+xy(b.angle,56)}
                stroke={gap<10?gold:hard?rose:plum} strokeOpacity=".86" strokeWidth="1.35"
                strokeDasharray={gap<75 || gap>150 ? undefined : '4 2'} fill="none"><title>{label}</title></path>;
        }))}
        {pins.map(({point,angle,label,exact})=>{
            const color = ink[point.body] || plum;
            return <g key={point.body}>
                <title>{point.body+' · '+point.sign}</title>
                {exact && <>
                    <path d={'M'+xy(angle,56)+' L'+xy(label,77)+' L'+xy(angle,96)}
                        fill="none" stroke={color} strokeOpacity=".75" strokeWidth=".95"/>
                    {[56,96].map(r=><circle key={r} transform={'translate('+xy(angle,r)+')'}
                        r="2.6" fill={color} stroke={paper} strokeWidth=".85"/>)}
                </>}
                {!exact && Math.abs(mod(label-angle+180)-180) > .01 &&
                    <path d={'M'+xy(label,77)+' L'+xy(angle,91)} fill="none" stroke={color} strokeDasharray="1 2"/>}
                <g transform={'translate('+xy(label,77)+')'}>
                    <circle r="11" fill={color} stroke={paper} strokeWidth="1"/>
                    <text y="4.6" fontSize="13.5" fontWeight="600" fill={paper} textAnchor="middle">
                        {symbols[point.body] || point.body.slice(0,1)}
                    </text>
                </g>
            </g>;
        })}
    </svg>;
}
