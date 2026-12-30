import React, { memo, useId } from 'react';

export type Atmosphere = 'ink' | 'case' | 'shade' | 'love' | 'daily' | 'cyber' | 'fantasy';

type ArtProps = { id: string };

// Keep all masks and paint servers local to their cover. The shelf and the
// open table can show the same illustration at the same time.
export const Scenery = memo(function Scenery({ scene }: { scene: Atmosphere }) {
  const id = 'rp-art-' + useId().replace(/:/g, '') + '-';
  const Art = artByScene[scene];
  return <svg viewBox="0 0 396 170" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <Art id={id}/>
  </svg>;
});

function ForestDefs({ id }: ArtProps) {
  return <>
    <radialGradient id={id + "lamp"}><stop stopColor="#ffd694" stopOpacity=".88"/><stop offset="1" stopColor="#e7a565" stopOpacity="0"/></radialGradient>
    <filter id={id + "rough"} x="-10%" y="-10%" width="120%" height="120%"><feTurbulence baseFrequency=".13 .09" numOctaves="3" seed="8" result="grain"/><feDisplacementMap in="SourceGraphic" in2="grain" scale="5"/></filter>
    <g id={id + "pine"} fill="currentColor"><path d="m0 0-1 58h2Z"/><path d="M0 0-4 10-1 9-8 16-3 15-10 22-5 21-13 29-6 28-16 36-7 35-17 44-5 42-14 49 13 48 5 42 17 45 7 35 13 36 6 28 14 30 5 21 11 23 3 15 8 16 1 9 4 11Z"/><path d="m-6 24 6-5-1 3ZM7 31l-7-6 3 6ZM-14 43l13-8-5 6Z" fill="#f5f3e8" opacity=".62"/></g>
  </>;
}

function PaperGrain({ id, opacity }: ArtProps & { opacity: number }) {
  return <>
    <defs>
      <filter id={id + "fibre"} x="0" y="0" width="100%" height="100%"><feTurbulence baseFrequency=".63" numOctaves="3" seed="4" stitchTiles="stitch"/></filter>
    </defs>
    <rect width="396" height="170" filter={`url(#${id}fibre)`} opacity={opacity}/>
  </>;
}

