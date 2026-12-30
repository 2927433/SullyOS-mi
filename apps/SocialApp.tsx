import React, {useEffect,useRef,useState,useLayoutEffect} from 'react';
import {ArrowClockwise, ArrowLeft, Bell, BookmarkSimple, CaretDown, Check, ClockCounterClockwise, Compass, GearSix, House, MagnifyingGlass, PlusSquare, SquaresFour, Star, X} from '@phosphor-icons/react';
import {AppID, type CharacterProfile, type SocialPost} from '../types';
import {useLocalBackHandler} from '../hooks/useLocalBackHandler';
import {useAppShortcut} from '../utils/appShortcutLaunch';
import {useOS} from '../context/OSContext';
import {DB} from '../utils/db';
import {actSpark, clearSpark, followSpark, guessSparkAccount, markSparkRead, mySpark, publishSpark, readSparkData, saveSparkConfig, sparkNotices, sparkRank, SPARK_CHANGED, storyActive} from '../utils/sparkStore';
import type {SparkData} from '../utils/sparkTypes';
import {refreshSpark, extractSparkFriends} from '../utils/sparkEngine';
import {sparkShareCard} from '../utils/sparkShare';
import SparkSettings from '../components/social/SparkSettings';
import SparkStudio, {SparkViewer} from '../components/social/SparkStudio';
import {Avatar, Grid, Person, Post, Story, StoryStrip, Thread, elapsed, type FeedProps} from '../components/social/SparkFeed';
import TokenImg from '../components/os/TokenImg';
import {isImageValue} from '../utils/blobRef';
import '../components/social/spark.css';

type Tab='home'|'explore'|'inbox'|'me';
type Route={page:Tab|'legacy'|'detail'|'profile'|'fans'|'following';id?:string;top?:number};
type Panel={type:'spaces'|'settings'|'accounts'|'publish'|'story'|'post'}|{type:'share'|'delete'|'menu'|'guess'|'found'|'miss';id:string};
const label={home:'首页',explore:'探索',inbox:'消息',me:'我的主页',detail:'动态',profile:'主页',fans:'粉丝',following:'关注',legacy:'旧记录'};

export default function SocialApp(){
  const {characters,activeCharacterId,closeApp}=useOS();
  const [space,select]=useState(()=>localStorage.getItem('spark_space_id') || activeCharacterId);
  const char=characters.find(c=>c.id===space) || characters[0];
  return <div className="sp-app">
    {char?<Space key={char.id} char={char} select={id=>{localStorage.setItem('spark_space_id',id);select(id);}}/>:
      <div className="sp-empty">在通讯录添加角色后，就能进入 TA 的世界。<button onClick={closeApp}>返回</button></div>}
  </div>;
}

