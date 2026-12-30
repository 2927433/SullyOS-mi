import React,{useEffect,useRef,useState} from 'react';
import {Bookmarks,CaretRight,Check,Feather,PaperPlaneTilt,Ticket} from '@phosphor-icons/react';
import {useOS} from '../../context/OSContext';
import {useLocalBackHandler} from '../../hooks/useLocalBackHandler';
import {penGenerate,resolvePenApi,type PenStory} from '../../utils/penApi';
import {createPenWork,penLength,pickAuthor,type PenMode,type PenWork} from '../../utils/penShelf';
import {PenAvatar} from './PenSettings';

const samples={
    theater:['日常温馨','雨夜的便利店','互换一天'],
    request:['藏进书里的信','没说出口的话','一杯奶茶'],
    parallel:['旧书店初遇','如果没有手机','月球上的末班车'],
    anonymous:['无名来信','房间里的秘密','夏日余温'],
};
const ideas={
    theater:['写一个独立番外。周末，user 和 char 各自悄悄准备了早餐，直到两个人端着盘子在门口撞见。写出各自藏不住的小动作，标题自拟。','一场大雨把 user 和 char 困在深夜的便利店。以收银员的视角，写一个只发生在雨停前的小剧场。','如果 user 和 char 互换了一天身体，睡醒后要怎样把这一天过完？用第三人称写一篇轻喜剧。'],
    request:['请写一个关于旧书的故事。多年后，一封没寄出去的信从书页间掉了出来。','写一场告别，最想说的那句话直到结尾也没人说出口。','请从一张印错了名字的奶茶小票开始写。'],
    parallel:['如果我们是旧书店的店员和常客，第一次认识彼此会是什么样子？','在没有手机的年代，我们只靠明信片联系。有天一张没有署名的卡片寄到了。','假如我们在月球上错过了末班车，距离天亮还有很久。'],
    anonymous:['一封只写了一个字的信被退回，收信人却亲自找上门来。','搬进新家的第一天，墙上挂着一把打不开任何门的钥匙。','以夏天结束前的一次见面为题，自拟内容。'],
};
type Draft={text:string;words:string;id:string;pool:string[]|null;extra:string};
const key=(mode:PenMode)=>'sully:novel:draft:'+mode;
function draft(mode:PenMode,id:string):Draft{
    const empty={text:'',words:'',id:mode==='theater'?'':id,pool:null,extra:''};
    try{
        const data=JSON.parse(localStorage.getItem(key(mode))||'null');
        if(!data||!['text','words','id','extra'].every(k=>typeof data[k]==='string')||
            (data.pool!==null&&(!Array.isArray(data.pool)||data.pool.some((s:unknown)=>typeof s!=='string'))))return empty;
        return data as Draft;
    }catch{return empty;}
}
const failText=(e:unknown)=>e instanceof Error?e.message:'暂时没能收稿，请稍后重试';
type Props={mode:PenMode;settings:(id?:string)=>void;read:(work:PenWork)=>void;close:()=>void};
export default function PenCompose({mode,settings,read,close}:Props){
    const {characters,activeCharacterId,userProfile,apiPresets}=useOS();
    const [form,set]=useState(()=>draft(mode,activeCharacterId||characters[0]?.id||''));
    const [notice,warn]=useState('');
    const [waiting,wait]=useState(false);
    const [error,fail]=useState('');
    const [pending,hold]=useState<{story:PenStory;id?:string}>();
    const [query,search]=useState('');
    const [confirm,ask]=useState(false);
    const current=useRef<AbortController|null>(null);
    const theater=mode==='theater',anon=mode==='anonymous';
    const people=characters.filter(c=>c.name.toLowerCase().includes(query.toLowerCase().trim()));
    const included=characters.filter(c=>form.pool===null||form.pool.includes(c.id)).map(c=>c.id);
    const selected=characters.find(c=>c.id===form.id);
    const recipient=anon?undefined:selected?.id;
    const mounted=useRef(true);
    useEffect(()=>{
        mounted.current=true;
        return ()=>{mounted.current=false;current.current?.abort();};
    },[]);
    useLocalBackHandler(()=>{
        if(confirm)ask(false);
        else if(waiting)current.current?.abort();
        else if(pending)ask(true);
        else return false;
        return true;
    },40,confirm||waiting||!!pending);
    function patch(delta:Partial<Draft>){
        const n={...form,...delta};set(n);fail('');
        try{localStorage.setItem(key(mode),JSON.stringify(n));warn('');}catch{warn('暂时无法保存草稿，请先复制好指令。');}
    }
    async function send(){
        if(current.current)return;
        if(!pending){
            if(!form.text.trim()&&theater)return fail('请写下小剧场指令。');
            if(form.words&&(!Number.isInteger(+form.words)||+form.words<1||+form.words>50000))return fail('请填写 1 到 50000 之间的字数，或留空。');
            if(anon&&!included.length)return fail('请至少选择一位投稿人。');
            if(!anon&&!selected&&(!theater||form.id))return fail('请重新选择角色。');
            try{resolvePenApi(apiPresets);}catch{settings(recipient);return;}
        }
        const id=pending?pending.id:anon?pickAuthor(included):recipient;
        const char=characters.find(c=>c.id===id);
        const ctrl=new AbortController();
        current.current=ctrl;wait(true);fail('');
        const instruction=form.text.trim(),context=form.extra.trim()||undefined,words=Number(form.words)||undefined;
        try{
            const story=pending?.story||await penGenerate({mode,user:userProfile,char,presets:apiPresets,signal:ctrl.signal,
                instruction,context,words});
            if(!story||ctrl.signal.aborted)return;
            hold({story,id});
            const work=await createPenWork({mode,title:story.title,body:story.body,truncated:story.truncated,words,context,
                instruction,authorId:theater?undefined:id,castId:theater?id:undefined,candidates:anon?included:undefined},
                ()=>!ctrl.signal.aborted);
            try{localStorage.removeItem(key(mode));}catch{}
            if(mounted.current)read(work);
        }catch(e){if(mounted.current&&!ctrl.signal.aborted)fail(failText(e));}
        finally{current.current=null;if(mounted.current)wait(false);}
    }
    return <>
        <div className="pn-ticket pn-row"><span>{theater?<Ticket size={28} weight="duotone"/>:<Feather size={26} weight="duotone"/>}</span>
            <div className="pn-grow"><strong>{theater?'AI 执笔 · 独立番外':anon?'拆信前，先猜猜是谁':mode==='parallel'?'换一种人生，再相遇一次':'你来点梗，TA 来写'}</strong>
                <small>{theater?'角色只出演。番外单独收藏，不接入正篇和私聊。':anon?'从选中的作者中随机邀请一位，读完再揭晓。':mode==='parallel'?'保留彼此的性格，换一个故事背景。':'留下一个画面，或者交给作者自由发挥。'}</small>
            </div>
        </div>
        <fieldset className="pn-panel pn-stack" disabled={waiting||!!pending}>
            {anon?<details className="pn-details"><summary>投稿人 · 已选 {included.length} 位</summary>
                <div className="pn-row">
                    <button className="pn-text" onClick={()=>patch({pool:null})}>全选</button>
                    <button className="pn-text" onClick={()=>patch({pool:[]})}>清空</button>
                    <input className="pn-field pn-grow" value={query} aria-label="搜索投稿人" onChange={e=>search(e.target.value)} placeholder="找人"/>
                </div>
                {people.map(c=><label key={c.id} className="pn-row pn-person"><PenAvatar char={c}/><span className="pn-grow">{c.name}</span>
                    <input type="checkbox" checked={included.includes(c.id)} onChange={e=>patch({pool:e.target.checked?[...included,c.id]:included.filter(i=>i!==c.id)})}/>
                </label>)}
            </details>:<label className="pn-label">{theater?'出演角色 · 选填':'执笔人'}
                <select className="pn-field" aria-label={theater?'出演角色':'执笔人'} value={form.id} onChange={e=>patch({id:e.target.value})}>
                    {theater&&<option value="">不选角色，只按指令写</option>}
                    {!selected&&(!theater||form.id)&&<option value={form.id} disabled>请选择角色</option>}
                    {characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
            </label>}
            <div className="pn-row"><label htmlFor="pn-prompt" className="pn-label pn-grow">{theater?'小剧场指令':'灵感便签'}</label><small className="pn-hint">{penLength(form.text)} 字</small></div>
            <textarea className="pn-field pn-manuscript" id="pn-prompt" rows={theater?7:5} value={form.text} onChange={e=>patch({text:e.target.value})}
                placeholder={theater?'粘贴完整指令，写清场景、人物、视角和结局。可以用 user 和 char 代指你们。':'一句话就能开始，也可以留空。'}/>
            {!form.text&&<div className="pn-chips">{samples[mode].map((label,i)=><button key={label} onClick={()=>patch({text:ideas[mode][i]})}>{label}</button>)}</div>}
            {theater&&selected&&<p className="pn-hint">user 是 {userProfile.name}，char 是 {selected.name}。只从档案和世界书取材，不读取私聊。</p>}
            <label className="pn-row pn-label">目标字数
                <input className="pn-field pn-grow" type="number" aria-label="目标字数" inputMode="numeric" min={1} max={50000} value={form.words} onChange={e=>patch({words:e.target.value})} placeholder="跟随指令"/>
            </label>
            {Number(form.words)>=5000&&<p className="pn-hint">单次篇幅取决于模型。若没写完，在文末点续写即可。</p>}
            <details className="pn-details" open={form.extra?true:undefined}><summary>补充素材 · 选填</summary>
                <textarea className="pn-field" aria-label="补充素材" rows={4} placeholder="可以贴一段原文、人物关系或世界设定。" value={form.extra} onChange={e=>patch({extra:e.target.value})}/>
            </details>
            <button className="pn-text pn-row" onClick={()=>settings(recipient)}><Bookmarks size={16}/>文风预设与 API<CaretRight/></button>
        </fieldset>
        {notice&&<p className="pn-hint">{notice}</p>}
        {error&&<p className="pn-warn" role="alert">{error}</p>}
        {pending&&!waiting&&<section className="pn-panel pn-stack"><strong>{pending.story.title}</strong>
            <p>这份稿件还没保存，重试保存不会重新请求。</p><textarea className="pn-field" readOnly rows={6} aria-label="待保存的正文" value={pending.story.body}/>
            {confirm?<button className="pn-soft" onClick={close}>放弃这份稿件并返回</button>:null}
        </section>}
        {waiting?<div className="pn-panel pn-row" role="status"><span className="pn-grow">{pending?'正在收入书架…':'正在落笔，请稍候…'}</span>
            {!pending&&<button className="pn-text" onClick={()=>current.current?.abort()}>取消</button>}</div>
            :<button className="pn-go" onClick={send}>{pending?<Check/>:<PaperPlaneTilt/>}{pending?'重试保存':theater?'写一篇番外':anon?'收一封匿名投稿':'交给 TA 执笔'}</button>}
    </>;
}