function SnowInn({ id }: ArtProps) {
  return <>
    <defs>
      <ForestDefs id={id}/>
      <linearGradient id={id + "paper"} x2="0" y2="1"><stop stopColor="#e5e9e3"/><stop offset="1" stopColor="#f6f3ea"/></linearGradient>
      <linearGradient id={id + 'snowdrift'}>
        <stop offset=".27" stopColor="#f1f1e9"/><stop offset=".49" stopColor="#f1f1e9" stopOpacity="0"/>
      </linearGradient>
      <linearGradient id={id + "mist"} x2="0" y2="1"><stop stopColor="#324946"/><stop offset=".87" stopColor="#adbbb2"/><stop offset="1" stopColor="#daddd3"/></linearGradient>
    </defs>
    <rect width="396" height="170" fill={`url(#${id}paper)`}/>
    <circle cx="273" cy="36" r="20" fill="#fffaec"/>
    <g filter={`url(#${id}rough)`}>
    <path d="m100 93 64-35 4 3 42-32 22 13 25 30 25-20 33-15 42 6 31-20 30 6v106H100Z" fill="#c6d1ca"/>
    <path d="m121 101 70-31 12-25 6-17 4 16 24 7-25-12-18 24 15-9-26 31Zm138-36 80-46 30 17 36-33v92Z" fill="#e2e6e0"/>
    <path d="M146 112 223 77l8-9 13 10 21-12 23-18 14-11 27-24 9-8 28 23 30-11v136H146Z" fill={`url(#${id}mist)`} opacity=".67"/>
    <path d="m226 84 79-43 11-20 23-18-14 23 5 3-23 22 40-21-24 29Zm62-24 40-48-45 35Z" fill="#ecf0e9"/>
    <path d="m231 119 41-16 30-25 22-9 43-33 34-40v117l-65 28Z" fill={`url(#${id}mist)`}/>
    <rect width="396" height="170" fill={`url(#${id}snowdrift)`}/>
    <path d="M0 147q45-17 86-8l100-16 61-17 65-2-49 52-130 11L0 170" fill="#f9f7f1"/>
    </g>
    <g color="#607973" opacity=".8"><use href={"#" + id + "pine"} transform="translate(228 91) scale(.74)"/><use href={"#" + id + "pine"} transform="translate(212 98) scale(.48)"/><use href={"#" + id + "pine"} transform="translate(363 26) scale(1.6)"/><use href={"#" + id + "pine"} transform="translate(350 47) scale(1.4)"/></g>
    <path d="m190 149 167-54 45 24v41l-52-11-91-12Z" fill="#d4ddd6"/>
    <path d="M258 90h80v38h-80Z" fill="#574836"/>
    <path d="M281 64h42v23h-42Z" fill="#483e35"/>
    <path d="M286 68h32v9h-32ZM266 99h61v16h-61Z" fill="#feb664"/>
    <path d="M269 99v17m6-17v17m7-17v17m6-17v17m17-17v17m6-17v17m6-17v17m6-17v17m-32-48v10m6-10v10m8-10v10m7-10v10" fill="none" stroke="#775331" strokeWidth="1.7"/>
    <path d="M290 98h14v30h-14Zm-49-20q25 12 40-8h40q12 17 34 10l-16 16h-84ZM263 53q24 5 30-11h16q7 14 29 12l-13 12h-48Z" fill="#273739"/>
    <path d="M241 77q25 9 40-8h40q12 13 34 10l-15 7-84 1ZM263 53q22 4 30-12h16q8 12 29 12l-16 6h-43Z" fill="#f6f6ef"/>
    <path d="M251 117h92m-88 5h83m-80-6v12m10-13v11m9-11v10m40-10v10m9-10v12m9-11v12" stroke="#664834" strokeWidth="2"/>
    <path d="m217 155 29-16 50-14 58-4 42-9v58H0v-12l154-15Z" fill="#f6f3ea"/>
    <path d="m137 167 121-21-10-4 45-15h10l-42 14 16 6-103 20Z" fill="#c9d4ce"/>
    <path d="m299 128-47 15 16 4-85 16" stroke="#7e8f8a" fill="none" strokeDasharray="1 5" strokeWidth="1.2"/>
    <path d="M254 93v15m85-15v15" stroke="#853225"/>
    <circle cx="254" cy="101" r="15" fill={`url(#${id}lamp)`}/><circle cx="339" cy="101" r="15" fill={`url(#${id}lamp)`}/>
    <g fill="#c0482d"><ellipse cx="254" cy="101" rx="4" ry="5"/><ellipse cx="339" cy="101" rx="4" ry="5"/></g>
    <g color="#314b48"><use href={"#" + id + "pine"} transform="translate(386 3) scale(2.5)"/><use href={"#" + id + "pine"} transform="translate(358 86) scale(1.25)"/><use href={"#" + id + "pine"} transform="translate(233 97) scale(.91)"/></g>
    <path d="M186 56q8 0 11 5 1-6 8-7m-29 10q5-1 7 2 1-4 6-5m23-15q6 0 8 4 1-4 5-5" fill="none" stroke="#4d605a" strokeWidth="1.1"/>
    <path d="M319 169q46-26 86-30v32Z" fill="#98aaa4"/>
    <path d="M340 169q23-12 66-16v20Z" fill="#394e4d"/>
    <PaperGrain id={id} opacity={.105}/>
  </>;
}

function Elevator({ id }: ArtProps) {
  return <>
    <defs>
      <linearGradient id={id + "hotel"} x2="1" y2=".15"><stop stopColor="#203641"/><stop offset="1" stopColor="#496770"/></linearGradient>
      <linearGradient id={id + "ray"} x2="0" y2="1"><stop stopColor="#e9e8c5"/><stop offset="1" stopColor="#b6d0c0" stopOpacity="0"/></linearGradient>
    </defs>
    <rect width="396" height="170" fill={`url(#${id}hotel)`}/>
    <path d="M157 170 250 99H338L390 170Z" fill="#172733"/>
    <path d="m250 99-48 67m83-67-16 72m40-72 35 73m-139-36h181m-162-19h137m-124-10h111" stroke="#cadcc8" strokeWidth=".45" opacity=".55"/>
    <path d="m240 122 11-112 91 1 15 105Z" fill="#19303b"/>
    <path d="M255 34h71v81h-71Z" fill="#769395"/>
    <path d="M257 38h65v77h-65Z" fill="#314c57"/>
    <path d="M262 44h56l-8 65h-47Z" fill="#829e9e" opacity=".62"/>
    <path d="M260 115h58l-14-13h-33Z" fill="#20343e"/>
    <path d="M276 46h23v68h-23Z" fill={`url(#${id}ray)`}/>
    <path d="M257 35h28v80h-28Zm42 0h23v80h-23Z" fill="#354e58" stroke="#9aaead" strokeWidth="1"/>
    <path d="M285 115h14l36 55h-82Z" fill={`url(#${id}ray)`} opacity=".6"/>
    <path d="M284 34h14m29 41h4" stroke="#f2d099" strokeWidth="2.5"/>
    <path d="M215 0 232 124M330 0l15 121M366 0l22 141M159 0l78 19" fill="none" stroke="#182b36" strokeWidth="2.3"/>
    <path d="M211 4h115m-116 5h115" fill="none" stroke="#aac1bf" opacity=".3"/>
    <path d="m288 24 3-4 3 4Z" fill="#f6be91"/>
    <PaperGrain id={id} opacity={.13}/>
  </>;
}

