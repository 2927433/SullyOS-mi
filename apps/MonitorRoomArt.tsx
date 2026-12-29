import React from 'react';

const cream = '#fff8e8';
const oak = '#e6ae78';
const sage = '#acbf8d';
const peach = '#eea28a';
const sky = '#cde6e5';

function Plant({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path d="M0 0q1-18 8-22M0 0q-1-12-8-15" stroke="#78865c" />
    <g stroke="#798452" fill={sage}>
      <path d="M-4-10q-11 1-11-11 12 0 11 11Z" />
      <path d="M3-14q-7-13 4-18 6 12-4 18Z" fill="#bfce99" />
      <path d="M1-6q2-12 14-10Q13-5 1-6Z" />
    </g>
    <path d="M-10 0h20L8 10q0 3-3 3H-5q-3 0-3-3Z" fill={cream} />
    <rect x="-11" y="-3" width="22" height="5" rx="2" fill="#f1cc9a" />
    <path d="M-4 7h8" stroke="#e2b58a" />
  </g>;
}

function Books({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`} strokeWidth="1.2">
    <rect width="6" height="18" rx="1" fill={sage} />
    <rect x="6" y="2" width="5" height="16" rx="1" fill={cream} />
    <rect x="12" y="1" width="5" height="17" rx="1" fill={peach} transform="rotate(-14 12 1)" />
    <path d="M2 4h2m-2 9h2m10-8 2-.5" stroke={cream} />
  </g>;
}

function Landscape({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`} strokeWidth="1.3">
    <rect width="34" height="24" rx="2" fill={cream} />
    <g stroke="none">
      <rect x="3" y="3" width="28" height="18" fill="#fce4c5" />
      <circle cx="22" cy="8" r="3.5" fill={peach} />
      <path d="M3 14q7-10 20 7H3Z" fill={sage} />
      <path d="M10 21q9-11 21-9v9Z" fill="#88a381" />
    </g>
  </g>;
}

function Living() {
  return <>
    <Landscape x={67} y={7} />
    <Plant x={24} y={60} />
    <path d="M142 35v32m-7 4q0-5 7-5t7 5Z" fill={oak} />
    <path d="M136 20h12l6 17h-24Z" fill="#ffcf81" />
    <path d="M148 37v7" />
    <ellipse cx="84" cy="77" rx="53" ry="8" fill="#fff3d9" stroke="#edcc9e" />
    <path d="M49 66h7l-1 9h-5Zm63 0h7l-1 9h-5Z" fill={oak} />
    <rect x="44" y="38" width="80" height="32" rx="10" fill={sage} />
    <path d="M84 39v15" stroke="#899b6d" />
    <rect x="54" y="43" width="18" height="16" rx="4" fill={cream} transform="rotate(12 63 51)" />
    <g transform="rotate(-11 104 51)">
      <rect x="94" y="43" width="19" height="16" rx="4" fill={peach} />
      <path d="M98 49h11m-11 4h11" stroke="#ffd5ac" />
    </g>
    <rect x="46" y="56" width="76" height="9" rx="4" fill="#c6d4a6" />
    <path d="M49 58v6h70v-6c0-10 12-10 12 0v7q0 6-6 6H43q-6 0-6-6v-7c0-10 12-10 12 0Z" fill={sage} />
  </>;
}

function Kitchen() {
  return <>
    <rect x="45" y="25" width="79" height="4" rx="1.5" fill={oak} />
    <Plant x={112} y={18} scale={0.52} />
    {[57, 70].map(x => <g key={x}>
      <rect x={x} y="13" width="10" height="12" rx="3" fill={cream} />
      <rect x={x} y="12" width="10" height="3" rx="1" fill={peach} />
      <path d={`M${x + 4} 20h2`} stroke={oak} strokeWidth="3" />
    </g>)}
    <path d="M84 29v10m6-10v7m-9 2q3-4 6 0v4h-6Zm7 0a2 3 0 1 1 4 0 2 3 0 0 1-4 0Z" fill={oak} />
    <rect x="31" y="50" width="106" height="26" rx="3" fill="#bfceac" />
    <path d="M64 52v23m39-23v23m-39-14h39" />
    <path d="M57 58v4m52-4v4m-29-6h7m-7 10h7" strokeWidth="2.5" />
    <rect x="27" y="47" width="114" height="6" rx="2" fill={oak} />
    <path d="M44 41q-3-6 4-6l3 2q6-5 9 0 5-2 7 4" fill={peach} />
    <path d="M51 36q0-6 7-5-1 6-7 5Z" fill={sage} />
    <path d="M40 40h29q-1 5-7 7H47q-6-2-7-7Z" fill={cream} />
    <path d="M103 42c-12-2-9 6 0 3m18-3c12-2 9 6 0 3" />
    <path d="M101 38h22v5q0 4-4 4h-14q-4 0-4-4Zm-1 0q12-10 24 0Z" fill={peach} />
    <path d="M110 32h4" strokeWidth="3" />
    <path d="M130 37q-3-3 0-6t0-6m5 10q-2-2 0-5" stroke={cream} strokeWidth="2.5" />
    <path d="M37 57h17v13H37Z" fill={cream} />
    <path d="M38 66h15" stroke={peach} />
  </>;
}

function Study() {
  return <>
    <Books x={53} y={7} />
    <Plant x={85} y={18.5} scale={0.47} />
    <rect x="44" y="25" width="51" height="4" rx="1.5" fill={oak} />
    <rect x="110" y="12" width="24" height="19" rx="1.5" fill={cream} transform="rotate(5 122 21)" />
    <path d="M119 11h8" stroke={peach} strokeWidth="4" />
    <path d="M116 20h12m-12 5h7" stroke="#e2bf9e" />
    <path d="M34 52h6v23h-6Zm72-1h25v24h-25Zm0 11h25" fill="#f4c992" />
    <path d="M117 57h3m-3 11h3" strokeWidth="2.4" />
    <path d="M41 48 34 35l12-8 5 7" />
    <path d="M42 38q8-15 15 0Zm-7 11q7-7 13 0Z" fill={sage} />
    <rect x="62" y="34" width="37" height="15" rx="2" fill={sky} />
    <path d="m72 43 4-4m1 5 6-6" stroke={cream} strokeWidth="2" />
    <Books x={107} y={31} />
    <rect x="28" y="49" width="109" height="5" rx="2" fill={oak} />
    <path d="m69 66-3 13m25-13 3 13" strokeWidth="3" />
    <rect x="63" y="58" width="35" height="10" rx="3" fill={oak} />
    <rect x="65" y="45" width="31" height="18" rx="7" fill={peach} />
    <path d="M73 50h15" stroke="#ffd4ae" strokeWidth="2" />
  </>;
}

function Bedroom() {
  return <>
    <circle cx="103" cy="22" r="16" fill={cream} />
    <circle cx="103" cy="22" r="13" fill="#b2b5cf" stroke="none" />
    <path d="M104 15c-6 6 0 10 4 11-13 6-14-12-4-11Z" fill="#fff1af" stroke="none" />
    <path d="M111 18v4m-2-2h4" stroke={cream} />
    <path d="M57 12h17m-8 0v15m-4-3v6m8-10v5" stroke="#deb581" />
    <path d="M65 26l2 4 4 1-3 3 1 5-4-2-4 2 1-5-3-3 4-1Z" fill="#ffd37e" transform="translate(1 -6)" />
    <rect x="22" y="54" width="22" height="19" rx="2" fill="#f7cf95" />
    <path d="M23 64h20M32 59h2m-1-5V41" />
    <path d="M23 44q8-24 20 0Z" fill="#ffd17a" />
    <path d="M48 76V38q0-6 6-6t6 6v27h65V50q0-4 5-4t5 4v26h-7v-6H55v6Z" fill={oak} />
    <rect x="53" y="51" width="77" height="14" rx="5" fill={cream} />
    <rect x="54" y="41" width="30" height="12" rx="6" fill={cream} transform="rotate(10 69 47)" />
    <path d="M75 47h39q13 0 13 14v4H75Z" fill={peach} />
    <path d="M86 47v18m10-18v18m10-18v18m10-17v17M76 53h47m-47 6h50" stroke="#ffd6b2" strokeWidth="2" />
    <rect x="69" y="46" width="12" height="20" rx="4" fill="#ffe2bf" />
    <path d="M69 68h54" stroke="#f3be8e" />
  </>;
}

function Bath() {
  return <>
    <rect width="168" height="65" fill="#e6f2e9" stroke="none" />
    <path d="M0 16h168M0 32h168M0 48h168M4 0v65M20 0v65M36 0v65M52 0v65M68 0v65M84 0v65M100 0v65M116 0v65M132 0v65M148 0v65M164 0v65" stroke={cream} />
    <path d="M64 39V22a16 16 0 1 1 32 0v17Z" fill={sky} />
    <path d="m71 26 10-10m-7 16 14-14" stroke="#f3fffb" strokeWidth="3" />
    <path d="M108 18h26" strokeWidth="3" />
    <rect x="112" y="17" width="18" height="24" rx="2" fill={peach} />
    <path d="M114 36h14M114 32h14" stroke="#ffd8bc" />
    <path d="M41 52V37q0-10 10-7l3 4" strokeWidth="3" />
    <path d="M53 66v10m61-10v10" strokeWidth="5" />
    <path d="M39 53h90q-4 19-21 19H60q-17 0-21-19Z" fill={cream} />
    <path d="M60 68h46q10 0 14-7" stroke="#e8d0ad" strokeWidth="2" />
    <path d="M47 52q3-7 9-5 8-12 17 0c2-4 12-4 11 2q14-7 18 1 9-12 17-4 6-1 8 6Z" fill="#f8fffa" stroke="#96bcb3" />
    <path d="M89 50q-7-5-1-10t9 2l5 2-7 2 1 4Z" fill="#ffd36f" />
    <circle cx="94" cy="42" r=".8" fill="#8c6147" />
    <rect x="35" y="50" width="98" height="6" rx="3" fill={cream} />
    <Plant x={145} y={62} scale={0.75} />
    <g fill="#fcffff" stroke="#a2c8bb" strokeWidth="1">
      <circle cx="28" cy="48" r="5" /><circle cx="21" cy="37" r="3" /><circle cx="30" cy="31" r="2" />
    </g>
  </>;
}

function Entrance() {
  return <>
    <rect x="60" y="8" width="45" height="62" rx="3" fill={oak} />
    <rect x="64" y="12" width="37" height="58" rx="2" fill="#f6c998" />
    <circle cx="82.5" cy="30" r="11" fill={cream} />
    <circle cx="82.5" cy="30" r="8" fill={sky} stroke="none" />
    <path d="M83 20v20m-10-10h19" stroke={cream} />
    <circle cx="94" cy="49" r="2.5" fill="#ffce7e" />
    <rect x="23" y="48" width="30" height="25" rx="2" fill="#ffdfad" />
    <path d="M38 49v23m-4-15v3m8-3v3" />
    <Plant x={37} y={39} scale={0.7} />
    <path d="M116 17h27m-18 0v9" strokeWidth="2.5" />
    <path d="m119 24-9 6 3 15 5-2-1 11h15l-1-11 5 2 3-15-9-6Z" fill={sage} />
    <path d="M125 29v24m-7-18 1 8m13-8-1 8" />
    <path d="M119 24q5 10 11 0 2-7-5-7t-6 7Z" fill="#c6d2a1" />
    <rect x="54" y="71" width="58" height="10" rx="5" fill={peach} stroke="#c99675" />
    <path d="M60 76h45" stroke="#ffe9cf" strokeDasharray="2 3" />
    {[0, 9].map(dx => <g key={dx} transform={`translate(${dx})`}>
      <rect x="119" y="66" width="7" height="13" rx="3.5" fill={cream} />
      <path d="M119 72v-3a3.5 3.5 0 0 1 7 0v3Z" fill="#f8b776" />
    </g>)}
  </>;
}

function WindowGarden() {
  return <>
    <rect x="51" y="9" width="69" height="47" rx="3" fill={sky} />
    <circle cx="96" cy="22" r="8" fill="#ffedaa" stroke="none" />
    <path d="M58 28q3-6 8-4c1-9 13-8 13 0q4 0 5 4Zm32 6q4-4 8-3 8-10 14 3Z" fill="#fffcf1" stroke="none" />
    <path d="M52 54V39q19-6 37 4 14-6 30-7v18Z" fill="#ccdbac" stroke="none" />
    <path d="M85 10v45m-33-21h67" stroke={cream} strokeWidth="3" />
    <path d="M43 8h84" strokeWidth="3" />
    {[false, true].map(right => <g key={String(right)} transform={right ? 'translate(171) scale(-1 1)' : undefined}>
      <path d="M46 9h19q0 17-12 28l7 18H43l4-18Z" fill="#ffca9b" />
      <path d="M47 38h6" strokeWidth="3" />
    </g>)}
    <path d="M52 57h6v17h-6Zm62 0h6v17h-6Z" fill={oak} />
    <rect x="43" y="54" width="85" height="6" rx="2" fill="#f4cb93" />
    <Plant x={30} y={60} />
    <Plant x={139} y={59} scale={1.15} />
    <Plant x={68} y={46} scale={0.57} />
    <Books x={95} y={36} />
  </>;
}

function roomScene(name: string) {
  if (/厨房|餐[厅室]|厨艺|茶水|kitchen|dining|pantry/i.test(name)) return [Kitchen, '#fff0db'] as const;
  if (/浴|盥洗|卫生间|洗手间|洗漱|淋浴|bath|shower|washroom|restroom/i.test(name)) return [Bath, '#e6f2e9'] as const;
  if (/卧|寝|睡房|客房|床|bed|sleep|guest.?room/i.test(name)) return [Bedroom, '#f8e4dc'] as const;
  if (/书[房室斋]|办公|工作|实验|画室|阅读|自习|电脑|study|office|studio|library|lab|work/i.test(name)) return [Study, '#fff1d2'] as const;
  if (/玄关|门口|走廊|过道|入户|门厅|hall|entr|foyer|porch/i.test(name)) return [Entrance, '#faebd4'] as const;
  if (/客厅|起居|客堂|大厅|客間|休息室|沙发|living|lounge|sitting/i.test(name)) return [Living, '#fff0d7'] as const;
  return [WindowGarden, '#fff1df'] as const;
}

export default function MonitorRoomArt({ name }: { name: string }) {
  const [Scene, wall] = roomScene(name);
  return <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 168 92" preserveAspectRatio="xMidYMid slice"
    fill="none" stroke="#956951" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <g stroke="none">
      <rect width="168" height="65" fill={wall} />
      <rect y="65" width="168" height="27" fill="#f7dcb6" />
      <rect y="64" width="168" height="4" fill="#eac196" />
      <ellipse cx="84" cy="74" rx="63" ry="6" fill="#c38756" opacity=".18" />
    </g>
    <path d="M2 82h16m-8 4h5m14-6h8m107 3h21m-12 5h6" stroke="#eabc8b" strokeWidth="1" />
    <Scene />
  </svg>;
}
