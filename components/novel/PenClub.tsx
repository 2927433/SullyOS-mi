import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {BookOpen,Books,CaretRight,ChatCircleText,EnvelopeSimple,Feather,MaskHappy,NotePencil,PaperPlaneTilt,Planet,Plus,Storefront,Users} from '@phosphor-icons/react';
import {useOS} from '../../context/OSContext';
import {useLocalBackHandler} from '../../hooks/useLocalBackHandler';
import {PEN_CHANGED,penNames,listPenWorks,penLength,removePenWork,sealed,updatePenWork,type PenMode,type PenWork} from '../../utils/penShelf';
import {AutoDesk} from './PenSettings';
import PenReader from './PenReader';
import PenCompose from './PenCompose';
import monkey from './monkey-editor.svg';

const pages=[['home','编辑部',Storefront],['books','我的书架',Books],['auto','自由来稿',EnvelopeSimple],['library','角色库',Users]] as const;
type Tab='home'|'books'|'auto';
const options=[['theater','小剧场','独立番外',MaskHappy],['parallel','平行世界','换个相遇',Planet],
    ['anonymous','匿名投稿','猜猜作者',EnvelopeSimple],['book','一起写书','新建手稿',NotePencil]] as const;
const filters=[['all','全部'],['book','共创'],['theater','小剧场'],['request','点梗'],['parallel','平行世界'],['anonymous','匿名'],['auto','自由来稿']] as const;
const headings={home:'笔友会',auto:'自由来稿',books:'我的书架',read:'读稿室',edit:'编辑稿件',...{theater:'小剧场',request:'写给我看',parallel:'平行世界',anonymous:'匿名投稿'}};
const problem=(e:unknown)=>e instanceof Error?e.message:'暂时无法保存，请稍后重试';
type Props={header:(name:string,id?:string)=>React.ReactNode;settings:(id?:string)=>void;
    library:()=>void;create:()=>void;write:(id:string)=>void;deleteBook:(id:string)=>void;
    tab:Tab;select:(tab:Tab)=>void};
