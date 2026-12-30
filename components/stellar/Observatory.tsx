import React from 'react';
import TokenImg from '../os/TokenImg';

export function Portrait({owner}:{owner?:{name:string;avatar?:string}}) {
    return <span className="st-portrait">{owner?.avatar?<TokenImg value={owner.avatar} alt=""/>:owner?.name.slice(0,1)||'✧'}</span>;
}

function Star({x,y,size=1}:{x:number;y:number;size?:number}) {
    return <path transform={'translate('+x+' '+y+')scale('+size+')'} d="M0-9Q.6-.9 6 0Q.6.8 0 9Q-.6.9-6 0Q-.6-.9 0-9" fill="currentColor"/>;
}
export function CatSky(){
    return <div className="st-cat" aria-hidden>
        <svg viewBox="0 0 200 228"><g fill="none" stroke="currentColor" strokeWidth=".8">
            <path d="M20 223V110a80 80 0 1 1 160 0v113M27 223V110a73 73 0 1 1 146 0v113" />
            <ellipse cx="103" cy="121" rx="99" ry="29" transform="rotate(-32,103,121)" strokeDasharray="3 3"/>
            <path d="M156 91q-23 9-34-14t6-34a27 27 0 1 0 28 48" fill="#fee5ac"/>
            <path d="m10 95 11-18 32-7 7-27 22-4" opacity=".8"/>
            <g fill="currentColor"><circle cx="21" cy="77" r="2"/><circle cx="53" cy="70" r="2"/><circle cx="60" cy="43" r="2"/></g>
        </g><Star x={101} y={31} size={1.25}/><Star x={21} y={97}/><Star x={160} y={40}/><Star x={86} y={54} size={.6}/><Star x={193} y={120} size={.55}/></svg>
        <img src={import.meta.env.BASE_URL+'sully/tarot/rose-cat.png'} alt=""/>
        <svg viewBox="0 0 200 228"><Star x={37} y={146} size={1.15}/><Star x={168} y={158}/><Star x={158} y={166} size={.5}/></svg>
    </div>
}

export function Orbits({me,them}:{me:{name:string;avatar?:string};them?:{name:string;avatar?:string}}){
    return <div className="st-orbits" aria-hidden>
        <svg viewBox="0 0 240 108">
            <g fill="none" stroke="currentColor" strokeWidth=".9">
                <ellipse className="st-orb-a" cx="89" cy="54" rx="74" ry="32" transform="rotate(-21,89,54)" />
                <ellipse className="st-orb-b" cx="151" cy="54" rx="74" ry="32" transform="rotate(21,151,54)" />
                <circle cx="76" cy="54" r="39" strokeDasharray="1 5"/>
                <circle cx="164" cy="54" r="39" strokeDasharray="1 5"/>
            </g>
            <Star x={120} y={54} size={1.45}/><Star x={193} y={23}/><Star x={40} y={87}/>
            <circle cx="25" cy="58" r="2.3" fill="currentColor"/><circle cx="210" cy="88" r="2" fill="currentColor"/>
        </svg>
        <Portrait owner={me}/><Portrait owner={them}/>
    </div>
}

export function Constellation({envelope=false}:{envelope?:boolean}) {
    return <svg viewBox="0 0 120 78" className="st-stamp" aria-hidden>
        <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round">
          {envelope?<g transform="rotate(-10 59 43)">
            <rect x="26" y="21" width="68" height="45" rx="5" fill="#fff8ef"/><path d="m28 23 32 24 32-24M28 64l25-22m14 0 25 22"/>
            <circle cx="60" cy="45" r="9" fill="#d28b92" stroke="#b87974"/><g color="#ffefd2"><Star x={60} y={45} size={.72}/></g>
          </g>:<g>
             <circle cx="58" cy="38" r="27" fill="#faf1fc"/>
             <ellipse cx="58" cy="38" rx="50" ry="11" transform="rotate(-22 58 38)" strokeDasharray="79 18 78 22"/>
             <path d="M46 24q6-6 16-6M35 34l1-3M36 67h44l-6-6H44ZM32 72h52"/>
             <Star x={56} y={34} size={1.4}/><Star x={69} y={45} size={.7}/>
          </g>}
        </g>
        <Star x={17} y={23} size={.9}/><Star x={104} y={55} size={.72}/><Star x={97} y={10}/>
    </svg>;
}
