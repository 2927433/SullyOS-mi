import React from 'react';
import type { ShijiItem } from '../../utils/shijiTypes';

export function ShijiPuppy({ className }: { className?: string }) {
  return <svg aria-hidden="true" className={className} viewBox="0 0 190 144">
    <ellipse cx="101" cy="132" rx="75" ry="7" fill="#937552" opacity=".19"/>
    <g stroke="#744331" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
      <path d="M119 103q18-24 32-12c9 7 12-6 13-12 16 22-2 43-30 39" fill="#fff7df"/>
      <path d="M55 121q-7-22 25-45l41 8q19 4 21 31c10 4 10 18-3 18h-19l-7-7H73q-23 6-18-5" fill="#fff9e8"/>
      <path d="M120 98q14 0 14 18" fill="none" stroke="#e1ae81" strokeWidth="9"/>
      <path d="M85 86q21 6 41-7l6 5q-14 22-30 25Z" fill="#ca6650"/>
      <path d="M112 94l5-2m-13 8 4-1" stroke="#ffe0b3" strokeWidth="2"/>
      <path d="M42 53q-12-14-21 1C12 66 8 85 19 89c14 5 26-7 33-24" fill="#be7950"/>
      <path d="M36 50C40 25 80 19 99 29c19 6 31 23 26 42 3 20-18 31-51 28C42 98 20 85 31 64Z" fill="#fff9e9"/>
      <path d="M101 40q22 3 25 27L107 80Q97 74 94 61" fill="#f2cb93" stroke="none"/>
      <path d="M105 39c25-14 50 23 43 44-4 12-25 9-33-3-10-16-6-26-12-30" fill="#bd7751"/>
      <path d="M127 52q10 11 10 21" stroke="#dda371" fill="none" strokeWidth="4"/>
      <path d="M40 43c-5-14 12-23 37-24q25 0 35 17L86 46Z" fill="#668aa0"/>
      <path d="M42 41Q16 40 23 48q9 8 42 0l25-5q-9-7-48-2" fill="#8eb0c2"/>
      <path d="M68 21q-9 5-11 14m24-13q11 4 14 14" fill="none" stroke="#afc9d0"/>
      <ellipse cx="73" cy="18.5" rx="6" ry="3" fill="#d89d58"/>
      <g stroke="none" fill="#513527">
        <ellipse cx="47" cy="63" rx="3.5" ry="5"/><ellipse cx="89" cy="61" rx="3.7" ry="5"/>
        <path d="M60 69q5-4 12-1 2 4-5 7-7-1-7-6"/>
      </g>
      <g fill="#f4b29a" stroke="none"><ellipse cx="40" cy="74" rx="7" ry="4"/><ellipse cx="98" cy="72" rx="8" ry="4"/></g>
      <path d="M58 76q7 7 10-1 2 7 10 1M45 96q0-17 21-17 20 0 22 21" fill="none"/>
      <path d="M75 112q-2 21 11 21 15 2 13-20m13 5q0 10 8 15" fill="#fff9e9"/>
      <path d="M32 93l65-1 5 38-67 6Z" fill="#f3c485"/>
      <path d="M32 93l11 5 4 30-12 8Zm15 35-6 2m2-32-5 2" fill="#cf8a54"/>
      <path d="M57 102l24-2 2 17-24 2Z" fill="#fff7e6" strokeWidth="1.5"/>
      <path d="M58 103l13 8 10-10" fill="none" strokeWidth="1.3"/>
      <path d="M72 115q-11-7-6-10 3-2 5 2 6-7 8-1 0 4-7 9" fill="#cf6756" stroke="none"/>
    </g>
    <g stroke="#b0803d" fill="#ffe290" strokeWidth="1.6" strokeLinejoin="round"><path d="M148 20q0 11 10 12-10 2-10 13-2-10-10-13 9-1 10-12Z"/><path d="M13 94q1 8 8 9-7 1-8 10-1-9-8-10 7-1 8-9Z"/></g>
    <path d="M161 55l6-7m-2 17 10-2" stroke="#ca7151" strokeWidth="3" strokeLinecap="round"/>
  </svg>;
}

