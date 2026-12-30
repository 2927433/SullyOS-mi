import React, { useId } from 'react';

type Props = { className?: string; pose: 'coin' | 'book' | 'wish' | 'cafe' };

function Keepsake({ pose }: Pick<Props, 'pose'>) {
  if (pose === 'book') return <g transform="rotate(-6 88 117)">
    <rect x="54" y="95" width="67" height="47" rx="7" fill="#f29aa0"/>
    <rect x="56" y="92" width="65" height="46" rx="6" fill="#fff2d9"/>
    <path d="M60 134h57" stroke="#e7b694" strokeWidth="1.6"/>
    <rect x="54" y="90" width="67" height="41" rx="6" fill="#ffadb5"/>
    <path d="M66 91v39" stroke="#d87983"/>
    <path d="M102 132v13l5-4 5 4v-13" fill="#fbc659" strokeWidth="1.8"/>
    <path d="M92 119c-6-4-13-8-10-14 2-4 7-4 10 0 3-4 8-4 10 0 3 6-4 10-10 14Z" stroke="none" fill="#fff9eb"/>
  </g>;
  if (pose === 'cafe') return <g>
    <path d="M114 103c29-6 24 26-2 23" strokeWidth="10"/>
    <path d="M114 103c29-6 24 26-2 23" stroke="#fff5dc" strokeWidth="5"/>
    <ellipse cx="88" cy="136" rx="44" ry="7" fill="#ffe2b1"/>
    <path d="M52 101h70q-2 39-35 38-32 0-35-38Z" fill="#fff5de"/>
    <ellipse cx="87" cy="101" rx="35" ry="8.3" fill="#d78e60"/>
    <path d="M86 105q-17-4-9-7 5-2 10 1 6-3 10-1 7 3-11 7Z" stroke="none" fill="#fff3dc"/>
    <path d="M81 122q5-10 10 0c4 7-14 7-10 0m-3-4v-1m6-3v-1m6 2v-1m5 4v-1" stroke="#e0927c" strokeWidth="3" fill="#e0927c"/>
  </g>;
  if (pose === 'wish') return <g transform="rotate(9 87 115)">
    <path d="M81 88q6-11 12 0l7 13 15 2q11 2 4 10l-11 11 2 14q1 11-9 6l-14-7-14 7q-10 5-9-6l2-14-11-11q-7-8 4-10l15-2Z" fill="#ffcd64"/>
    <path d="M87 94l8 13 16 2-11 12 3 15-16-7-15 7 3-15-12-12 17-2Z" fill="#ffeb9f" stroke="none"/>
    <path d="M82 101l4-8m-18 15 8-1" stroke="#fff9df" strokeWidth="3.5"/>
    <path d="M81 116v1m12-1v1m-8 3q2 2 4 0" strokeWidth="2.6"/>
  </g>;
  return <g transform="rotate(-9 87 117)">
    <circle cx="89" cy="118" r="28" fill="#e99a41"/>
    <circle cx="86" cy="116" r="28" fill="#ffcc57"/>
    <circle cx="86" cy="116" r="21.5" fill="#ffe999" stroke="#e79b3d" strokeWidth="2"/>
    <path d="M68 99q5-5 12-6m6 0h2" stroke="#fffceb" strokeWidth="4"/>
    <path d="M77 105l9 11 9-11m-9 11v12m-9-12h18m-18 6h18" stroke="#bf752d" strokeWidth="3.6"/>
  </g>;
}