export default function PenClub({header,settings,library,create,write,deleteBook,tab,select}:Props){
    const {novels,characters,addToast}=useOS();
    const [works,list]=useState<PenWork[]>();
    const [err,fail]=useState('');
    const [query,search]=useState('');
    const [filter,pick]=useState<string>('all');
    const [limit,more]=useState(20);
    const [mode,draft]=useState<PenMode>();
    const [reader,show]=useState<PenWork>();
    const [editing,edit]=useState<PenWork>();
    const [removing,remove]=useState(false);
    const scroll=useRef<HTMLElement>(null);
    const offset=useRef(0);
    const book=reader&&(works?.find(w=>w.id===reader.id)||reader);
    const page=editing?'edit':reader?'read':mode||tab;
    const audience=book&&!sealed(book)?book.castId||book.authorId:undefined;
    const nested=!!reader||!!mode;
    useEffect(()=>{
        let alive=true,serial=0;
        function load(){
            const seq=++serial;
            listPenWorks(novels).then(rows=>{
                if(!alive||seq!==serial)return;
                list(rows);fail('');
            }).catch(e=>{if(alive)fail(problem(e));});
        }
        load();window.addEventListener(PEN_CHANGED,load);window.addEventListener('focus',load);
        return ()=>{alive=false;window.removeEventListener(PEN_CHANGED,load);window.removeEventListener('focus',load);};
    },[novels]);
    useLayoutEffect(()=>{if(scroll.current)scroll.current.scrollTop=nested?0:offset.current;},[page]);
    useEffect(()=>{more(20);},[query,filter]);
    const close=useCallback(()=>{edit(undefined);show(undefined);draft(undefined);remove(false);},[]);
    useLocalBackHandler(()=>{
        if(removing)remove(false);
        else if(editing)edit(undefined);
        else if(nested)close();
        else if(tab!=='home'){offset.current=0;select('home');}
        else return false;
        return true;
    },20);
    const compose=(m:PenMode)=>{offset.current=scroll.current?.scrollTop||0;draft(m);};
    const read=(w:PenWork)=>{if(!nested)offset.current=scroll.current?.scrollTop||0;show(w);draft(undefined);};
    const enter=(t:Tab)=>{offset.current=0;select(t);if(scroll.current)scroll.current.scrollTop=0;};
    const byline=(w:PenWork)=>sealed(w)?'匿名作者':w.mode==='theater'?'独立番外':w.mode==='book'?'共创手稿':
        characters.find(c=>c.id===w.authorId)?.name||'未署名';
    const filtered=(works||[]).filter(w=>(filter==='all'||filter===w.mode||(filter==='anonymous'&&w.anonymous))&&
        (w.title+' '+byline(w)).toLowerCase().includes(query.toLowerCase().trim()));
    const row=(w:PenWork)=>{
        const original=w.mode==='book'?novels.find(b=>b.id===w.id):null;
        return <section className="pn-entry" key={w.id}>
            <button className="pn-row pn-left" onClick={()=>original?write(original.id):read(w)}>
                <span className={'pn-cover '+(sealed(w)?'anonymous':w.mode)}>
                    {original?.coverImage?<img src={original.coverImage} alt=""/>:<>{sealed(w)?<EnvelopeSimple size={22}/>:w.mode==='theater'?<MaskHappy size={25}/>:<Feather size={23}/>}<i/></>}
                </span>
                <span className="pn-grow"><small>{sealed(w)?'待拆封':penNames[w.mode]} · {new Date(w.createdAt).toLocaleDateString('zh-CN')}</small>
                    <strong>{sealed(w)?'一封没有署名的来稿':w.title}</strong>
                    <small>{byline(w)}　{penLength(w.body)} 字{w.comments.length>0?' · '+w.comments.length+' 条评论':''}
                        {!!w.memoryLinks?.length&&<span className="pn-memory-mark">已记入回忆</span>}</small>
                </span>
                <CaretRight size={16}/>
            </button>
            {original&&<div className="pn-row pn-old-tools">
                {w.body&&<button className="pn-text pn-row" onClick={()=>read(w)}><ChatCircleText size={16}/>读者评论</button>}
                <button className="pn-text" onClick={()=>deleteBook(w.id)}>删除</button></div>}
        </section>;
    };
    return <>
        {header(headings[page],audience)}
        <main className="pn-main" ref={scroll}>
            <div className="pn-wrap pn-stack">
                {err&&<p className="pn-warn" role="alert">{err}</p>}
                {page==='home'&&<>
                    <section className="pn-hero">
                        <span className="pn-publisher">PEN CLUB　✦</span>
                        <h2>今天读点什么？</h2>
                        <p>说个梗，请 TA 落笔。</p>
                        <button className="pn-go" onClick={()=>compose('request')}><Feather size={17} weight="duotone"/>写给我看</button>
                        <img src={monkey} alt="抱着钢笔的小猴子编辑"/>
                    </section>
                    <div className="pn-grid">{options.map(([id,title,sub,Icon])=><button key={id} data-kind={id}
                        onClick={()=>id==='book'?create():compose(id)}>
                        <span><Icon size={24} weight="duotone"/></span><div><strong>{title}</strong><small>{sub}</small></div>
                    </button>)}</div>
                    <div className="pn-row"><h2 className="pn-heading pn-grow">最近上架</h2>
                        <button className="pn-row pn-text" onClick={()=>enter('books')}>全部书稿 <CaretRight/></button></div>
                    {works&&works.length>0?<div className="pn-panel pn-list">{works.slice(0,3).map(row)}</div>:
                    <button className="pn-empty pn-stack" onClick={()=>enter('auto')}>
                        <div className="pn-letter"><EnvelopeSimple weight="duotone" size={37}/><Feather size={25}/></div>
                        <strong>给喜欢的作者留个信箱</strong>
                        <small>开启自由来稿，有灵感时 TA 会寄来故事。</small>
                        <span>挑选作者　→</span>
                    </button>}
                </>}
                {page==='books'&&<>
                    <div className="pn-row"><input type="search" className="pn-field pn-grow" placeholder="搜索书名、作者" aria-label="搜索书稿" value={query} onChange={e=>search(e.target.value)}/>
                        <button className="pn-soft" onClick={create}><Plus size={15}/>共创</button></div>
                    <div className="pn-chips">{filters.map(([id,label])=><button key={id} aria-pressed={filter===id} onClick={()=>pick(id)}>{label}</button>)}</div>
                    {filtered.length?<div className="pn-panel pn-list">{filtered.slice(0,limit).map(row)}</div>:
                        <div className="pn-empty pn-stack"><BookOpen size={32}/><p>{query?'没有找到这份稿件。':'这里还没有书稿。'}</p></div>}
                    {filtered.length>limit&&<button className="pn-soft" onClick={()=>more(n=>n+20)}>再翻一页</button>}
                </>}
                {page==='auto'&&<AutoDesk settings={settings}/>}
                {mode&&<PenCompose key={mode} mode={mode} settings={settings} read={read} close={close}/>}
                {book&&!editing&&<PenReader key={book.id} work={book} settings={()=>settings(audience)} edit={()=>edit(book)} close={close}
                    remove={()=>book.memoryLinks?.length?addToast('请先在「管理回忆」撤回这篇故事的记忆，再删除作品。','info'):remove(true)}/>}
                {editing&&<EditWork work={editing} cancel={()=>edit(undefined)} done={updated=>{edit(undefined);show(updated);}}/>}
                {removing&&book&&<RemoveWork title={sealed(book)?'匿名来稿':book.title} cancel={()=>remove(false)} confirm={async()=>{
                    try{await removePenWork(book);close();}catch(e){remove(false);addToast(problem(e),'error');}
                }}/>}
            </div>
        </main>
        {!nested&&<nav aria-label="笔友会导航">{pages.map(([key,name,Icon])=>
            <button key={key} aria-current={tab===key?'page':undefined} onClick={()=>key==='library'?library():enter(key)}>
                <span><Icon size={23} weight={tab===key?'duotone':'regular'}/></span>{name}
            </button>)}</nav>}
    </>;
}

