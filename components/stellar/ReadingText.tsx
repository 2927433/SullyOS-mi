import React from 'react';
import { parseMarkdownInline } from '../../utils/markdownLite';

export default function ReadingText({text}:{text:string}) {
    return <div className="st-prose">{text.split(/\r?\n/).map((line,i)=>{
        if(!line.trim()||/^(-{3,}|\*{3,})$/.test(line.trim()))return null;
        const heading=/^#{1,6}\s+/.test(line);
        const value=line.replace(/^#{1,6}\s+/,'').replace(/^\s*[-+*]\s+/,'✧  ');
        const body=parseMarkdownInline(value).map((token,k)=>token.kind==='bold'
            ? <b key={k}>{token.text}</b> : token.kind==='italic' ? <i key={k}>{token.text}</i> : token.text);
        return heading?<h3 key={i}>{body}</h3>:<p key={i}>{body}</p>
    })}</div>
}