function Torii({ id }: ArtProps) {
  return <>
    <defs>
      <ForestDefs id={id}/>
      <radialGradient id={id + "wind"} cx="72%" cy="36%" r="66%"><stop stopColor="#91a8b5"/><stop offset=".6" stopColor="#47596b"/><stop offset="1" stopColor="#242f40"/></radialGradient>
      <linearGradient id={id + "blur"} x2="0" y2="1"><stop stopColor="#242f40" stopOpacity="0"/><stop offset="1" stopColor="#242f40"/></linearGradient>
    </defs>
    <rect width="396" height="170" fill={`url(#${id}wind)`}/>
    <circle cx="280" cy="49" r="26" fill="#e8e1d4"/>
    <path d="m145 121 18-50 17 6 32-29 34 19 19 19 40-24 21 7 13-12 55-27 20 80Z" filter={`url(#${id}rough)`} fill="#53687a"/>
    <g color="#374d60"><use href={"#" + id + "pine"} transform="translate(213 24) scale(.84 1.89)"/><use href={"#" + id + "pine"} transform="translate(191 49) scale(.77 1.34)"/><use href={"#" + id + "pine"} transform="translate(230 48) scale(.7 1.06)"/><use href={"#" + id + "pine"} transform="translate(321 15) scale(1.6 2.3)"/></g>
    <g fill="none" stroke="#d6dce0" strokeWidth="6" opacity=".2" filter={`url(#${id}rough)`}><path d="M170 99q55-17 140 1l100-28M158 117q51 2 209-10M168 96l121-11 94-4"/></g>
    <path d="m230 162 44-54 19-3 59 65Z" fill="#6a8392"/>
    <path d="m237 57 85-1-8 10-69-1ZM249 63h7l-4 59h-8ZM302 63h7l5 60h-7ZM238 71l86-1v5l-86 1Z" fill="#783e3a"/>
    <path d="M229 49q51 10 100-1l-5 10q-47 8-90 0Z" fill="#243449"/>
    <path d="M245 76q36 19 68-1m-58 4 1 9m47-9v11" stroke="#243449" strokeWidth="1" fill="none"/>
    <path d="m264 81-2 4 2 1-3 4m23-7 3 4-2 1 3 5m7-11-3 4 1 3-2 3" fill="none" stroke="#e1ddc7"/>
    <path d="M278 99q8-5 10 3l3 16-17-1Z" fill="#b34640"/><circle cx="282" cy="97" r="4" fill="#242e38"/>
    <circle cx="256" cy="88" r="11" fill={`url(#${id}lamp)`}/><circle cx="303" cy="88" r="11" fill={`url(#${id}lamp)`}/>
    <path d="M256 86v4m47-4v4" stroke="#f8ba7c" strokeWidth="4"/>
    <g color="#1d2a39"><use href={"#" + id + "pine"} transform="translate(386 -47) scale(2.6 3.7)"/><use href={"#" + id + "pine"} transform="translate(347 15) scale(1.1 2.5)"/></g>
    <path d="M131 122q61-38 141 8l-12 14 67 4-23-22q30-34 92-25v69H0Z" fill="#243346"/>
    <rect y="102" width="396" height="68" fill={`url(#${id}blur)`}/>
    <PaperGrain id={id} opacity={.1}/>
  </>;
}