function EditWork({work,done,cancel}:{work:PenWork;done:(w:PenWork)=>void;cancel:()=>void}){
    const [title,name]=useState(work.title),[body,type]=useState(work.body);
    const [error,fail]=useState(''),[saving,set]=useState(false);
    return <>
        <input aria-label="书名" className="pn-field" value={title} onChange={e=>name(e.target.value)}/>
        <textarea aria-label="编辑正文" className="pn-field pn-manuscript" rows={15} value={body} onChange={e=>type(e.target.value)}/>
        {error&&<p className="pn-warn" role="alert">{error}</p>}
        <div className="pn-row"><button className="pn-soft" disabled={saving} onClick={cancel}>取消</button>
            <button disabled={saving} className="pn-go pn-grow" onClick={async()=>{
                set(true);try{done(await updatePenWork(work,{title,body}));}catch(e){fail(problem(e));set(false);}
            }}>保存修改</button></div>
    </>;
}
function RemoveWork({title,cancel,confirm}:{title:string;cancel:()=>void;confirm:()=>void}){
    const dialog=useRef<HTMLDialogElement>(null);
    useLayoutEffect(()=>{const d=dialog.current!;d.showModal();return ()=>d.close();},[]);
    useLocalBackHandler(()=>{cancel();return true;},80);
    return <dialog className="pn-theme pn-sheet" ref={dialog} onCancel={e=>{e.preventDefault();cancel();}}>
        <div className="pn-stack"><h2 className="pn-heading">删除《{title}》？</h2>
            <p>正文和读者评论会一起删除，无法撤销。</p>
            <div className="pn-row"><button className="pn-soft pn-grow" onClick={cancel}>先留着</button><button className="pn-go pn-grow" onClick={confirm}>确认删除</button></div>
        </div>
    </dialog>;
}
