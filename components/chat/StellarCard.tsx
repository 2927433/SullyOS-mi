import React, { useState } from 'react';
import type { StellarShare } from '../../utils/stellarChat';

const labels = { daily: '今日星笺', synastry: '双人合盘', quiz: '星座小测试' };

export default function StellarCard({card, selectionMode}: {card: StellarShare; selectionMode?: boolean}) {
    const [expanded, setExpanded] = useState(false);
    const text = card.text.replace(/\*\*(.+?)\*\*/g, '$1').trim();
    const long = text.length > 72 || /\n/.test(text);
    return (
        <article style={{
            width: 'min(17rem,64vw)', maxWidth: '100%', padding: '16px 17px 12px',
            borderRadius: 21, border: '1px solid #e3d9ea', color: '#473e60', overflowWrap: 'anywhere',
            background: 'linear-gradient(140deg,#f2edff,#fffafa 58%,#fff3e8)',
        }}>
            <header style={{display:'flex', alignItems:'center', gap:6, fontSize:12, color:'#765a89'}}>
                <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
                    <path d="M12 3A9 9 0 1 0 21 12C12 16 8 9 12 3Z" fill="#9c87bc"/>
                    <path d="M18 2 19.3 6 23 7 19.3 8 18 12 16.7 8 13 7 16.7 6Z" fill="#ce9764"/>
                </svg>
                <span>星测 · {labels[card.kind]}</span>
                <time style={{marginLeft:'auto', fontSize:11}}>{card.date}</time>
            </header>
            <h3 style={{margin:'10px 0 5px', fontSize:16, fontWeight:700}}>{card.title}</h3>
            <p style={{fontSize:14,lineHeight:1.75,whiteSpace:'pre-wrap',marginBottom:4}}>
                {long && !expanded ? Array.from(text.split('\n')[0]).slice(0,72).join('')+'…' : text}
            </p>
            {long && <button type="button" disabled={selectionMode} aria-expanded={expanded}
                onClick={e=>{e.stopPropagation();setExpanded(!expanded);}}
                style={{color:'#765a89',width:'100%',paddingTop:8,marginTop:6,borderTop:'1px solid #eadfea',fontSize:13}}>
                {expanded ? '收起解读' : '展开解读'}
            </button>}
        </article>
    );
}
