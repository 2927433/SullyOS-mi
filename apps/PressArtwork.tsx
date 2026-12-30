import React from 'react';

// A small two-colour print. No remote images, image generation or platform SDKs.
export function PressPrint({city = false}: {city?: boolean}) {
    const id = React.useId().replace(/:/g, '');
    const ink = '#163648';
    const warm = '#e5b875';
    const strokes = Array.from({length: 25}, (_,i) => i);
    const buildings = [[-9,87,29],[22,94,18],[42,84,22],[67,92,27],[94,76,14],[112,66,27],[146,84,24],[171,57,22],[196,75,14],[212,41,27],[241,78,18],[260,62,17],[281,32,25],[309,62,16],[327,81,26],[355,57,31]];
    return <svg className="wp-print" viewBox="0 0 370 142" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
            <linearGradient id={id+'sky'} x2="0%" y2="100%">
                <stop stopColor={city ? '#122d40' : '#c4d7d1'}/>
                <stop offset=".6" stopColor={city ? '#406276' : '#edd6a7'}/>
                <stop offset="1" stopColor={city ? '#b99076' : '#f4b579'}/>
            </linearGradient>
            <pattern id={id+'paper'} width="3" height="3" patternUnits="userSpaceOnUse">
                <path d="M0 0H3" stroke={city?'white':ink} strokeOpacity=".13"/>
            </pattern>
        </defs>
        <path fill={'url(#'+id+'sky)'} d="M0 0H370V142H0Z"/>
        {city ? <>
            <circle cx="251" cy="44" r="31" fill="#ffdc99"/>
            {strokes.map(i => <circle key={i} cx={(i*97+19)%370} cy={(i*43+6)%64} r={i%5===1?1:.52} fill="#ffe9c1"/>)}
            <g fill="#d4ae87" opacity=".66"><path d="M187 62h43l5-3 15-1 3-2 16-2 8 4h23l4 2h29v2H187ZM283 44h50l6-4h8l5 1h17v4H283Z"/></g>
            <path fill="#294958" d="M0 109L0 101H31V91H37V100H82V89H122V71H136V83H151V61H164V74H182V86H195V63H204V56H219V72H251V51H266V72H296V61H312V30H329V57H344V47H353V55H370V123Z"/>
            {buildings.map(([x,y,w],i) => <g key={x} transform={'translate('+x+' '+y+')'}>
                <path d={'M0 0h'+w+'V'+(124-y)+'H0Z'} fill={ink}/>
                {i%3 === 0 && <path d={'M1 1V-5h4v-6h'+(w-10)+'v6h4V1Z'} fill={ink}/>}
                {(i===9||i===12) && <path d="M8 -9L12 -28L16 -9Z" fill={ink}/>}
                <path d={'M'+(w-2)+' 0v'+(121-y)} stroke="#426275" strokeWidth="2"/>
                <g fill={warm}>{Array.from({length:Math.floor((120-y)/6)},(_,j) =>
                    <path key={j} opacity={j%3===1?.55:.9} d={'M3 '+(3+j*6)+'h2v2h-2Z'+((j+i)%3?'m5 0h2v2h-2Z':'')+(w>21?'m7 0h1.5v2h-1.5Z':'')}/>
                )}</g>
            </g>)}
            <path d="M0 121H370V142H0Z" fill="#274a5b"/>
            {strokes.map(i=><path key={i} d={'M'+(i*73%370)+' '+(124+i*31%18)+'h'+(i*11%26+5)} stroke={i%3===1?warm:'#88a8a1'} opacity=".65" strokeWidth=".8"/>)}
            <g stroke="#102c3d" fill="none">
                <path d="M-10 84Q59 119 111 57Q187 146 253 68Q300 124 385 94" strokeWidth="2"/>
                <path d="M110 105V54M116 106V62M250 113V71M256 115V65" strokeWidth="4"/>
                <path d="M0 101Q160 103 370 113" strokeWidth="5"/>
                {strokes.map(i=><path key={i} d={'M'+(118+i*5.3)+' '+(64+Math.sin(i/24*Math.PI)*38+i*.35)+'V107'} strokeWidth=".7"/>)}
            </g>
        </> : <>
            <g transform="translate(270 105)" stroke="#385a60" strokeWidth=".7" fill="none">
                <circle r="86" fill="#f5e8cb" strokeWidth="1.6"/>
                {[22,47,66,81].map(x => <ellipse key={x} rx={x} ry="86"/>)}
                {[-75,-63,-45,-24,0,24].map(y => <path key={y} d={'M'+(-Math.sqrt(86**2-y**2))+' '+y+'h'+(2*Math.sqrt(86**2-y**2))}/>)}
                <g fill="#38616a"><path d="M-64 -52l14 -10 13 -4 2 4 13 -4 10 8 -7 6 -10 1 -4 13 -11 3 -6 12 8 12 9 -1 13 8 11 11 -13 11 -6 12 -3 8 -6 -28 -11 -7 -3 -14 -17 -16 -4 -17Z"/>
                <path d="M-24 -78l15 -6 18 2 -3 10 -16 11 -7 -4ZM-1 -34l9 -11 11 2 9 -13 18 -4 13 7 10 15 9 14 -11 -1 -8 7 -11 -4 -3 12 -6 7 -8 -16 -12 4 -8 -12 -11 4Z"/>
                <path d="M-3 -18l15 -3 7 8 10 4 2 9 -7 9 -1 14 -11 12 -6 -13 1 -14 -13 -4 -6 -11Z"/></g>
            </g>
            <path d="M144 103C208 37 319 4 361 18Q377 31 326 61" stroke="#aa4935" strokeWidth="1.4" strokeDasharray="4 3" fill="none"/>
            <path d="M191 53l14 2 13-10q6-3 4 1l-12 13 -1 16 -3 2 -3 -14 -8 5 -1 5 -3 1 -2 -7 -6 -5 4 -1 6 2 7 -6 -13 -2Z" fill="#a83f34" transform="rotate(10 200 55)"/>
            <circle cx="330" cy="45" r="5" fill="#a83f34" stroke="#ffeac6" strokeWidth="2"/>
            <path fill="#284b59" d="M95 142V134H143V122H178V115H202V128H242V117H250V94H255V115H260V120H287V103H314V115H320V93H331L338 73 345 93H354V106H370V142Z"/>
            {strokes.map(i=><path key={i} d={'M'+(248+(i*7)%120)+' 125v8'} stroke="#efc687" strokeWidth=".9"/>)}
        </>}
        <defs><linearGradient id={id+'shade'}><stop stopColor={city?'#112e41':'#f5eacc'}/><stop offset=".3" stopColor={city?'#112e41':'#f5eacc'} stopOpacity=".88"/><stop offset=".65" stopColor={city?'#112e41':'#f5eacc'} stopOpacity="0"/></linearGradient></defs>
        <path fill={'url(#'+id+'shade)'} d="M0 0H370V142H0Z"/>
        <path fill={'url(#'+id+'paper)'} d="M0 0H370V142H0Z"/>
    </svg>;
}