// Local drawings are shared by the shelf, bag, saved orders and chat receipts.
const drawings = {
  tray: <>
    <ellipse cx="80" cy="83" rx="62" ry="9" fill="#765746" opacity=".12" stroke="none"/>
    <g stroke="#624736" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.3">
      <path d="M21 57l5 14q1 5 11 7l61 9q14 2 20-5l18-21V47L28 48Z" fill="#789bb3"/>
      <path d="M23 53l23-26q4-4 13-3l66 9q19 3 10 17l-21 22q-6 7-17 5L31 67q-14-2-8-14Z" fill="#c7dfeb"/>
      <path d="M34 54l17-19q3-4 10-3l59 8q10 1 6 8l-18 18q-3 4-12 3l-56-8q-10-1-6-7Z" fill="#93b9cd"/>
      <path d="M36 56l15-16q3-3 9-2l60 8" stroke="#7094b0" strokeWidth="4" fill="none"/>
      <g fill="#fff8e6" strokeWidth="1.8"><path d="M56 47l10 8-3 4-11-8m31-6 7-9-4-3-7 9m17 15 14-4 1 5-13 4"/><circle cx="54" cy="48" r="5"/><circle cx="81" cy="44" r="5"/><circle cx="96" cy="60" r="5"/><path d="M52 46l4 4m23-4 4-4m13 15v6"/></g>
      <path d="M62 81l21 3m-56-29 9-10m82-8 10 2" stroke="#fffbef" strokeWidth="2"/>
    </g>
  </>,
  scarf: <>
    <ellipse cx="80" cy="90" rx="50" ry="6" fill="#875230" opacity=".15" stroke="none"/>
    <g stroke="#6d4031" strokeWidth="2.4" strokeLinejoin="round">
      <path d="M41 41q28-17 63 4l18 41-31 6-26-31Z" fill="#b34d42"/>
      <path d="M51 44Q76 31 111 43l-9 38-21 8-37-18Z" fill="#c55947"/>
      <path d="M46 33C66 15 120 12 119 43c-2 22-75 36-79 12q-2-13 6-22Z" fill="#d46b54"/>
      <path d="M48 65C31 61 29 47 38 41q34 4 67-17 15 2 13 18-24 28-70 23Z" fill="#e78b69"/>
      <path d="M41 49q46 1 71-22M76 82l7-16m13-8 8 26" stroke="#ffcf99" fill="none" strokeWidth="4"/>
      <path d="M44 74l-4 7m10-5-4 8m11-4-4 8m10-6-4 8m11-4-3 7m10-5-2 6m21-3 2 5m5-7 2 6m4-8 2 6m5-7 2 6" stroke="#aa443a" strokeLinecap="round"/>
      <path d="M51 54l9-1 2 9-10 1Z" fill="#f5dfb6" strokeWidth="1.4"/>
    </g>
  </>,
  soup: <>
    <ellipse cx="80" cy="91" rx="45" ry="6" fill="#754528" opacity=".14" stroke="none"/>
    <g stroke="#754528" strokeWidth="2.3" strokeLinecap="round">
      <path d="M59 81l3 11q19 4 36 0l3-11" fill="#b65d39"/>
      <path d="M28 48q7 42 52 42t52-42" fill="#f7e8c9"/>
      <path d="M36 66q44 20 88 0" fill="none" stroke="#688993" strokeWidth="5"/>
      <ellipse cx="80" cy="48" rx="52" ry="19" fill="#fffcf2"/>
      <ellipse cx="80" cy="50" rx="46" ry="14" fill="#dc9158"/>
      <g fill="#fff1cb" strokeWidth="1.7"><path d="M42 51q14-29 26-1l-8 5-10-4Z"/><path d="M69 56q7-26 23-1l-11 4Z"/><path d="M93 44q9-15 25 7l-16 1Z"/></g>
      <path d="M66 41l4 2m23 6 5-2m9 9 3-1m-55 4 4 1" stroke="#588446" strokeWidth="4"/>
      <path d="M56 30q-6-5 1-10m21 7q7-3 1-9t1-10m20 20q-6-7 0-11" fill="none" stroke="#bf8a59" opacity=".72"/>
    </g>
  </>,
  fruit: <>
    <ellipse cx="80" cy="89" rx="42" ry="6" fill="#754528" opacity=".14" stroke="none"/>
    <g stroke="#784936" strokeWidth="2.3" strokeLinecap="round">
      <path d="M43 41l5 39q26 17 63 1l6-40" fill="#fff0db"/>
      <ellipse cx="80" cy="41" rx="39" ry="15" fill="#fff9ed"/>
      <path d="M47 40q-2-9 12-15l10 17Z" fill="#9bbb72"/>
      <path d="M73 41l7-23 24 18-14 11Z" fill="#ffb04a"/>
      <path d="M65 24q15-7 17 2t-8 15q-5 0-11-6Z" fill="#ef756c"/>
      <circle cx="66" cy="46" r="8" fill="#697497"/><circle cx="105" cy="38" r="9" fill="#94ad65"/>
      <path d="M74 41l20-4 3 13-19 2Z" fill="#ffcf6c"/>
      <path d="M76 63q-19-9-10-13 6-4 11 6 9-12 14-5 6 7-15 12Z" fill="#ea8870" transform="translate(13 19) scale(.85)"/>
      <path d="M68 23l-3-6m5 6 4-8 2 7" fill="#95b173" stroke="#70955f"/>
    </g>
  </>,
  dish: <>
    <ellipse cx="80" cy="83" rx="52" ry="8" fill="#7c5b45" stroke="none" opacity=".13"/>
    <path d="M24 51q8 36 56 35t56-35Z" fill="#7195ac"/>
    <ellipse cx="80" cy="50" rx="57" ry="25" fill="#e9f3f0"/>
    <ellipse cx="80" cy="50" rx="50" ry="19" fill="#7199b0" stroke="#416b83"/>
    <ellipse cx="80" cy="52" rx="37" ry="14" fill="#a9c7d1" stroke="#467389"/>
    <path d="M82 61l-3-9q-11-7-13-3 1 6 11 5m7 3q5-10 13-8 2 7-13 8Z" stroke="#437083" fill="#5888a1"/>
    <path d="M72 44q-7-5-1-6l5 2q2-7 6-1 6-3 6 2 0 2-4 3 2 7-5 5-5 4-7-5Z" stroke="none" fill="#fff5db"/>
    <path d="M36 43q14-12 41-12m29 40 13-5" fill="none" stroke="#fffdf1" strokeWidth="3"/>
  </>,
  bear: <>
    <ellipse cx="80" cy="91" rx="46" ry="7" fill="#976845" stroke="none" opacity=".13"/>
    <g transform="rotate(-7 80 55)">
      <path d="M47 40C22 21 57 1 64 28M97 27c10-27 44 1 17 15" fill="#ca8854"/>
      <path d="M49 35q-10-10 2-10 5 1 5 8M104 32q4-10 11-5 4 6-4 10" fill="#fac594" stroke="none"/>
      <path d="M41 57C40 16 115 9 120 53q9 41-40 40-50 1-39-36Z" fill="#e8af70"/>
      <path d="M45 67q0 23 41 22 29-1 32-24" fill="none" stroke="#cc8955" strokeWidth="3"/>
      <ellipse cx="80" cy="68" rx="18" ry="15" fill="#ffefd2" stroke="none"/>
      <g fill="#67402e" stroke="none">
        <ellipse cx="62" cy="55" rx="3" ry="4"/><ellipse cx="98" cy="55" rx="3" ry="4"/>
        <path d="M74 61q6-5 12 0 0 5-6 6-6-1-6-6"/>
      </g>
      <path d="M73 70q4 5 7-3 3 8 7 3" fill="none"/>
      <path d="M52 64h5m46 0h5" stroke="#e78a6b" strokeWidth="6"/>
      <path d="M86 29l-4 5-4-4-4 5-4-4" fill="none" stroke="#bb7545" strokeWidth="1.5"/>
    </g>
  </>,
  book: <>
    <ellipse cx="80" cy="91" rx="49" ry="6" fill="#765746" stroke="none" opacity=".13"/>
    <path d="M43 32l65-8 14 55q1 7-7 9L60 97q-9 1-10-10Z" fill="#6387a3"/>
    <path d="M53 85l62-12 1 10-58 10-7-4Z" fill="#fff7dd"/>
    <path d="M39 32q-2-9 6-10l55-10q6-1 7 5l12 54q1 5-6 6L56 87q-6 2-6 8Z" fill="#98bdc7"/>
    <path d="M47 23l11 58M62 88l48-8" stroke="#627f98" strokeWidth="1.8"/>
    <path d="M90 16l13 61" stroke="#4b7391" strokeWidth="5"/>
    <path d="M59 34l26-5 3 16-26 5Z" fill="#fff4d9" strokeWidth="1.5"/>
    <path d="M65 38l15-3m-12 8 10-2" stroke="#8a9277" strokeWidth="1.6"/>
    <path d="M81 84l3 14 5-5 6 3-3-14" fill="#d87453" strokeWidth="1.6"/>
    <path d="M67 66l5-1 2-4 3 3 5-1-3 5 2 4-5-1-3 3-1-4Z" fill="#ffe5aa" stroke="none"/>
  </>,
  headphones: <>
    <ellipse cx="80" cy="91" rx="50" ry="6" stroke="none" fill="#765746" opacity=".12"/>
    <path d="M39 62C28 1 123-10 122 58l-7 1c-1-55-74-47-69 1Z" fill="#90afbd"/>
    <path d="M42 35q17-31 55-19" stroke="#eaf2e7" strokeWidth="3" fill="none"/>
    <g transform="rotate(-15 50 70)">
      <rect x="30" y="52" width="27" height="38" rx="12" fill="#9abcca"/>
      <rect x="50" y="48" width="14" height="46" rx="7" fill="#fff5d7"/>
      <path d="M40 60q-6 2-5 12" fill="none" stroke="#eaf2e7" strokeWidth="3"/>
    </g>
    <g transform="rotate(14 111 69)">
      <rect x="102" y="52" width="28" height="38" rx="12" fill="#9abcca"/>
      <rect x="96" y="48" width="14" height="46" rx="7" fill="#fff5d7"/>
      <path d="M119 66q-2-6-5-2-3 4 5 11 9-8 6-11-4-3-6 2" stroke="none" fill="#fff8e4"/>
    </g>
  </>,
  boba: <>
    <ellipse cx="80" cy="95" rx="34" ry="6" stroke="none" fill="#765746" opacity=".13"/>
    <path d="M83 33l12-24 8 3-12 24Z" fill="#d97854"/>
    <path d="M52 36l6 54q21 10 44 0l6-54" fill="#ffeed4"/>
    <path d="M56 46q10 4 20-1t28 0l-5 43q-18 8-38 0Z" stroke="none" fill="#d9a36d"/>
    <path d="M50 39q-6-6 1-12 29-10 58 0 7 6 1 12-29 7-60 0Z" fill="#fff4de"/>
    <path d="M53 32q26 6 53 0" stroke="#d4af79" fill="none"/>
    <path d="M61 47l3 20" stroke="#fff7e2" strokeWidth="4"/>
    <g fill="#765143" stroke="none">
      <circle cx="66" cy="82" r="4"/><circle cx="71" cy="73" r="3.8"/>
      <circle cx="76" cy="86" r="4.2"/><circle cx="82" cy="78" r="4"/>
      <circle cx="87" cy="86" r="3.3"/><circle cx="94" cy="80" r="4.5"/>
      <circle cx="90" cy="69" r="3.4"/>
    </g>
    <path d="M79 57q-3-8-7-3t7 12q12-9 8-13-5-3-8 4" stroke="none" fill="#fff5db"/>
  </>,
  bento: <>
    <ellipse cx="81" cy="88" rx="61" ry="8" stroke="none" fill="#765746" opacity=".13"/>
    <path d="M23 42v24q0 9 10 11l77 14q11 1 16-6l13-20V41Z" fill="#ad5143"/>
    <path d="M24 41l19-21q3-3 11-2l75 14q14 4 8 14l-19 22q-3 4-11 3L31 58q-12-4-7-17Z" fill="#f2ac7b"/>
    <path d="M30 44l16-19q1-2 8-1l74 14q6 1 2 7l-16 18q-2 3-9 2L34 52q-9-2-4-8Z" fill="#fff3d8"/>
    <path d="M66 57l25-26M117 71v17M28 62l22 4" stroke="#d17b59" strokeWidth="3"/>
    <ellipse cx="56" cy="39" rx="9" ry="6" fill="#de624d"/>
    <path d="M40 44l2 1m17 3h3m5-12 2-1m-19-5h2" stroke="#d1a96b"/>
    <path d="M108 57q-6-10 2-11-1-12 9-9 7-7 11 5 8 10-12 16Z" fill="#9ab667"/>
    <path d="M84 51q-9 6-9-1-7-1-2-7l11 1Z" fill="#fffdf6"/>
    <path d="M82 44q6-2 9-8c13-14 36 4 15 18-8 6-16-1-24-2Z" fill="#d28546"/>
    <path d="M95 39q5-5 11-1" stroke="#ffe19d" strokeWidth="3" fill="none"/>
  </>,
  cake: <>
    <ellipse cx="80" cy="80" rx="58" ry="18" fill="#d7e9e7"/>
    <ellipse cx="80" cy="79" rx="50" ry="13" stroke="#8eafbf" fill="none"/>
    <path d="M37 46l24-18 60 22v26q-4 8-17 9L38 76Z" fill="#eab37d"/>
    <path d="M38 57l66 10 17-6v9l-17 6-66-10Z" fill="#fff6e6" strokeWidth="1.7"/>
    <path d="M39 38l32-13q10-3 21 1 27 6 30 20 2 10-13 11l-2 5q-6 3-8-7l-23-3q-4 13-11 0L38 47q-8-4 1-9Z" fill="#fffdf8"/>
    <path d="M58 59q3-9 12 2m8 1q4-8 13 2" fill="#e77161" strokeWidth="1.4"/>
    <path d="M83 40Q66 32 69 21q5-12 19-5 12 7 2 20-3 5-7 4Z" fill="#eb7161"/>
    <path d="M73 19l-3-8 9 3 6-7 1 7 8 4-11 2-3 4Z" fill="#92ad69" strokeWidth="1.7"/>
    <path d="M77 26l1 2m10-4-1 2m-4 5v1" stroke="#ffe3a4" strokeWidth="1.8"/>
  </>,
  noodles: <>
    <ellipse cx="81" cy="92" rx="44" ry="6" stroke="none" fill="#765746" opacity=".13"/>
    <path d="M27 49q3 24 32 35l3 8h36l3-8q27-10 32-35Z" fill="#ffeac2"/>
    <path d="M36 67q40 19 87 0" fill="none" stroke="#d17553" strokeWidth="6"/>
    <ellipse cx="80" cy="49" rx="53" ry="18" fill="#fffcf2"/>
    <ellipse cx="80" cy="51" rx="47" ry="13" fill="#b8633a" strokeWidth="1.5"/>
    <path d="M52 47l37-22 14 1m-40 5q0 9-3 15t6 11q6 3 14 0m-12-26q1 5-3 14t7 8m1-24q0 6-2 14t9 6m-1-20q-3 13 1 17" stroke="#ffd886" strokeWidth="3" fill="none"/>
    <path d="M51 31l76-21M55 34l75-16" stroke="#764231" strokeWidth="3.5"/>
    <path d="M93 46q1-12 16-10t6 12l-13 5Z" fill="#94ad66"/>
    <path d="M83 48l11-4 7 8-11 8-10-5ZM42 49l10-8 8 9-6 6Z" fill="#d3895d" strokeWidth="1.8"/>
    <path d="M70 60l3 1m28-5 5-2" stroke="#a6c87e" strokeWidth="3"/>
  </>,
  flowers: <>
    <ellipse cx="80" cy="95" rx="36" ry="5" stroke="none" fill="#765746" opacity=".12"/>
    <path d="M46 49q-20-7-14-21 12 0 20 12m41-2q12-21 27-17 1 12-18 23m-40-13q-6-11 3-21 10 7 8 20" fill="#95b576"/>
    <path d="M38 43l18-22 50 5 11 19-26 44-18 6Z" fill="#ebb877"/>
    <path d="M40 47q-12-7-2-14-1-15 14-8 11-5 13 8 9 2 3 11-10 11-28 3Z" fill="#f4a393"/>
    <path d="M65 41q-11-3-4-14-3-12 10-10 4-11 13-4 13-3 13 9 10 8-1 20Z" fill="#fff9e7"/>
    <path d="M82 51q-5-11 4-15 5-11 15-3 13-7 15 7 10 6 1 15Z" fill="#dd7760"/>
    <circle cx="51" cy="37" r="5" fill="#f7ce73"/><circle cx="78" cy="29" r="6" fill="#f7ce73"/>
    <path d="M95 44q6-8 11 1t-8 6M33 41q10 1 20 15 10-14 26-13l-1 10q-12 10-26 10Z" fill="#93a968"/>
    <path d="M33 50l51 5 27-7-28 48-16-1Z" fill="#fff4d9"/>
    <path d="M69 82q-18-16-23-6 1 10 23 6l-10 11m18-11q17-18 25-8 5 11-25 8l13 11" fill="#de7858"/>
    <path d="M68 78l11-1 2 8H68Z" fill="#d56246"/>
  </>,
  perfume: <>
    <ellipse cx="80" cy="93" rx="42" ry="6" fill="#735445" stroke="none" opacity=".12"/>
    <rect x="67" y="20" width="26" height="27" fill="#eebc6f" rx="5"/>
    <path d="M59 19l7-9h28l7 9-9 8H68Z" fill="#b8d5da"/>
    <path d="M77 25l-4-7 4-6m7 13 3-7-3-6" stroke="#fffdf8" fill="none"/>
    <rect x="45" y="39" rx="16" width="70" height="53" fill="#fff1dd"/>
    <rect x="50" y="46" rx="12" width="60" height="41" fill="#efb59d" stroke="none"/>
    <path d="M54 60q-2-9 7-10m39 33 5-3" fill="none" stroke="#fffdf5" strokeWidth="4"/>
    <rect x="63" y="53" width="34" height="25" rx="3" fill="#fffced" strokeWidth="1.4"/>
    <path d="M74 70q-4-18 7-6 9-12 5 4l-6 6Z" fill="#d9846c" stroke="none"/>
    <path d="M116 18l3 6 6 2-6 3-3 6-2-6-6-3 6-2Z" fill="#ffd47f" strokeWidth="1.6"/>
  </>,
  ring: <>
    <ellipse cx="80" cy="92" rx="43" ry="6" stroke="none" fill="#765746" opacity=".12"/>
    <circle cx="81" cy="61" r="30" fill="#edb253"/>
    <circle cx="81" cy="61" r="22" fill="#ffefc6"/>
    <path d="M48 31l4 6 7 4-7 2-4 8-3-8-7-2 7-3ZM117 11l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#ffdb85" strokeWidth="1.6"/>
    <path d="M57 22l11-11h24l12 11-24 22Z" fill="#accbda"/>
    <path d="M57 22h47M67 11l5 11 8 22 9-22 3-11M72 22l8-11 9 11" fill="none" strokeWidth="1.6"/>
    <path d="M54 59q-1 12 9 19m39-4 4-8" stroke="#fff8d5" strokeWidth="3" fill="none"/>
  </>,
  mug: <>
    <ellipse cx="80" cy="90" rx="45" ry="7" fill="#765746" stroke="none" opacity=".12"/>
    <path d="M106 44c31-18 33 34-6 32l-2-8c28 5 31-31 9-15Z" fill="#96b7c2"/>
    <path d="M39 39q2 38 13 46 24 13 45 0 13-12 13-46Z" fill="#96b7c2"/>
    <ellipse cx="74.5" cy="38" rx="35.5" ry="11" fill="#fff6d8"/>
    <ellipse cx="74" cy="40" rx="29" ry="7.5" fill="#ab6c40" strokeWidth="1.6"/>
    <path d="M49 54q0 14 6 21M60 40q10-6 26-2M74 77q-23-14-11-18 7-3 11 7 7-12 14-7 7 6-14 18" fill="none" stroke="#ffefdc" strokeWidth="3"/>
    <path d="M68 28q-5-3-1-8t1-10m17 18q-5-5 0-10" fill="none" stroke="#bc886c"/>
  </>,
  camera: <>
    <ellipse cx="80" cy="90" rx="51" ry="6" stroke="none" fill="#765746" opacity=".12"/>
    <rect x="46" y="25" width="16" height="13" rx="4" fill="#e2aa65"/>
    <path d="M60 35l9-15q15-4 26 0l9 15" fill="#c4d8d7"/>
    <rect x="30" y="33" width="100" height="54" rx="11" fill="#ffefce"/>
    <path d="M30 45h100v32H30Z" fill="#88aebc"/>
    <circle cx="82" cy="60" r="26" fill="#f8e8ca"/>
    <circle cx="82" cy="60" r="19" fill="#62899e"/>
    <circle cx="82" cy="60" r="11" fill="#405869"/>
    <rect x="108" y="37" width="14" height="8" rx="2" fill="#fff6ce" strokeWidth="1.5"/>
    <circle cx="42" cy="54" r="4" fill="#d56350"/>
    <path d="M68 60q1-10 13-13" stroke="#fff6da" strokeWidth="4" fill="none"/>
    <circle cx="89" cy="64" r="3" fill="#fff6da" stroke="none"/>
  </>,
  shirt: <>
    <ellipse cx="80" cy="90" rx="43" ry="6" stroke="none" fill="#765746" opacity=".1"/>
    <path d="M64 19l-17 6-21 24 18 14 11-11-2 36q24 6 54 0l-2-36 11 11 18-14-21-24-17-6Z" fill="#8db4c1"/>
    <path d="M64 19q14-7 32 0-2 26-16 26-13 0-16-26Z" fill="#fff1d5"/>
    <path d="M59 22q2 28 21 28t21-28M30 46l17 13m66 0 17-13M56 81q24 7 48 0" stroke="#fff3d4" fill="none" strokeWidth="3"/>
    <path d="M87 55l13-1-1 11-6 3-6-3Z" fill="#cae3de" strokeWidth="1.6"/>
  </>,
  burger: <>
    <ellipse cx="79" cy="88" rx="54" ry="8" fill="#765746" stroke="none" opacity=".12"/>
    <path d="M35 62q-2 32 46 27 41 3 43-18l-1-9Z" fill="#f0ae65"/>
    <rect x="31" y="51" width="98" height="22" rx="11" fill="#9f5637"/>
    <path d="M40 44h81l4 9-11 4-20 11-21-10-15 8-24-12Z" fill="#ffdc71"/>
    <path d="M38 37q-25 20-1 19 10-6 20-1 7 6 16-1 10-5 16 1 8 5 18-1 32 7 20-10Z" fill="#8ba85f"/>
    <path d="M33 42q1-28 47-28t47 28q-10 10-94 0Z" fill="#f4b463"/>
    <path d="M53 33l3-2m6-7 3 2m8 9 1-2m6-10 2-1m7 8 2 2m8-6 2 1m9 7 1 2" stroke="#fff3c4" strokeWidth="3"/>
  </>,
  parcel: <>
    <ellipse cx="82" cy="89" rx="54" ry="8" fill="#765746" stroke="none" opacity=".11"/>
    <path d="M38 43l5 41q37 10 74 0l5-41Z" fill="#f1bb80"/>
    <path d="M42 59q38 8 76 0" stroke="#de9058" strokeWidth="4" fill="none"/>
    <path d="M33 37q47-9 94 0l-2 16q-47 8-90 0Z" fill="#ffe1aa"/>
    <path d="M72 32h16l-1 57H73Z" fill="#d66950"/>
    <path d="M78 32C48-10 28 30 78 32ZM82 32C110-10 132 30 82 32Z" fill="#ef9671"/>
    <rect x="73" y="25" height="10" width="14" rx="4" fill="#d66950"/>
    <path d="M88 36l18 6 3 16-16 3-2-16Z" fill="#fff9e6" strokeWidth="1.5"/>
    <path d="M100 49q-7-6-5 0l6 6q7-10-1-6" stroke="none" fill="#d56751"/>
  </>,
};