// The last train on the coast.
function Station({ id }: ArtProps) {
  return <>
    <defs>
      <linearGradient id={id + 'sky'} x2="0" y2="1">
        <stop stopColor="#dbbfd3"/><stop offset=".38" stopColor="#ffb5a6"/>
        <stop offset=".62" stopColor="#ffdda1"/><stop offset=".63" stopColor="#e79794"/>
        <stop offset="1" stopColor="#ab778a"/>
      </linearGradient>
      <linearGradient id={id + 'haze'}>
        <stop offset=".05" stopColor="#fff0e5"/><stop offset=".36" stopColor="#ffe5dc"/>
        <stop offset=".66" stopColor="#ffe5dc" stopOpacity="0"/>
      </linearGradient>
      <radialGradient id={id + 'halo'}>
        <stop stopColor="#fffbd8"/><stop offset="1" stopColor="#ffdb9d" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <rect width="396" height="170" fill={`url(#${id}sky)`}/>
    <circle cx="254" cy="83" r="57" fill={`url(#${id}halo)`}/>
    <circle cx="254" cy="83" r="23" fill="#fff8cf"/>
    <path d="M0 39h116q36-18 61-10 17-7 33 3l-34 2 70 4-103 5ZM193 68q28-8 68 0zm80-26 61-7 37 5Z" fill="#ffe2ce" opacity=".82"/>
    <path d="m0 104 146-28 23 12 14-5 40 16 27 1-28 7H0Zm265 3 33-10 25 2 33-17 42 4v24Z" fill="#b48292"/>
    <path d="M68 109h128l-24-7 9-3-60-11Zm173 0h-46l-52 6 42-2Z" fill="#926d88"/>
    <path d="M231 108h41m-25 3h32m-55 3h34m-16 2h25m-30 3h14m-19 2h36m-23 4h12m-32 3h41m-64-12h17m-32-5h9m78 4h12" stroke="#ffe5b3" strokeWidth="1.6"/>
    <path d="M396 126 121 140H0v30h396Z" fill="#a97381"/>
    <path d="M127 144 396 128v5l-243 14Z" fill="#ffe5b4"/>
    <path d="m115 153 281-5m-259-4 188 26m-50-34 100 34M0 160h396" stroke="#825d75" opacity=".5"/>
    <g fill="#69475e">
      <path d="M262 5 396-9v33L251 12ZM281 13h115v5H281Z"/>
      <path d="M320 8h7v128h-7zm-2 109h11v21h-11Z"/>
      <path d="m314 9 8 19 22-17 2 4-24 27-13-29ZM285 10h2v23h-2Z"/>
      <path d="m342 125 1-60q0-17 18-19l35-2v79Z"/>
      <path d="m335 128 10-7v9l-10 2Z"/>
    </g>
    <path d="m347 74 1-13q2-9 10-9l38-2v23Z" fill="#f4b791"/>
    <path d="M358 51v23m20-24v24" stroke="#71435a" strokeWidth="3"/>
    <path d="m343 91 53-3m-54 9 54-3" stroke="#d97c78" strokeWidth="3"/>
    <path d="M345 108h17m9-1h7" stroke="#ffdfa1" strokeWidth="4"/>
    <path d="M321 19Q231 57 160 64M0 0q140 73 321 23M91 20q135 38 230 1" fill="none" stroke="#a36f7d" strokeWidth="1"/>
    <path d="M255 15h141" stroke="#ffd29b" strokeWidth="2"/>
    <circle cx="286" cy="42" r="14" fill="#ffebc2" stroke="#69475e" strokeWidth="3"/>
    <path d="M286 32v10l7 3" stroke="#69475e" strokeWidth="1.7" fill="none"/>
    <g fill="none" stroke="#5e4059" strokeWidth="2">
      <path d="m262 128-5 19m44-21 2 19m-45-32 5 17 37-2 2-16"/>
      <path d="m256 117 48-2m-47 8 46-2m-49 11 55-2" strokeWidth="4"/>
    </g>
    <path d="m258 146 50-2 56 17-60 2Z" fill="#6c415b" opacity=".45"/>
    <rect width="396" height="170" fill={`url(#${id}haze)`}/>
    <path d="M196 50q5-1 9 3 1-5 7-6m6-4 6 2 2-4" fill="none" stroke="#986379"/>
    <path d="m202 126 14-10-3 7-9 5Zm39-72 7-5-3 6h-4Zm-28 82 9-5-3 6h-6Z" fill="#da7d7e"/>
  </>;
}

