import React, {useEffect, useState} from 'react';
import {parseMarkdownInline} from '../../utils/markdownLite';

type Typesetter = {renderToString:(math:string, options:object)=>string};
let pending:Promise<Typesetter>|undefined;

// index.html already defines the KaTeX import map. Load only for math and leave
// the raw formula readable offline if this optional resource is unavailable.
function typesetter(){
    const lib='katex';
    return pending??=import(/* @vite-ignore */lib).then(m=>m.default||m)
        .catch(e=>{pending=undefined;throw e;});
}
function Formula({value,display=false}:{value:string;display?:boolean}){
    const [math,setMath]=useState<Typesetter>();
    useEffect(()=>{
        let alive=true;
        void typesetter().then(module=>{if(alive)setMath(module);}).catch(()=>{});
        return ()=>{alive=false;};
    },[]);
    if(math){
        try{
            const html=math.renderToString(value,{displayMode:display,throwOnError:false,trust:false,maxSize:20,maxExpand:300});
            return <span className="oc-math" dangerouslySetInnerHTML={{__html:html}}/>;
        }catch{}
    }
    return <code>{value}</code>;
}

function inline(line:string){
    return line.split(/(\$[^$\n]+\$)/).map((part,i)=>part.startsWith('$')&&part.endsWith('$')&&part.length>2
        ?<Formula key={i} value={part.slice(1,-1)}/>
        :<React.Fragment key={i}>{parseMarkdownInline(part).map(({kind,text},j)=>{
            const Tag=kind==='code'?'code':kind==='bold'?'strong':kind==='italic'?'em':'span';
            return <Tag key={j}>{text}</Tag>;
        })}</React.Fragment>);
}
const cells=(row:string)=>row.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());
const separator=(row:string)=>row.includes('|')&&cells(row).every(c=>/^:?-{3,}:?$/.test(c));
function block(text:string){
    if(text.startsWith('```'))return <pre>{text.replace(/^```[^\n]*\n?/, '').slice(0,-3)}</pre>;
    if(text.startsWith('$$')||text.startsWith('\\['))return <Formula display value={text.slice(2,-2)}/>;
    const rows=text.split('\n');
    const blocks:React.ReactNode[]=[];
    for(let i=0;i<rows.length;i++){
        const line=rows[i].trim();
        if(!line)continue;
        if(line.includes('|')&&separator(rows[i+1]||'')){
            const data:string[][]=[];
            i++;
            while(rows[i+1]?.includes('|'))data.push(cells(rows[++i]));
            blocks.push(<div key={i} className="oc-table"><table>
                <thead><tr>{cells(line).map((s,j)=><th key={j}>{inline(s)}</th>)}</tr></thead>
                <tbody>{data.map((row,j)=><tr key={j}>{row.map((s,k)=><td key={k}>{inline(s)}</td>)}</tr>)}</tbody>
            </table></div>);
        }else if(/^#{1,6}\s/.test(line))blocks.push(<h4 key={i}>{inline(line.replace(/^#+\s+/,''))}</h4>);
        else if(line.startsWith('> '))blocks.push(<blockquote key={i}>{inline(line.slice(2))}</blockquote>);
        else blocks.push(<p key={i}>{inline(line.replace(/^[-*] /,'• '))}</p>);
    }
    return blocks;
}

function StudyText({text}:{text:string}){
    return <div className="oc-text">{text.split(/(```[\s\S]*?```|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\])/g)
        .map((part,i)=><React.Fragment key={i}>{block(part)}</React.Fragment>)}</div>;
}

export default React.memo(StudyText);