const matches: [RegExp, keyof typeof drawings][] = [
  [/耳机|耳麦|耳塞|headphones?|🎧/i, 'headphones'],
  [/零件|螺丝|五金|工具|维修|扳手|🛠|🔧/, 'tray'],
  [/围巾|披肩|围脖|🧣/, 'scarf'],
  [/抱枕|玩偶|玩具|公仔|毛绒|小熊|娃娃|布偶|🧸/, 'bear'],
  [/书籍|小说|书签|手[帐账]|笔记|日记|活页|涂鸦|绘本|文具|画册|书本|相册|📚|📕|📓/, 'book'],
  [/相机|摄影|数码|拍立得|单反|胶片|📷/, 'camera'],
  [/香氛|香水|护肤|香薰|香精|精油|美妆|彩妆|乳液|面霜|🧴/, 'perfume'],
  [/戒指|对戒|钻戒|手链|手镯|项链|首饰|耳环|耳钉|吊坠|珠宝|饰品|💍/, 'ring'],
  [/鲜花|花束|花盒|花篮|花艺|盆栽|百合花|向日葵|郁金香|💐|🌷|🌹/, 'flowers'],
  [/衬衫|睡衣|外套|卫衣|T恤|毛衣|短袖|服装|上衣|衣服|衣物|👕/i, 'shirt'],
  [/茶杯|保温杯|马克杯|咖啡杯|水杯|杯子|陶瓷杯|茶具/, 'mug'],
  [/餐具|瓷盘|小碟|茶碟|瓷碗|盘子|碗碟|🍽/, 'dish'],
  [/蛋糕|甜点|甜品|糕点|布丁|提拉米苏|慕斯|🍰|🎂/, 'cake'],
  [/水果捞|鲜果杯|酸奶碗|水果杯|水果拼|果盘|水果盒|酸奶捞/, 'fruit'],
  [/奶茶|果茶|乌龙|茶饮|柠檬茶|果汁|饮料|饮品|苏打|气泡水|可乐|奶昔|🧋|🥤/, 'boba'],
  [/咖啡|拿铁|馥芮白|卡布奇诺|美式|摩卡|热可可|☕/, 'mug'],
  [/汉堡|三明治|贝果|吐司|夹馍|🍔|🥪/, 'burger'],
  [/便当|套餐|盖浇|盖饭|炒饭|拌饭|煲仔饭|寿司|饭盒|🍱/, 'bento'],
  [/面条|拉面|拌面|汤面|牛肉面|意面|刀削面|炸酱面|方便面|米粉|米线|螺蛳粉|🍜/, 'noodles'],
  [/水果|沙拉|酸奶|西瓜|芒果|草莓|蓝莓|车厘子|蜜瓜|🍉|🍓|🥗/, 'fruit'],
  [/馄饨|云吞|汤|饺|粥|火锅|麻辣烫|🍲|🥟/, 'soup'],
];

function chooseDrawing(item: ShijiItem): keyof typeof drawings {
  for (const hint of [item.name, item.category, item.emoji]) {
    const match = hint && matches.find(([pattern]) => pattern.test(hint));
    if (match) return match[1];
  }
  return item.mode === 'food' ? 'bento' : 'parcel';
}

export function ShijiArt({ item, className }: { item: ShijiItem; className?: string }) {
  return <svg aria-hidden="true" className={className} viewBox="0 0 160 108" stroke="#724635"
    strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round">
    {drawings[chooseDrawing(item)]}
  </svg>;
}