// Morning sun over a corner café.
function Street({ id }: ArtProps) {
  return <>
    <defs>
      <linearGradient id={id + 'sky'} x2=".27" y2="1">
        <stop stopColor="#c9e5e8"/><stop offset=".64" stopColor="#f5f3cb"/>
      </linearGradient>
      <linearGradient id={id + 'mist'}>
        <stop offset=".12" stopColor="#fbf6e8"/><stop offset=".41" stopColor="#f8f6e8" stopOpacity=".84"/>
        <stop offset=".7" stopColor="#f8f6e8" stopOpacity="0"/>
      </linearGradient>
      <g id={id + 'leaves'}>
        <circle cx="-9" r="8" fill="#69927d"/><circle cy="-6" r="10" fill="#a7c17e"/>
        <circle cx="8" cy="3" r="8" fill="#88af73"/><circle cy="5" r="7" fill="#789e70"/>
        <path d="m-5-11 7-4m4 13 6 3m-22 1 3-4" stroke="#d9df9e" strokeWidth="2"/>
      </g>
    </defs>
    <rect width="396" height="170" fill={`url(#${id}sky)`}/>
    <path d="M104 52q20-14 58-9 14-18 34-9 29-24 46 2 24 1 25 14Z" fill="#fffaf0"/>
    <path d="m0 106 115-23 17 12 29-16 60 24h71v29H0Z" fill="#93b8b8"/>
    <path d="M0 126h396v44H0Z" fill="#ecdbb9"/>
    <path d="M188 130h131l-80 40h-93Z" fill="#faeccc"/>
    <path d="m172 132 64-3-12-5h-39Zm62-3 99 1-35 40h-93Z" fill="#aec4b9"/>
    <path d="M240 121V14m-9 8h17m-16 5h14m-81-23q34 23 76 17 39 12 80-3m-80 9q51 14 94 0m-185-7q54 17 90 8" fill="none" stroke="#6f908b" strokeWidth="1.1"/>
    <path d="M196 127v-27h20v25m-53 3V88h24v39" fill="#f5eada"/>
    <path d="M172 95v20m33-10v14" stroke="#acccc7" strokeWidth="8"/>
    <path d="M267 135V0h129v144Z" fill="#ffecce"/>
    <path d="M265 0h13v136l-13-2Zm9 42h122v33l-92 26Z" fill="#dfb394"/>
    <path d="M279 37V1h29v36Zm45 0V1h54v36Z" fill="#80a3a2"/>
    <path d="M293 1v36m58-36v36m-84-7h129" stroke="#faf0d9" strokeWidth="3"/>
    <path d="M265 36h131m-131 4h131" stroke="#699087" strokeWidth="2"/>
    <path d="M277 137V65h33v73Zm42-28V67h74v48Z" fill="#497c73"/>
    <path d="M282 112V73h23v40Zm40-4V71h65v41Z" fill="#86b2ae"/>
    <path d="m282 94 23-19v12l-23 21Zm40 4 31-27h21l-44 37h-8Zm33 11 32-32v6l-26 26Z" fill="#c6e3d5"/>
    <path d="M344 69v41m21-41v42" stroke="#497c73" strokeWidth="3"/>
    <path d="M284 123h19m2-18v6" stroke="#e2bf7f" strokeWidth="2.6"/>
    <path d="m267 46-13 19v5h142V46Z" fill="#ffffec"/>
    <path d="m267 46-13 18v5q6 9 13 0v-5l11-18Zm23 0-10 18v5q7 9 14 0v-5l7-18Zm23 0-5 18v5q7 9 14 0v-5l3-18Zm25 0-2 18v5q7 9 14 0v-5l-1-18Zm24 0 2 18v5q6 9 13 0v-5l-3-18Zm24 0 5 18v5l5 4V46Z" fill="#d87558"/>
    <path d="M254 65h142" stroke="#bd6c52" strokeWidth="1.2"/>
    <path d="M253 149h143v22H218Zm42-8h101v7h-118" fill="#e2ba8c"/>
    <g stroke="#516c62" fill="none" strokeWidth="1.9">
      <circle cx="305" cy="142" r="12"/><circle cx="341" cy="142" r="12"/>
      <path d="m305 142 12-13 8 14-20-1m19 0 10-18m7 18-10-26h8m-22 14-4-7m-5 0h9"/>
    </g>
    <path d="M335 119h13l-3 8h-7Z" fill="#b88956"/>
    <path d="M360 132h25l-4 21h-17Z" fill="#be7258"/>
    <use href={'#'+id+'leaves'} transform="translate(374 124) scale(1.1)"/>
    <use href={'#'+id+'leaves'} transform="translate(393 105) scale(1.6)"/>
    <use href={'#'+id+'leaves'} transform="translate(257 116) scale(.93)"/>
    <use href={'#'+id+'leaves'} transform="translate(242 124) scale(.6)"/>
    <use href={'#'+id+'leaves'} transform="translate(368 2) scale(1.8)"/>
    <use href={'#'+id+'leaves'} transform="translate(393 22) scale(1.4)"/>
    <rect width="396" height="170" fill={`url(#${id}mist)`}/>
  </>;
}

