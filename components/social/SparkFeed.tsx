import React, {useState} from 'react';
import {BookmarkSimple, ChatCircle, DotsThree, Heart, Images, MusicNotes, PaperPlaneTilt, Plus, Star, X, ArrowUp, ImageSquare, ArrowClockwise} from '@phosphor-icons/react';
import TokenImg from '../os/TokenImg';
import {isImageValue} from '../../utils/blobRef';
import {sparkPreviewImage} from '../../utils/sparkShare';
import {sparkPicturePrompt, storyActive, type SparkAction} from '../../utils/sparkStore';
import {isSocialChinese,needsSparkTranslation} from '../../utils/sparkTranslations';
import type {SparkAccount, SparkData} from '../../utils/sparkTypes';
import type {SocialComment, SocialPost} from '../../types';

type Actor={handle:string; avatar?:string};
export const elapsed=(at:number,now:number)=>{
  const m=Math.floor((now-at)/60000);
  if(m<=0)return '刚刚';
  if(m<60)return m+' 分钟前';
  if(m<1440)return Math.floor(m/60)+' 小时前';
  return new Date(at).toLocaleDateString('zh-CN',{month:'long',day:'numeric'});
};
export type FeedProps={
  data:SparkData; me:SparkAccount; people:Map<string,SparkAccount>; now:number;
  visit:(id?:string)=>void; follow:(id:string)=>void; detail:(p:SocialPost)=>void;
  story:(p:SocialPost)=>void; create:(story:boolean)=>void;
  action:(p:SocialPost,a:SparkAction)=>Promise<boolean>; tag:(s:string)=>void;
  preview:(p:SocialPost,index:number)=>void; menu:(p:SocialPost)=>void;
  picture:(p:SocialPost,i:number,redraw?:boolean)=>void; share:(p:SocialPost)=>void;
  busy:string; refresh:(p?:SocialPost)=>void;
};
export function Avatar({a,size=34}:{a:Actor;size?:number}){
  const name=a.handle || '·';
  const color=['#ffe9ce','#dfebfb','#f9dce7','#dbf4ea','#ebe4fa'][name.charCodeAt(0)%5];
  return <span className="sp-avatar" style={{width:size,height:size,fontSize:size*.4,background:color}}>
    {isImageValue(a.avatar)?<TokenImg value={a.avatar} alt=""/>:a.avatar || Array.from(name)[0].toUpperCase()}
  </span>;
}
export function StoryStrip({ctx:s}:{ctx:FeedProps}){
  const list=new Map<string,SocialPost>();
  const watched=(p:SocialPost)=>s.data.storyViews.includes(p.id);
  for(const p of s.data.posts){
    if(!p.accountId || !storyActive(p,s.now))continue;
    if(!list.has(p.accountId) || !watched(p))list.set(p.accountId,p);
  }
  const mine=list.get(s.me.id);
  list.delete(s.me.id);
  return <div className="sp-strip">
    <div className="sp-mine">
      <button onClick={()=>mine?s.story(mine):s.create(true)}>
        <span className={'sp-ring '+(!mine?'sp-no-ring':watched(mine)?'sp-watched':'')}><Avatar a={s.me} size={57}/></span>你的动态
      </button>
      <button className="sp-plus" aria-label="发布限时动态" onClick={()=>s.create(true)}><Plus weight="bold" size={14}/></button>
    </div>
    {[...list.values()].sort((a,b)=>Number(watched(a))-Number(watched(b))).map(p=>{
      const actor=s.people.get(p.accountId!) || {handle:p.authorName,avatar:p.authorAvatar};
      return <button key={p.id} onClick={()=>s.story(p)}>
        <span className={'sp-ring '+(watched(p)?'sp-watched':'')}><Avatar a={actor} size={57}/></span>{actor.handle}
      </button>;
    })}
    {!list.size && !mine && <button className="sp-startstory" onClick={()=>s.create(true)}><b>留一刻给今天</b>分享一条 24 小时动态</button>}
  </div>;
}