// Reuse one bicolour ragdoll across the four sections. Keep gradient IDs local
// so a guestbook or an employee sheet can open on top of another illustration.
export function SavingsKitten({className, pose}: Props) {
  const id = useId().replace(/:/g, '');
  const shade = (part:string) => 'url(#' + id + part + ')';
  return <svg className={className} data-kitten={pose} aria-hidden="true" viewBox="0 0 190 155" fill="none"
    stroke="#674645" strokeWidth="2.55" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <linearGradient id={id+'fur'} x2="0" y2="1">
        <stop stopColor="#8c7475"/><stop offset="1" stopColor="#d7bcb4"/>
      </linearGradient>
      <linearGradient id={id+'tail'} x1="0" y1="1" x2="0.6" y2="0">
        <stop stopColor="#d9c5c2"/><stop offset=".56" stopColor="#b89a99"/><stop offset="1" stopColor="#826569"/>
      </linearGradient>
      <linearGradient id={id+'iris'} x2="0" y2="1">
        <stop stopColor="#323758"/><stop offset=".52" stopColor="#5071a2"/><stop offset="1" stopColor="#9ce7fa"/>
      </linearGradient>
    </defs>
    <ellipse cx="99" cy="143" rx="77" ry="7.7" fill="#cd805e" opacity=".19" stroke="none"/>
    <path d="M124 107q15-2 16-11c4-22 25-24 36-10 7 8 7 15 4 21l-3-3q3 17-10 25l1-5c-9 14-33 20-54 14Z" fill={shade('tail')}/>
    <path d="M130 128c22-3 30-13 28-24m3-15q7 3 7 9" stroke="#f5e0da" opacity=".68" strokeWidth="4"/>
    <path d="M154 85q3-2 7-1" stroke="#dfc1bd" strokeWidth="2.5"/>
    <path d="M54 76Q30 96 45 127q8 17 40 16 46 3 51-22l-4 1q7-27-14-44Z" fill="#e3cec6"/>
    <path d="M60 87c-22 34 3 56 25 56 32 0 44-19 29-56" fill="#fffcf4" stroke="none"/>
    <path d="M14 67v11m-5.5-5.5h11M158 52v12m-6-6h12M165 57h.1M25 29v6m-3-3h6" stroke="#dd9847" strokeWidth="3"/>
    <path d="M164 39c-15-12-4-20 1-12 10-7 15 6-1 12M26 105c-18-5-12-17-4-11 5-10 14 0 4 11" fill="#ee8c95" stroke="none"/>
    <g transform={pose === 'wish' ? 'rotate(5 87 68)' : 'rotate(-5 87 68)'}>
      <path d="M35 48C31 38 31 9 39 7q7-3 30 15 9-4 16-3l-3-5q11-1 17 6l8 1q21-17 27-14c7 3 9 25 5 43l6 12-5-1q7 4 8 14l-6-2q1 9-11 16l1-4c-13 14-39 14-46 14-16 0-34-3-44-13l1 4c-8-4-13-11-13-17l-5 2q0-8 8-15l-5 1Z" fill="#fffcf7"/>
      <g stroke="none" fill={shade('fur')}>
        <path d="M36 48C33 37 33 10 39 8q7-3 29 15l11-2q5 8 1 17c-9 21-23 30-41 29q1-5-6-6l3-5-6 3Z"/>
        <path d="M138 50C142 35 139 10 134 8q-5-3-26 15l-12-2q-6 9-1 20c7 17 23 27 40 26l4-7-3-5 7 4Z"/>
      </g>
      <path d="M42 40q-3-8-2-22c1-5 14 5 20 10M132 40q3-8 1-22c-1-5-13 5-19 10" fill="#f9c5c7" stroke="#765451" strokeWidth="1.9"/>
      <path d="M41 43l2-11 5 5 2-8 7 5m76 8-3-10-4 5-2-8-7 5" fill="#fffaf1" stroke="none"/>
      <path d="M40 46q3-6 13-10m76 7q-3-5-10-6" stroke="#ead4d1" strokeWidth="3.5"/>
      <path d="M78 26q-1 10-6 13m25-13q1 9 6 14" stroke="#d6b9b5" strokeWidth="2.5"/>
      {[-1,1].map(side=><g key={side} transform={side===1?'translate(174 0) scale(-1 1)':undefined}>
        <ellipse cx="51" cy="75" rx="10.8" ry="5.7" fill="#ffbabe" stroke="none"/>
        <path d="M47 73l-1 3m6-3-1 3m6-3-1 3" stroke="#fff0eb" strokeWidth="1.7"/>
        <path d="M45 69l-16-3m14 9-16 4" stroke="#83635c" strokeWidth="1.6"/>
        <path d="M54 44q4-4 9-3" stroke="#604046" strokeWidth="2.1"/>
        <ellipse cx="62" cy="60.5" rx="10.5" ry="12" fill={shade('iris')} stroke="#533d45" strokeWidth="2"/>
        <ellipse cx="62" cy="58" rx="7.4" ry="8.9" fill="#35364f" stroke="none"/>
        <path d="M49 50q2 4 5 3 7-8 15-2" stroke="#503b42" strokeWidth="2.8"/>
        <path d="M57 68q5 4 10-1" stroke="#cbfcff" strokeWidth="1.8"/>
        <circle cx="59" cy="55" r="3.6" fill="#fff" stroke="none"/>
        <path d="M66.5 59v4m-2-2h4" stroke="#fff" strokeWidth="1.65"/>
      </g>)}
      <path d="M82 71q5 14 10 0" fill="#f8949d" strokeWidth="1.8"/>
      <path d="M80 70q2 5 7-1 4 5 7 1" strokeWidth="2"/>
      <path d="M84 65q3-2 6 0l-3 3Z" stroke="#c46e72" strokeWidth="2" fill="#f8a3aa"/>
      <path d="M34 77q5 7 14 6m75 0q8 0 14-6" stroke="#f6e3da" strokeWidth="3"/>
      <g transform="translate(126 36) rotate(18)" strokeWidth="1.9">
        <path d="M-1-3Q-20-16-16 0t16 3Q18 15 15 0t-16-3Z" fill="#ff9ca8"/>
        <path d="M-9-1l6 1m6 1 6-2" stroke="#d2697c"/>
        <circle r="4.5" fill="#ffe19b"/>
      </g>
    </g>
    <Keepsake pose={pose}/>
    {[-1,1].map(side=><g key={side} transform={side===1?'translate(174 0) scale(-1 1)':undefined}>
      <path d="M52 96c9-6 24-3 22 7-1 6-7 9-15 9-8 1-15-9-7-16Z" fill="#fffdf6"/>
      <path d="M70 100l3 1m-5 4 3 2" stroke="#b98f82" strokeWidth="1.7"/>
      <g transform="rotate(-28 57 131)">
        <ellipse cx="57" cy="131" rx="13" ry="16" fill="#fffdf6"/>
        <g fill="#ffaab2" stroke="none">
          <ellipse cx="57" cy="134" rx="6.4" ry="5.4"/>
          <ellipse cx="51" cy="126" rx="2" ry="2.7"/><ellipse cx="57" cy="124" rx="2.2" ry="2.9"/><ellipse cx="63" cy="126" rx="2" ry="2.7"/>
        </g>
      </g>
    </g>)}
    {pose === 'coin' && <g strokeWidth="1.9">
      <path d="M12 132v8c0 6 29 6 29 0v-8Z" fill="#efa141"/>
      <ellipse cx="26.5" cy="132" rx="14.5" ry="4.6" fill="#ffe18a"/>
      <path d="M12 136c2 5 27 5 29 0" strokeWidth="1.5"/>
      <path d="M149 136v5c0 6 24 6 24 0v-5Z" fill="#f3a340"/>
      <ellipse cx="161" cy="136" rx="12" ry="4" fill="#ffdf7c"/>
    </g>}
  </svg>;
}