function Skyline({ id }: ArtProps) {
  return <>
    <defs>
      <radialGradient id={id + 'neon'} cx=".74" cy=".66" r=".63">
        <stop stopColor="#ff99a3"/><stop offset=".37" stopColor="#6b579e"/>
        <stop offset="1" stopColor="#192340"/>
      </radialGradient>
      <linearGradient id={id + 'gate'} x2="0" y2="1">
        <stop stopColor="#86e9ff"/><stop offset=".53" stopColor="#e2d9ff"/>
        <stop offset="1" stopColor="#ef9ab8"/>
      </linearGradient>
      <pattern id={id+'windows'} patternUnits="userSpaceOnUse" width="13" height="19">
        <path d="M1 1h2M1 4h2M6 7h5M2 13h7M6 16h5" stroke="#63cddf"/>
        <path d="M7 1h4M2 7h2" stroke="#e78db2"/>
      </pattern>
    </defs>
    <rect width="396" height="170" fill={`url(#${id}neon)`}/>
    <g fill="none" stroke={`url(#${id}gate)`}>
      <circle cx="284" cy="71" r="53" strokeWidth=".6"/>
      <circle cx="284" cy="71" r="47" strokeWidth="5" strokeDasharray="50 6 66 4"/>
      <circle cx="284" cy="71" r="40" strokeWidth="1.25" strokeDasharray="25 5"/>
    </g>
    <path d="M240 68h89m-73 7h49m-66 9h32m26-46h27m-64 12h-49" stroke="#eba0cb" opacity=".5"/>
    <path d="m151 116 8-26h21l7-14 9 9 18-4 6-23h16v37h11V81h12V32l6 14v33h5V68h9v23h7v-4h8V71h10V44h7v40h15l7-15h39v57H150Z" fill="#44356f"/>
    <path d="M139 139v-25h30V91h25V64h12V41h4v23h9v19h7v32h13V95h15v17h8v-9h14v19h19V98h22V58h20V34h14V0h45v152Z" fill="#1c2446"/>
    <path d="M175 116V97h13v18Zm25-45h14v46h-14Zm49 28h-7v19h7Zm53 3h10v20h-10Zm22-35h10v45h-10Zm23-25h31v62h-31Z" fill={`url(#${id}windows)`}/>
    <path d="M198 115V70h17m37 27v16m68-46v36m15-58h21V7m19 20v73" stroke="#74e7f6" strokeWidth="1.8" fill="none"/>
    <path d="M223 116V86m125-45v55m21-82v30" stroke="#f983c7" strokeWidth="3"/>
    <path d="m71 170 166-56 70-1 89-18v75Z" fill="#161d38"/>
    <path d="M127 160 396 90m-189 80 189-74" stroke="#676299" strokeWidth="3"/>
    <path d="M157 149 396 91M237 170l159-69" stroke="#6fe7ff" strokeWidth="1.1"/>
    <path d="m257 119-22 7-4-3 24-15 75-19 8 8Z" fill="#a0b8e7"/>
    <path d="m242 120 15-10 76-19" stroke="#1f426d" strokeWidth="3"/>
    <path d="m199 134 56-17m19-4 62-17m-40 70 100-33" stroke="#ff86ab" strokeWidth="2.6"/>
    <path d="m374 37 22-9v142h-31l10-39Z" fill="#10182c"/>
    <path d="M379 41v59m11-57v21m-6 28v20" stroke="#5da7d6" strokeWidth=".85"/>
    <path d="m197 20 2 2-2 1-1-2ZM304 9h2v2h-2ZM231 46h2v2h-2ZM370 11h2v2h-2Z" fill="#a8eaff"/>
  </>;
}