function Tile({post:p}:{post:SocialPost}){
  if(isImageValue(p.images[0]))return <TokenImg value={p.images[0]} alt={p.title||'照片'} loading="lazy"/>;
  return <span className="sp-tiletext">{p.images[0] || p.title || p.content || p.music || p.poll?.join(' / ') || p.descriptions?.[0]}</span>;
}
export function Grid({posts,ctx:s}:{posts:SocialPost[];ctx:FeedProps}){
  return <div className="sp-grid">{posts.map(p=><button key={p.id} aria-label={p.title||p.content||'查看动态'} onClick={()=>p.story?s.story(p):s.detail(p)}>
    <Tile post={p}/>{p.images.length>1 && <Images size={18} weight="fill"/>}
  </button>)}</div>;
}
export function Person({ctx:s,a,copy}:{ctx:FeedProps;a:SparkAccount;copy?:string}){
  const followed=s.data.follows[s.me.id]?.includes(a.id);
  return <div className="sp-row"><button className="sp-person" onClick={()=>s.visit(a.id)}><Avatar a={a} size={44}/><span><b>{a.handle}</b><small>{copy || a.bio}</small></span></button>
    {a.id!==s.me.id && <button className="sp-pill" onClick={()=>s.follow(a.id)}>{followed?'已关注':'关注'}</button>}
  </div>;
}

function PictureAction({post:p,ctx:s,index,redraw=false}:{post:SocialPost;ctx:FeedProps;index:number;redraw?:boolean}){
  if(s.data.config.pictures==='text' || !sparkPicturePrompt(p,index))return null;
  const waiting=s.busy===p.id+':'+index;
  return <button className={redraw?'sp-redraw':'sp-pill'} disabled={!!s.busy} aria-busy={waiting}
    aria-label={(redraw?'重画':'生成')+'第 '+(index+1)+' 张照片'} onClick={()=>s.picture(p,index,redraw)}>
    {redraw && <ArrowClockwise className={waiting?'sp-spin':''} size={16}/>}
    {waiting?'冲印中…':redraw?'重画':'生成这张照片'}
  </button>;
}

function Gallery({post:p,ctx:s}:{post:SocialPost;ctx:FeedProps}){
  const [pos,set]=useState(0);
  const n=Math.max(p.images.length,p.descriptions?.length||0,s.data.config.pictures==='text'?0:p.prompts?.length||0);
  if(!n)return null;
  return <div className="sp-media">
    <div className="sp-track" onScroll={e=>set(Math.round(e.currentTarget.scrollLeft/(e.currentTarget.clientWidth||1)))}>
      {Array.from({length:n},(_,i)=>{
        const v=p.images[i];
        if(isImageValue(v))return <div key={i} className="sp-slide">
          <button className="sp-fullphoto" aria-label="查看大图" onClick={()=>s.preview(p,i)}>
            <TokenImg value={v} loading="lazy" alt={p.descriptions?.[i] || p.title || '动态照片'} draggable={false}/>
          </button>
          <PictureAction post={p} ctx={s} index={i} redraw/>
        </div>;
        return <div key={i} className={'sp-slide sp-blank'+(v?' sp-emoji':'')}><span>{sparkPreviewImage(v) || p.descriptions?.[i] || <ImageSquare size={36}/>}</span>
          {!v && <PictureAction post={p} ctx={s} index={i}/>}
        </div>;
      })}
    </div>
    {n>1 && <><span className="sp-count">{pos+1}/{n}</span><div className="sp-dots">{Array.from({length:n},(_,i)=><i key={i} className={pos===i?'on':''}/>)}</div></>}
  </div>;
}

function Translation({item}:{item:SocialPost|SocialComment}){
  const [open,setOpen]=useState(true);
  const value=typeof item.translation==='string' && item.translation.trim();
  if(!value || value===item.content.trim() || !isSocialChinese(value))return null;
  return <>
    {open && <p className="sp-translation" lang="zh-Hans">{value}</p>}
    <button type="button" className="sp-translate" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'收起翻译':'查看翻译'}</button>
  </>;
}