function Space({char,select}:{char:CharacterProfile;select:(id:string)=>void}){
  const {characters,apiPresets,userProfile,updateCharacter,addWorldbook,closeApp,addToast,setActiveCharacterId,openApp}=useOS();
  const [data,set]=useState<SparkData>();
  const mounted=useRef(true);
  const [failure,error]=useState(false);
  const [legacy,old]=useState<SocialPost[]>([]);
  const [history,route]=useState<Route[]>([{page:'home'}]);
  const [panel,show]=useState<Panel>();
  const [story,watch]=useState('');
  const [zoom,view]=useState<{images:string[];index:number}>();
  const [now,tick]=useState(Date.now);
  const [query,search]=useState('');
  const [section,group]=useState<'posts'|'saved'|'archive'>('posts');
  const [limit,more]=useState(24);
  const [busy,wait]=useState('');
  const [friends,only]=useState(false);
  const [order,sort]=useState<string[]>([]);
  const [round,rerank]=useState(0);
  const [previousRead,read]=useState(0);
  const main=useRef<HTMLDivElement>(null);
  const pending=useRef<AbortController|null>(null);
  const sending=useRef(false);
  const page=history[history.length-1];
  const id=char.id;
  const fail=(e:unknown)=>addToast(e instanceof Error?e.message:'没能完成，请重试','error');
  useEffect(()=>{
    let n=0;
    async function reload(){
      const token=++n;
      try{
        const next=await readSparkData(char,userProfile);
        if(n===token){set(next);error(false);}
      }catch{if(n===token)error(true);}
    }
    const changed=(event:Event)=>{if((event as CustomEvent).detail?.id===id)void reload();};
    window.addEventListener(SPARK_CHANGED,changed);
    void reload();
    return ()=>{n++;window.removeEventListener(SPARK_CHANGED,changed);};
  },[char,userProfile,id]);
  useEffect(()=>{
    mounted.current=true;
    const timer=setInterval(()=>tick(Date.now()),15000);
    return ()=>{mounted.current=false;clearInterval(timer);pending.current?.abort();};
  },[]);
  useEffect(()=>{
    if(page.page!=='legacy')return;
    let alive=true;
    DB.getSocialPosts().then(rows=>{if(alive)old(rows.filter(p=>!p.sparkScopeCharId).sort((a,b)=>b.timestamp-a.timestamp));}).catch(fail);
    return ()=>{alive=false;};
  },[page.page]);
  const postKey=data?.posts.map(p=>p.id).join('|');
  useEffect(()=>{
    if(data)sort(sparkRank(data).map(p=>p.id));
  },[postKey,data?.config.revision,round]);
  useLayoutEffect(()=>{if(main.current)main.current.scrollTop=page.top||0;},[page]);
  function nav(next:Route,replace=false){
    show(undefined);watch('');view(undefined);group('posts');
    const top=main.current?.scrollTop||0;
    route(replace?[next]:[...history.slice(0,-1),{...page,top},next]);
  }
  function back(){
    if(zoom)view(undefined);
    else if(panel)show(undefined);
    else if(story)watch('');
    else if(history.length>1)route(history.slice(0,-1));
    else if(page.page!=='home')nav({page:'home'},true);
    else return false;
    return true;
  }
  useLocalBackHandler(back,20);
  useAppShortcut(AppID.Social,intent=>nav({page:intent.entryId==='me'?'me':'home'},true));
  if(!data)return <div className="sp-empty">{failure?'暂时读不到动态':'ins'}<button onClick={closeApp}>返回</button></div>;
  const cfg=data.config;
  const me=mySpark(cfg);
  const people=new Map(data.people.map(a=>[a.id,a]));
  const posts=new Map(data.posts.map(p=>[p.id,p]));
  const follows=data.follows[me.id]||[];
  const notices=sparkNotices(data);
  const account=page.page==='me'?me:people.get(page.id || '');
  const profile=page.page==='me'||page.page==='profile';
  const visible=(p?:SocialPost)=>p && (!p.story || storyActive(p,now) || p.accountId===me.id || p.highlight)?p:undefined;
  const current=visible(posts.get(page.id||''));
  const playing=posts.get(story);
  const selected=panel && 'id' in panel?posts.get(panel.id):undefined;
  const base=history[0].page;
  const explore=page.page==='explore';
  const home=page.page==='home';
  const ranked=order.flatMap(key=>posts.get(key)||[]);
  const match=query.trim().toLowerCase().replace(/^[#@]/,'');
  const hits=ranked.filter(p=>!match||[p.title,p.content,p.authorName,...p.tags].some(t=>t?.toLowerCase().includes(match)));
  const tags=[...new Set([...cfg.interests,...ranked.flatMap(p=>p.tags)])].slice(0,18);
  const fanIds=(key:string)=>Object.keys(data.follows).filter(k=>data.follows[k].includes(key));
  const mine=account && account.id===me.id;
  const discovered=account && data.secret?.id===account.id && !!data.secret.discoveredAt;
  const canGuess=cfg.allowSecret && !discovered && account?.id.startsWith('npc:');
  const guess=async(key:string)=>{
    try{
      const yes=await guessSparkAccount(id,cfg,key);
      if(mounted.current)show(oldPanel=>oldPanel?.type==='guess' && oldPanel.id===key?{type:yes?'found':'miss',id:key}:oldPanel);
    }catch(e){fail(e);show(undefined);}
  };
  const gallery=data.posts.filter(p=>!p.story && p.accountId===account?.id);
  const highlights=data.posts.filter(p=>p.story && p.accountId===account?.id && p.highlight);
  const display=mine && section==='archive'?data.posts.filter(p=>p.story && p.accountId===me.id):
    mine && section==='saved'?data.posts.filter(p=>!p.story && p.isCollected):gallery;
  const list=friends?data.posts.filter(p=>!p.story && follows.includes(p.accountId||'')):ranked;
  const following=page.page==='following';
  const open=(tab:Tab)=>{
    if(tab==='home'||tab==='explore')rerank(n=>n+1);
    if(tab==='inbox'){read(data.readAt);void markSparkRead(id,cfg).catch(fail);}
    if(tab==='explore')search('');
    nav({page:tab},true);
  };
  const work=async(key:string,task:(signal:AbortSignal)=>Promise<void>)=>{
    if(pending.current)return;
    const controller=new AbortController();
    pending.current=controller;wait(key);
    try{await task(controller.signal);}
    catch(e){if(!controller.signal.aborted)fail(e);}
    finally{pending.current=null;wait('');}
  };
  const refresh=(post?:SocialPost)=>{
    if(!cfg.presetId || !apiPresets.some(a=>a.id===cfg.presetId)){
      show({type:'settings'});addToast('请先为这个世界选择独立 API 方案','info');return;
    }
    void work('feed',async signal=>{
      const n=await refreshSpark({char,user:userProfile,presets:apiPresets,trigger:post?'reply':'manual',postId:post?.id,signal});
      if(signal.aborted)return;
      if(!n)addToast('暂时没有新动态','info');
      if(!post && main.current){only(false);main.current.scrollTop=0;}
    });
  };
  const ctx:FeedProps={
    data,me,people,now,busy,refresh,
    visit:key=>{if(key && people.has(key))nav({page:'profile',id:key});else addToast('这个账号已离开','info');},
    follow:key=>{void followSpark(id,cfg,key).catch(fail);},
    detail:p=>{
      if(current?.id!==p.id)nav({page:'detail',id:p.id});
      else {watch('');main.current?.querySelector('.sp-type input')?.scrollIntoView({block:'nearest'});}
      void ctx.action(p,{type:'seen'});
    },
    story:p=>{watch(p.id);void ctx.action(p,{type:'seen'});},
    create:asStory=>show({type:asStory?'story':'post'}),
    tag:t=>{search('#'+t);nav({page:'explore'});},
    action:async(p,a)=>{try{await actSpark(id,cfg,p.id,a);return true;}catch(e){fail(e);return false;}},
    preview:(p,i)=>{view({images:p.images.filter(isImageValue),index:p.images.slice(0,i).filter(isImageValue).length});void ctx.action(p,{type:'seen'});},
    menu:p=>show({type:'menu',id:p.id}),
    picture:(p,i,redraw)=>{void work(p.id+':'+i,async signal=>{
      const {generateSparkPicture}=await import('../utils/sparkPictures');
      await generateSparkPicture(char,cfg,p,i,signal,redraw);
    });},
    share:p=>show({type:'share',id:p.id})
  };
  const send=async(p:SocialPost)=>{
    if(sending.current)return;
    sending.current=true;
    try{
      const latest=await readSparkData(char,userProfile);
      const source=latest.posts.find(t=>t.id===p.id);
      if(!mounted.current)return;
      if(!source || (source.story && !storyActive(source)))throw new Error('这条动态已失效');
      const post=sparkShareCard(source,latest,id);
      await DB.saveMessage({charId:id,role:'user',type:'social_card',content:'[分享帖子]',metadata:{post}});
      if(mounted.current){show(undefined);setActiveCharacterId(id);openApp(AppID.Chat);}
    }catch(e){fail(e);}finally{sending.current=false;}
  };
  const loadMore=(n:number)=>n>limit && <button className="sp-load" onClick={()=>more(limit+24)}>加载更多</button>;
  const empty=(line:string)=><div className="sp-empty"><Compass size={34}/>{line}</div>;
  return <div className="sp-stage">
    <header className="sp-top">
      <button aria-label="返回" onClick={()=>{if(!back())closeApp();}}><ArrowLeft size={22}/></button>
      {home?<><strong>ins<i/></strong>
        <button className="sp-world" onClick={()=>show({type:'spaces'})}><span>{char.name}</span><CaretDown size={12} weight="bold"/></button>
        <button disabled={!!busy} onClick={()=>refresh()} aria-label="刷新广场"><ArrowClockwise className={busy==='feed'?'sp-spin':''}/></button></>:
        <b>{profile && account?account.handle:label[page.page]}</b>}
      <button aria-label="设置" onClick={()=>show({type:'settings'})}><GearSix/></button>
    </header>
    <main ref={main} className="sp-scroll overflow-y-auto">
      {home && <>
        <StoryStrip ctx={ctx}/>
        <div className="sp-tabs">{['为你推荐','关注'].map((t,i)=><button key={t} className={friends===!!i?'on':''} onClick={()=>only(!!i)}>{t}</button>)}
          <button onClick={()=>show({type:'accounts'})}><span>@{me.handle}</span> <CaretDown size={12}/></button>
        </div>
        {!list.length && <div className="sp-empty"><Compass size={40}/><b>{friends?'还没有关注动态':'从第一张照片开始'}</b>
          {friends?'去探索页认识一些新朋友。':'分享你的生活，或者看看 '+char.name+' 的世界。'}
          <button onClick={()=>friends?open('explore'):refresh()} disabled={!!busy}>{friends?'去探索':busy?'刷新中…':cfg.presetId?'刷新广场':'选择 API 方案'}</button>
        </div>}
        {list.slice(0,limit).map(p=><Post key={p.id} post={p} ctx={ctx}/>)}{loadMore(list.length)}
      </>}
      {explore && <>
        <div className="sp-search"><MagnifyingGlass size={20}/><input placeholder="搜索账号、内容或话题" value={query} onChange={e=>search(e.target.value)}/>{query && <button aria-label="清空" onClick={()=>search('')}><X/></button>}</div>
        <div className="sp-tags">{tags.map(t=><button className="sp-pill" key={t} onClick={()=>search('#'+t)}>#{t}</button>)}</div>
        {data.people.filter(a=>a.id!==me.id && (match?(a.handle+' '+a.bio).toLowerCase().includes(match):!follows.includes(a.id) && a.kind!=='user')).slice(0,match?limit:2).map(a=><Person key={a.id} ctx={ctx} a={a}/>)}
        <Grid posts={hits.slice(0,limit)} ctx={ctx}/>{loadMore(hits.length)}
        {!hits.length && empty(match?'没有相关动态':'广场还很安静')}
      </>}
      {profile && account && <>
        {isImageValue(account.cover) && <div className="sp-cover"><TokenImg value={account.cover} alt="主页背景"/></div>}
        <section className="sp-profile">
          <div><Avatar a={account} size={76}/><span><b>{gallery.length}</b>帖子</span>
          <button onClick={()=>nav({page:'fans',id:account.id})}><b>{fanIds(account.id).length}</b>粉丝</button>
          <button onClick={()=>nav({page:'following',id:account.id})}><b>{data.follows[account.id]?.length||0}</b>关注</button></div>
          <strong>{account.handle}</strong>{account.profileCode && <small> · @{account.profileCode}</small>}
          <p>{account.bio}</p>
          {discovered && <p className="sp-found">已认出 · {char.name} 的小号</p>}
          {mine?<button className="sp-pill" onClick={()=>show({type:'accounts'})}>编辑资料 / 切换账号</button>:
            <div className="sp-profile-actions">
              <button className="sp-pill" onClick={()=>ctx.follow(account.id)}>{follows.includes(account.id)?'已关注':'关注'}</button>
              {canGuess && <button className="sp-pill" onClick={()=>show({type:'guess',id:account.id})}>猜身份</button>}
            </div>}
          {!!highlights.length && <div className="sp-highlights">{highlights.map(p=><button key={p.id} onClick={()=>ctx.story(p)}>{isImageValue(p.images[0])?<TokenImg value={p.images[0]} alt="精选"/>:<Star/>}</button>)}</div>}
        </section>
        {mine && <div className="sp-switch">
          <button className={section==='posts'?'on':''} onClick={()=>group('posts')}><SquaresFour/> 帖子</button>
          <button className={section==='saved'?'on':''} onClick={()=>group('saved')}><BookmarkSimple/> 收藏</button>
          <button className={section==='archive'?'on':''} onClick={()=>group('archive')}><ClockCounterClockwise/> 存档</button>
        </div>}
        <Grid posts={display.slice(0,limit)} ctx={ctx}/>{loadMore(display.length)}
        {!display.length && empty(section==='archive'?'自己的限时动态会留在这里':section==='saved'?'还没有收藏':'还没有帖子')}
      </>}
      {account && (following || page.page==='fans') && <>
        {data.people.filter(a=>(following?data.follows[account.id]||[]:fanIds(account.id)).includes(a.id)).map(a=><Person ctx={ctx} key={a.id} a={a}/>)}
        {!(following?data.follows[account.id]?.length:fanIds(account.id).length) && empty('这里暂时没有人')}
      </>}
      {page.page==='inbox' && <>
        {!notices.length && empty('关注、点赞和回复都会出现在这里')}
        {notices.slice(0,limit).map((n,i)=>{
          const a=people.get(n.from), p=n.postId && posts.get(n.postId);
          return <button className="sp-notice" key={i} onClick={()=>p?ctx.detail(p):ctx.visit(n.from)}>
            <Avatar a={a||{handle:'·'}} size={44}/><span><b>{a?.handle || '已离开的账号'}</b>　{n.text}<small>{elapsed(n.at,now)}</small></span>
            {n.at>previousRead && <i/>}
          </button>;
        })}{loadMore(notices.length)}
      </>}
      {page.page==='detail' && (current?<div className="sp-detail"><Post ctx={ctx} post={current} detail/><Thread key={current.id+me.id} post={current} ctx={ctx}/></div>:empty('这条动态已移除'))}
      {page.page==='legacy' && <>
        {!legacy.length && empty('没有未分类的旧记录')}
        {legacy.slice(0,limit).map(p=><article className="sp-old" key={p.id}><b>{p.authorName}</b> · {elapsed(p.timestamp,now)}
          <p>{p.title} {p.content}</p>{p.images.map((v,i)=>isImageValue(v)?<button key={i} onClick={()=>view({images:[v],index:0})}><TokenImg value={v} alt=""/></button>:v)}
          {p.comments.map(c=><div key={c.id}>{c.authorName}　{c.content}</div>)}
          <button onClick={async()=>{if(window.confirm('删除这条旧记录？')){await DB.deleteSocialPost(p.id);old(legacy.filter(t=>t.id!==p.id));}}}>删除</button>
        </article>)}{loadMore(legacy.length)}
      </>}
    </main>
    {page.page!=='detail' && <nav className="sp-bottom">
      <button aria-label="首页" onClick={()=>open('home')}><House weight={base==='home'?'fill':'regular'}/></button>
      <button aria-label="探索" onClick={()=>open('explore')}><Compass weight={base==='explore'?'fill':'regular'}/></button>
      <button aria-label="发布" onClick={()=>show({type:'publish'})}><PlusSquare size={31}/></button>
      <button aria-label="消息" onClick={()=>open('inbox')}><Bell weight={base==='inbox'?'fill':'regular'}/>{notices.some(n=>n.at>data.readAt) && <i/>}</button>
      <button aria-label="我的主页" className={base==='me'?'on':''} onClick={()=>open('me')}><Avatar a={me} size={27}/></button>
    </nav>}
    {playing && visible(playing) && <Story ctx={ctx} post={playing} close={()=>watch('')}/>}
    {panel && <div className="sp-modal" onClick={e=>{if(e.target===e.currentTarget)show(undefined);}}>
      {panel.type==='settings'||panel.type==='accounts'?<SparkSettings char={char} config={cfg} people={data.people} presets={apiPresets} initial={panel.type==='accounts'?'accounts':undefined}
        onBack={()=>show(undefined)} onClear={async()=>{await clearSpark(id,cfg);nav({page:'home'},true);}}
        onExtract={(presetId,signal,web)=>extractSparkFriends({char,user:userProfile,presets:apiPresets,presetId,signal,web})}
        onImport={book=>addWorldbook(book)}
        onSave={async next=>{
          await saveSparkConfig(id,next);
          if(next.activeId!==me.id){watch('');group('posts');search('');route([{page:base==='me'?'me':'home'}]);}
        }}
        onFriends={friends=>updateCharacter(id,{sparkFriends:friends})}/>:
      panel.type==='story'||panel.type==='post'?<SparkStudio account={me} story={panel.type==='story'} onBack={()=>show(undefined)}
        onPublish={async draft=>{
          const p=await publishSpark(id,cfg,draft);
          only(false);nav({page:'home'},true);
          if(p.story)ctx.story(p);
          else route([{page:'home'},{page:'detail',id:p.id}]);
        }}/>:
      <section className="sp-sheet">
        <button className="sp-x" aria-label="关闭" onClick={()=>show(undefined)}><X size={22}/></button>
        {account && panel.type==='guess' && <><b>你觉得 @{account.handle} 是 {char.name} 吗？</b>
          <p>确认后揭晓答案，TA 不会收到消息。</p>
          <button onClick={()=>guess(panel.id)}>确认猜测</button></>}
        {account && panel.type==='miss' && <><b>这次认错人啦。</b><p>@{account.handle} 只是路过的博主。</p></>}
        {account && panel.type==='found' && <><b>被你抓到啦。</b>
          <p>@{account.handle} 确实是 {char.name} 的小号。想听 TA 怎么说，可以挑一条帖子发给 TA。</p></>}
        {panel.type==='spaces' && <><b>切换世界</b>{characters.map(c=><button key={c.id} onClick={()=>{show(undefined);select(c.id);}}><Avatar a={{handle:c.name,avatar:c.avatar}}/> {c.name} {id===c.id && <Check/>}</button>)}<button onClick={()=>nav({page:'legacy'})}>旧记录</button></>}
        {panel.type==='publish' && <><b>以 {me.handle} 分享</b><button onClick={()=>ctx.create(false)}>新帖子</button><button onClick={()=>ctx.create(true)}>限时动态 · 24 小时</button><button onClick={()=>show({type:'accounts'})}>切换账号</button></>}
        {selected && panel.type==='menu' && <><b>{selected.authorName}</b>
          {(!selected.story||storyActive(selected)) && <button onClick={()=>ctx.share(selected)}>转发给 {char.name}</button>}
          <button onClick={()=>show({type:'delete',id:selected.id})}>删除动态</button></>}
        {selected && panel.type==='delete' && <><b>从这个世界删除这条动态？</b><button onClick={async()=>{if(await ctx.action(selected,{type:'delete'})){show(undefined);watch('');if(current)route(history.slice(0,-1));}}}>确认删除</button></>}
        {selected && panel.type==='share' && <><b>转发给 {char.name}？</b><p>将以你的身份发到私聊。</p><button onClick={()=>send(selected)}>发送帖子</button></>}
        <button onClick={()=>show(undefined)}>{panel.type==='found'||panel.type==='miss'?'知道了':'取消'}</button>
      </section>}
    </div>}
    {zoom && <SparkViewer {...zoom} onClose={()=>view(undefined)}/>}
  </div>;
}