function Citadel({ id }: ArtProps) {
  return <>
    <defs>
      <linearGradient id={id + 'parchment'} x2=".75" y2="1">
        <stop stopColor="#ecdbb4"/><stop offset=".62" stopColor="#f8efd5"/><stop offset="1" stopColor="#debc82"/>
      </linearGradient>
      <g id={id + 'turret'}>
        <path d="M-8 0H8L9 52H-9Z" fill="#edcc93"/>
        <path d="M2 0h6l1 52H3Z" fill="#bf915e" stroke="none"/>
        <path d="M-11 0 0-29 11 0Z" fill="#587074"/>
        <path d="M-10 0h20l-1 4H-9Z" fill="#e7c38f"/>
        <path d="M0-23v-14l12 3-12 4" fill="#a84533"/>
        <path d="M-4 19v-7q2-8 4 0v7Z" fill="#715338"/>
      </g>
      <path id={id+'fir'} d="M0 0-4 10l2-1-5 9 4-1-6 13h18L3 17l4 1-5-9 2 1Z"/>
    </defs>
    <rect width="396" height="170" fill={`url(#${id}parchment)`}/>
    <circle cx="249" cy="72" r="39" fill="#e7ad53" opacity=".78"/>
    <circle cx="249" cy="72" r="46" stroke="#c69347" fill="none" strokeWidth=".8" strokeDasharray="3 2"/>
    <path d="M183 117 220 73l26 23 28-26 23 17 38-57 26 43 32-62 6 22v73Z" fill="#c7b087"/>
    <path d="m194 112 26-39 16 18-15-8-5 10-1-9Zm177-54 22-47 6 22-9-8-3 14-1-7Z" fill="#fbebc6"/>
    <path d="M132 150 257 101l-14-8 10 4 81-16 9 7 53-25v108H113Z" fill="#a1a184"/>
    <g stroke="#724427" strokeWidth=".9" strokeLinejoin="round">
      <use href={'#'+id+'turret'} transform="translate(269 69) scale(.73)"/>
      <use href={'#'+id+'turret'} transform="translate(300 42)"/>
      <use href={'#'+id+'turret'} transform="translate(326 63) scale(.9)"/>
      <path d="M270 76h55v33h-55Z" fill="#d5af72"/>
      <path d="m268 77 23-22 20 21h18l-6-9h-21l9 10Z" fill="#455c60"/>
      <path d="M276 77h30v23h-30Z" fill="#f8dcaa"/>
      <path d="M287 96V84q4-7 8 0v12Z" fill="#775535"/>
      <use href={'#'+id+'turret'} transform="translate(257 90) scale(.65)"/>
      <use href={'#'+id+'turret'} transform="translate(339 86) scale(.68)"/>
      <path d="M260 118V97h11v-4h7v4h7v-4h7v4h7v-4h7v4h7v-4h7v4h7v-4h7v24Z" fill="#edcb8e"/>
      <path d="M287 118v-9q7-12 14 0v9Z" fill="#583a29"/>
    </g>
    <path d="m167 170 65-48 35-9 25 4 40-5 64 8v50Z" fill="#787f65"/>
    <path d="m271 170 55-22-47-12 11-19h7l-9 15 67 12-42 26Z" fill="#ead8aa"/>
    <g fill="#404e46">
      <use href={'#'+id+'fir'} transform="translate(256 119)"/>
      <use href={'#'+id+'fir'} transform="translate(237 108) scale(1.45)"/>
      <use href={'#'+id+'fir'} transform="translate(215 134)"/>
      <use href={'#'+id+'fir'} transform="translate(376 51) scale(2.8)"/>
      <use href={'#'+id+'fir'} transform="translate(357 93) scale(1.6)"/>
      <use href={'#'+id+'fir'} transform="translate(396 89) scale(2.8)"/>
      <path d="m140 170 67-15 54-9 19 10-20 14Zm189 0 47-49 24 17v32Z"/>
    </g>
    <path d="M187 45q6-1 9 3 2-6 7-7m-16-12q6-1 10 4 3-8 10-9m1 29q5-1 8 2 1-4 6-5" fill="none" stroke="#764e31" strokeWidth="1.1"/>
    <PaperGrain id={id} opacity={.14}/>
  </>;
}

const artByScene = {
  ink: SnowInn, case: Elevator, shade: Torii, love: Station,
  daily: Street, cyber: Skyline, fantasy: Citadel,
} satisfies Record<Atmosphere, React.FC<ArtProps>>;