export function Post({post:p,ctx:s,detail=false}:{post:SocialPost;ctx:FeedProps;detail?:boolean}){
  const a=s.people.get(p.accountId||'');
  const actor=a || {handle:p.authorName,avatar:p.authorAvatar};
  const following=a && s.data.follows[s.me.id]?.includes(a.id);
  const live=s.data.posts.find(t=>t.accountId===a?.id && !!a && storyActive(t,s.now));
  const locked=p.story && !storyActive(p,s.now);
  const votes=Object.values(p.votes||{});
  return <article className="sp-post">
    <div className="sp-row">
      <button onClick={()=>live?s.story(live):s.visit(a?.id)} aria-label={actor.handle} className={live?'sp-ring '+(s.data.storyViews.includes(live.id)?'sp-watched':''):''}><Avatar a={actor} size={34}/></button>
      <button className="sp-person" onClick={()=>s.visit(a?.id)}><span><b>{actor.handle}</b><small>{elapsed(p.timestamp,s.now)}{p.music && <>　<MusicNotes size={12}/> {p.music}</>}</small></span></button>
      {a && !following && s.me.id!==a.id && <button className="sp-follow" onClick={()=>s.follow(a.id)}>关注</button>}
      <button aria-label="动态选项" onClick={()=>s.menu(p)}><DotsThree size={24} weight="bold"/></button>
    </div>
    <Gallery key={p.id} post={p} ctx={s}/>
    {!locked && <div className="sp-actions">
      <button aria-label={p.isLiked?'取消点赞':'点赞'} className={p.isLiked?'liked':''} onClick={()=>s.action(p,{type:'like'})}><Heart weight={p.isLiked?'fill':'regular'}/>{p.likes || ''}</button>
      <button aria-label="评论" onClick={()=>{
        if(detail)document.querySelector<HTMLInputElement>('.sp-detail .sp-type input')?.focus();
        else s.detail(p);
      }}><ChatCircle/>{p.comments.length||''}</button>
      <button aria-label="转发到私聊" onClick={()=>s.share(p)}><PaperPlaneTilt/></button>
      {!p.story && <button aria-label={p.isCollected?'取消收藏':'收藏'} onClick={()=>s.action(p,{type:'save'})}><BookmarkSimple weight={p.isCollected?'fill':'regular'}/></button>}
    </div>}
    <div className="sp-caption">
      {p.title && <strong>{p.title}</strong>}
      {p.content && <div className={detail?'':'sp-clamp'} onClick={()=>!detail && s.detail(p)}><b>{actor.handle}</b>　{p.content}</div>}
      {p.tags.map(tag=><button key={tag} onClick={()=>s.tag(tag)}>#{tag}</button>)}
      <Translation key={p.id} item={p}/>
      {p.poll?.map((option,i)=><button key={i} className="sp-choice" disabled={locked || p.votes?.[s.me.id]!==undefined} onClick={()=>s.action(p,{type:'vote',option:i})}>
        {p.votes?.[s.me.id]===i?'✓ ':''}{option} <span>{votes.filter(x=>x===i).length} 票</span>
      </button>)}
      {detail && !!p.likedBy?.length && <div className="sp-likes"><Heart size={14}/> {p.likedBy.map(key=>s.people.get(key)).map((a,i)=>a && <button key={i} onClick={()=>s.visit(a.id)}>{a.handle}</button>)}</div>}
      {!detail && !!p.comments.length && <button className="sp-more" onClick={()=>s.detail(p)}>查看全部 {p.comments.length} 条评论</button>}
    </div>
  </article>;
}
export function Thread({post:p,ctx:s}:{post:SocialPost;ctx:FeedProps}){
  const [reply,setReply]=useState<SocialComment>();
  const [text,setText]=useState('');
  const [waiting,setWaiting]=useState(false);
  const locked=p.story && !storyActive(p,s.now);
  const missing=needsSparkTranslation(p) || p.comments.some(needsSparkTranslation);
  const byId=new Map(p.comments.map(c=>[c.id,c]));
  const root=(c:SocialComment)=>{
    let parent=c;
    for(let n=0;parent.replyTo && byId.has(parent.replyTo) && n<p.comments.length;n++) parent=byId.get(parent.replyTo)!;
    return parent.id;
  };
  const rows=new Map<string,SocialComment[]>();
  for(const c of p.comments){const id=root(c);if(!rows.has(id))rows.set(id,[]);rows.get(id)!.push(c);}
  return <>
    <div className="sp-row"><b>评论 · {p.comments.length}</b>
    {!locked && <button className="sp-pill" disabled={!!s.busy} onClick={()=>s.refresh(p)}><ArrowClockwise/> {s.busy==='feed'?'更新中':missing?'看新回应并补译':'看看新回应'}</button>}</div>
    {[...rows.values()].flat().map(c=>{
      const liked=c.likedBy?.includes(s.me.id), to=c.replyTo && byId.get(c.replyTo), a=s.people.get(c.accountId || '');
      const name=a?.handle || c.authorName;
      return <div className={'sp-reply '+(to?'child':'')} key={c.id}>
        <button onClick={()=>s.visit(a?.id)}><Avatar a={a || {handle:name,avatar:c.authorAvatar}} size={29}/></button>
        <div><b>{name}</b>{to && <small>　回复 {to.authorName}</small>}<p>{c.content}</p>
          <Translation key={c.id} item={c}/>
          {!locked && <><button onClick={e=>{
            setReply(c);
            e.currentTarget.closest('.sp-detail')?.querySelector<HTMLInputElement>('.sp-type input')?.focus();
          }}>回复</button>
          {(c.accountId===s.me.id || p.accountId===s.me.id) && <button onClick={()=>{if(window.confirm('删除这条评论和下面的回复？'))void s.action(p,{type:'deleteComment',commentId:c.id});}}>删除</button>}</>}
        </div>
        {!locked && <button className={liked?'liked':''} aria-label="赞评论" onClick={()=>s.action(p,{type:'likeComment',commentId:c.id})}><Heart weight={liked?'fill':'regular'} size={17}/>{c.likes||''}</button>}
      </div>;
    })}
    {!locked && <form className="sp-type" onSubmit={async e=>{
      e.preventDefault();if(waiting || !text.trim())return;
      setWaiting(true);
      if(await s.action(p,{type:'comment',content:text,replyTo:reply?.id})){setText('');setReply(undefined);}
      setWaiting(false);
    }}>
      {reply && <button type="button" onClick={()=>setReply(undefined)}>回复 {reply.authorName} <X/></button>}
      <div><Avatar a={s.me} size={32}/><input value={text} maxLength={1200} onChange={e=>setText(e.target.value)} placeholder={'以 '+s.me.handle+' 评论…'}/><button disabled={!text.trim()||waiting} aria-label="发送评论"><ArrowUp size={20} weight="bold"/></button></div>
    </form>}
  </>;
}

export function Story({post:p,ctx:s,close}:{post:SocialPost;ctx:FeedProps;close:()=>void}){
  const a=s.people.get(p.accountId||'') || {handle:p.authorName,avatar:p.authorAvatar};
  const active=storyActive(p,s.now);
  const list=s.data.posts.filter(t=>t.accountId===p.accountId && t.story &&
    (active?storyActive(t,s.now):t.accountId===s.me.id||t.highlight)).reverse();
  const i=list.findIndex(t=>t.id===p.id);
  return <div className="sp-story">
    <div className="sp-steps">{list.map((t,j)=><button onClick={()=>s.story(t)} key={t.id} aria-label={'第 '+(j+1)+' 条'} className={j<=i?'on':''}/>)}</div>
    <div className="sp-row"><button className="sp-person" onClick={()=>s.visit(p.accountId)}><Avatar a={a}/><b>{a.handle}</b><small>{elapsed(p.timestamp,s.now)}</small></button><button aria-label="关闭" onClick={close}><X size={25}/></button></div>
    <div className="sp-storymain">
      {isImageValue(p.images[0]) && <TokenImg value={p.images[0]} alt=""/>}
      <button aria-label="上一条" onClick={()=>i>0?s.story(list[i-1]):close()}/><button aria-label="下一条" onClick={()=>list[i+1]?s.story(list[i+1]):close()}/>
      <section>{p.music && <small><MusicNotes/> {p.music}</small>}
        <p>{p.content || p.descriptions?.[0]}</p>
        <Translation key={p.id} item={p}/>
        {(active || p.highlight) && <PictureAction post={p} ctx={s} index={0} redraw={!!p.images[0]}/>}
        {p.poll?.map((option,k)=><button key={k} disabled={!active||p.votes?.[s.me.id]!==undefined} onClick={()=>s.action(p,{type:'vote',option:k})}>{p.votes?.[s.me.id]===k?'✓ ':''}{option} · {Object.values(p.votes||{}).filter(v=>v===k).length}</button>)}
      </section>
    </div>
    <div className="sp-row">
      {p.accountId===s.me.id && <button onClick={()=>s.action(p,{type:'highlight'})}><Star weight={p.highlight?'fill':'regular'}/> {p.highlight?'已精选':'加入精选'}</button>}
      <button onClick={()=>s.detail(p)}>{active?'回应':'详情'}</button>
      {active && <button aria-label="赞限时动态" onClick={()=>s.action(p,{type:'like'})}><Heart size={24} weight={p.isLiked?'fill':'regular'}/></button>}
      <button aria-label="选项" onClick={()=>s.menu(p)}><DotsThree size={25}/></button>
    </div>
  </div>;
}
