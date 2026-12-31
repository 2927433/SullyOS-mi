import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowClockwise, Bell, Camera, CaretDown, CaretLeft, CaretRight, Check, DotsThree, X,
} from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { AppID } from '../types';
import { useAppShortcut } from '../utils/appShortcutLaunch';
import { DB } from '../utils/db';
import {
  MINE, MOMENTS_CHANGED, commentOnMoment, deleteMoment, deleteMomentComment, listMoments,
  momentCharacter, momentMe, momentNotices, momentsForCircle, publishMoment, readMomentSettings,
  toggleMomentLike, canDrawMoment, momentPictureSettings, type MomentActor, type MomentComment, type MomentPost, type MomentSettings,
} from '../utils/moments';
import { refreshMoments } from '../utils/momentsEngine';
import { hasSocialTranslation, needsSocialTranslation } from '../utils/sparkTranslations';
import MomentsComposer, { MomentViewer, resizeMomentImage } from '../components/moments/MomentsComposer';
import TimelinePost, { Avatar, momentTime } from '../components/moments/TimelinePost';
import CircleSettings from '../components/moments/CircleSettings';
import '../components/moments/moments.css';

const coverKey = (id:string) => 'moments:cover:' + id;
const seenKey = 'moments:inbox:read';
type Route = { kind:'profile'; actor:MomentActor; chat?:boolean } | {kind:'detail'; id:string} | {kind:'inbox'};
type Panel = {kind:'cover'|'filter'|'settings'|'choose'} | {kind:'refresh'; post?:MomentPost}
  | {kind:'menu'|'audience'|'delete'; post:MomentPost}
  | {kind:'reply'|'removeReply'; post:MomentPost; comment?:MomentComment};

function Banner({actor,edit,profile}:{actor:MomentActor;edit:()=>void;profile:()=>void}) {
  const [photo,setPhoto] = useState('');
  useEffect(() => {
    let alive = true;
    DB.getAssetRaw(coverKey(actor.id)).then(value => {if (alive) setPhoto(value || '');}).catch(() => {});
    return () => {alive = false;};
  },[actor.id]);
  return <div className="mc-banner">
    <button className="mc-cover" aria-label="更换封面" onClick={edit}>
      <img alt="" src={photo || './moments-harbor.jpg'}/>
    </button>
    <button className="mc-identity" onClick={profile} aria-label={actor.name + '的相册'}>
      <strong>{actor.name}</strong><Avatar actor={actor}/>
    </button>
  </div>;
}

export default function MomentsApp() {
  const {characters, userProfile, activeCharacterId, apiPresets, openApp, closeApp, setActiveCharacterId, addToast, updateCharacter} = useOS();
  const [posts,setPosts] = useState<MomentPost[]>([]);
  const [ready,setReady] = useState(false);
  const [now,setNow] = useState(Date.now);
  const [seen,setSeen] = useState(0);
  const [routes,setRoutes] = useState<Route[]>([]);
  const [filter,setFilter] = useState('');
  const [panel,setPanel] = useState<Panel>();
  const [configId,setConfigId] = useState('');
  const [preview,setPreview] = useState<{images:string[];index:number}>();
  const [compose,setCompose] = useState(false);
  const [busy,setBusy] = useState(false);
  const [pictures,setPictures] = useState(new Map<string,MomentSettings>());
  const [drawing,setDrawing] = useState<string[]>([]);
  const drawingJobs = useRef(new Map<string,AbortController>());
  const [limit,setLimit] = useState(25);
  const [coverVersion,setCoverVersion] = useState(0);
  const [reply,setReply] = useState('');
  const main = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const offsets = useRef<number[]>([]);
  const me = useMemo(() => momentMe(userProfile),[userProfile]);
  const people = useMemo(() => new Map([me,...characters.map(momentCharacter)].map(a => [a.id,a])),[me,characters]);
  const person = (a:MomentActor) => people.get(a.id) || a;
  const route = routes[routes.length-1];
  const profile = route?.kind === 'profile' ? person(route.actor) : null;
  const owner = profile || me;
  const selected = route ? profile?.circle : filter;
  const config = characters.find(c => c.id === configId);
  const notices = useMemo(() => momentNotices(posts),[posts]);
  const unread = notices.filter(n => n.at > seen).length;
  const timeline = useMemo(() => {
    if (route?.kind === 'detail') return posts.filter(p => p.id === route.id);
    if (route?.kind === 'profile') return posts.filter(p => p.author.id === route.actor.id);
    return filter ? momentsForCircle(posts,filter) : posts;
  },[posts,route,filter]);

  const error = (reason:unknown) => addToast(reason instanceof Error ? reason.message : '操作失败，请稍后重试','error');
  useEffect(() => {
    let seq = 0;
    const load = () => {
      const order = ++seq;
      Promise.all([listMoments(),momentPictureSettings()]).then(([data,art]) => {
        if (order === seq) { setPosts(data); setPictures(art); setReady(true); setNow(Date.now()); }
      },() => { if (order === seq) addToast('无法读取朋友圈','error'); });
    };
    load();
    DB.getAssetRaw(seenKey).then(t => setSeen(s => Math.max(s,Number(t) || 0))).catch(() => {});
    window.addEventListener(MOMENTS_CHANGED,load);
    const timer = window.setInterval(() => setNow(Date.now()),60_000);
    return () => {
      seq++; clearInterval(timer); window.removeEventListener(MOMENTS_CHANGED,load); abort.current?.abort();
      for (const job of drawingJobs.current.values()) job.abort();
    };
  },[]);
  useEffect(() => {
    if (route?.kind === 'inbox' && unread) {
      const time = notices[0].at;
      setSeen(time);
      DB.saveAssetRaw(seenKey,time).catch(error);
    }
  },[notices,route,unread]);

  const scroll = (pos = 0) => requestAnimationFrame(() => {if (main.current) main.current.scrollTop = pos;});
  const push = (next:Route) => {
    offsets.current.push(main.current?.scrollTop || 0);
    setPanel(undefined); setRoutes(r => [...r,next]); setLimit(25); scroll();
  };
  const showProfile = (a:MomentActor) => {
    if (profile?.id === a.id) return scroll();
    push({kind:'profile',actor:a});
  };
  const chat = (id:string) => {setActiveCharacterId(id); openApp(AppID.Chat);};
  const back = () => {
    if (panel) {setPanel(undefined); return true;}
    if (route?.kind === 'profile' && route.chat) {chat(route.actor.id); return true;}
    if (!route) return false;
    setRoutes(r => r.slice(0,-1));
    const pos = offsets.current.pop() || 0;
    setLimit(Math.max(25,Math.ceil(pos/60)+25)); scroll(pos);
    return true;
  };
  useLocalBackHandler(back,20);
  useAppShortcut(AppID.Moments, intent => {
    const actor = people.get(intent.characterId || '');
    setPanel(undefined); setCompose(false); setPreview(undefined);
    offsets.current = []; setFilter('');
    setRoutes(actor ? [{kind:'profile',actor,chat:intent.entryId === 'from-chat'}] : []);
    scroll();
  });

  const settings = (id = selected || activeCharacterId) => {
    setConfigId(characters.find(c => c.id === id)?.id || characters[0]?.id || '');
    setPanel({kind:'settings'});
  };
  const update = async (id:string,post?:MomentPost) => {
    if (abort.current) return;
    const char = characters.find(c => c.id === id);
    if (!char) return;
    const ctrl = new AbortController();
    abort.current = ctrl; setBusy(true); setPanel(undefined);
    try {
      const saved = await readMomentSettings(id);
      if (!apiPresets.some(p => p.id === saved.presetId)) {
        settings(id); addToast('请先为' + char.name + '选择独立 API 方案','info'); return;
      }
      if (post && !momentsForCircle([post],id,saved.historyDays).length) {
        addToast('这条动态已超出 TA 的可见时间','info'); return;
      }
      const count = await refreshMoments({char,user:userProfile,presets:apiPresets,trigger:post?'reply':'manual',postId:post?.id,signal:ctrl.signal});
      if (ctrl.signal.aborted) return;
      addToast(count ? '有新的动态或互动了' : '暂时没有新动静','info');
      if (!post && count) scroll();
    } catch (e) { if (!ctrl.signal.aborted) error(e); }
    finally { abort.current = null; setBusy(false); }
  };
  const chooseUpdate = (post?:MomentPost) => {
    const targets = characters.filter(c => !post || post.audience.includes(c.id));
    const id = targets.find(c => c.id === selected)?.id || (targets.length === 1 ? targets[0].id : '');
    if (id) void update(id,post);
    else setPanel({kind:'refresh',post});
  };
  const drawAction = (post: MomentPost) => {
    const id = post.author.circle;
    const art = id && pictures.get(id);
    const char = art && characters.find(c => c.id === id);
    if (!char || !art || !canDrawMoment(post,char,art)) return;
    return async () => {
      if (drawingJobs.current.has(post.id)) return;
      const ctrl = new AbortController();
      drawingJobs.current.set(post.id,ctrl);
      setDrawing([...drawingJobs.current.keys()]);
      try {
        const {generateMomentPicture} = await import('../utils/momentsPictures');
        await generateMomentPicture(char,art,post,ctrl.signal,userProfile.name);
      } catch (e) { if (!ctrl.signal.aborted) error(e); }
      finally {
        drawingJobs.current.delete(post.id);
        if (!ctrl.signal.aborted) setDrawing([...drawingJobs.current.keys()]);
      }
    };
  };
  const editCover = async (image?:File) => {
    setPanel(undefined);
    try {
      const data = image ? await resizeMomentImage(image) : '';
      await DB.saveAssetRaw(coverKey(owner.id), data);
      setCoverVersion(v => v+1);
    } catch (e) { error(e); }
  };
  const openComment = (post:MomentPost, comment?:MomentComment) => {
    setReply(''); setPanel({kind:comment?.author.id === MINE ? 'removeReply':'reply',post,comment});
  };
  const commit = (action:Promise<unknown>) => {setPanel(undefined); action.catch(error);};
  const contact = (a:MomentActor,fn:()=>void,checked=false) =>
    <button key={a.id} className="mc-contact" onClick={fn}><Avatar actor={a}/><span>{a.name}</span>
      {checked ? <Check size={18}/> : <CaretRight size={15}/>}</button>;
  const sheet = () => {
    if (!panel) return null;
    switch (panel.kind) {
      case 'filter': return <>
        <h2>看谁的朋友圈</h2>
        <button className="mc-action" onClick={() => {setFilter('');setPanel(undefined);scroll();}}>全部动态 {!filter && <Check size={16}/>}</button>
        {characters.map(c => contact(momentCharacter(c),() => {setFilter(c.id);setPanel(undefined);setLimit(25);scroll();},filter === c.id))}
      </>;
      case 'cover': return <>
        <button className="mc-action" onClick={() => file.current?.click()}>从相册更换封面</button>
        <button className="mc-action" onClick={() => editCover()}>恢复默认封面</button>
      </>;
      case 'choose': return <>
        <button className="mc-action" onClick={() => settings()}>朋友圈设置</button>
        {profile?.kind === 'character' && people.has(profile.id) && <button className="mc-action" onClick={() => chat(profile.id)}>发消息</button>}
        <button className="mc-action" onClick={() => setPanel({kind:'cover'})}>更换封面</button>
      </>;
      case 'settings': return <>
        <h2>朋友圈设置</h2>
        {config && <>
          <label className="mc-switch">当前角色
            <select value={configId} aria-label="当前角色" onChange={e => setConfigId(e.target.value)}>
              {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <CircleSettings key={config.id} char={config} presets={apiPresets} onFriends={async friends => {
            await updateCharacter(config.id, { sparkFriends: friends });
          }} done={() => {setPanel(undefined);addToast('已保存' + config.name + '的设置','success');}}/>
        </>}
        {!config && <p className="mc-hint">添加角色后，就能为 TA 设置朋友圈。</p>}
      </>;
      case 'refresh': {
        const list = characters.filter(c => !panel.post || panel.post.audience.includes(c.id));
        return <>
          <h2>{panel.post?'看看谁的回应':'更新谁的朋友圈'}</h2>
          {list.length ? list.map(c => contact(momentCharacter(c),() => update(c.id,panel.post)))
            : <p className="mc-hint">暂时没有可更新的角色。</p>}
        </>;
      }
      case 'menu': {
        const post = panel.post, liked = post.likedBy.some(a => a.id === MINE);
        const missing = [post,...post.comments].some(item => item.author.kind !== 'me' && !hasSocialTranslation(item.text,item.translation) && needsSocialTranslation(item.text));
        return <>
          <button className="mc-action" onClick={() => commit(toggleMomentLike(post.id,userProfile))}>{liked?'取消赞':'赞'}</button>
          <button className="mc-action" onClick={() => openComment(post)}>评论</button>
          {!!post.audience.length && <button className="mc-action" disabled={busy} onClick={() => chooseUpdate(post)}>{missing?'看看回应并补译':'看看回应'}</button>}
          <button className="mc-action mc-danger" onClick={() => setPanel({kind:'delete',post})}>删除动态</button>
        </>;
      }
      case 'delete': return <>
        <h2>删除这条动态和全部评论？</h2>
        <button className="mc-action mc-danger" onClick={() => commit(deleteMoment(panel.post.id))}>确认删除</button>
      </>;
      case 'audience': return <>
        <h2>{panel.post.audience.length ? '发表时可见的圈子' : '仅自己可见'}</h2>
        {panel.post.audience.map(id => <p className="mc-hint" key={id}>{people.get(id)?.name || '已移除的角色'}</p>)}
      </>;
      case 'removeReply': return <>
        <h2>删除这条评论和下方回复？</h2>
        <button className="mc-action mc-danger" onClick={() => commit(deleteMomentComment(panel.post.id,panel.comment!.id))}>删除评论</button>
      </>;
      case 'reply': return <>
        <h2>{panel.comment ? '回复 ' + person(panel.comment.author).name : '写评论'}</h2>
        {!route && filter && panel.post.author.id === MINE && <p className="mc-hint">仅在{people.get(filter)?.name}的圈子可见</p>}
        <textarea autoFocus maxLength={500} value={reply} aria-label="评论内容" placeholder="说点什么…" onChange={e => setReply(e.target.value)}/>
        <button className="mc-primary" disabled={!reply.trim()} onClick={() => commit(commentOnMoment(panel.post.id,userProfile,reply,panel.comment?.id,!route && filter || undefined))}>发送</button>
      </>;
    }
  };

  const title = !route ? '朋友圈' : route.kind === 'inbox' ? '互动消息' : profile ? profile.name : '动态详情';
  const wall = !route || !!profile;
  return <div className="mc-app">
    <div className="mc-stage">
      <header className="mc-nav">
        <button aria-label="返回" onClick={() => {if (!back()) closeApp();}}><CaretLeft size={23}/></button>
        <h1>{title}</h1>
        {wall && <div>
          {(!profile || profile.id === MINE) && <button aria-label="发表动态" onClick={() => setCompose(true)}><Camera size={24}/></button>}
          <button aria-label="更多选项" onClick={() => setPanel({kind:'choose'})}><DotsThree size={24} weight="bold"/></button>
        </div>}
      </header>
      <main className="mc-main overflow-y-auto" ref={main}>
        {wall && <Banner key={owner.id + coverVersion} actor={owner} edit={() => setPanel({kind:'cover'})}
          profile={() => profile ? setPanel({kind:'cover'}) : showProfile(me)}/>}
        {!route && <div className="mc-tools">
          <button className="mc-filter" onClick={() => setPanel({kind:'filter'})}>
            <span>{people.get(filter)?.name || '全部动态'}</span><CaretDown size={13}/>
          </button>
          <button onClick={() => filter && people.has(filter) ? showProfile(people.get(filter)!) : showProfile(me)}>{filter?'TA 的主页':'我的动态'}</button>
          <div className="mc-space"/>
          <button aria-label="互动消息" onClick={() => push({kind:'inbox'})}><Bell size={20}/>{!!unread && <i/>}</button>
          <button aria-label="刷新朋友圈" disabled={busy} onClick={() => chooseUpdate()}><ArrowClockwise className={busy?'mc-spin':''} size={20}/></button>
        </div>}
        {profile && <div className="mc-tools">
          <strong>{profile.id === MINE ? '我的动态' : '个人动态'}</strong><div className="mc-space"/>
          {profile.circle && <button aria-label="刷新朋友圈" disabled={busy} onClick={() => chooseUpdate()}><ArrowClockwise size={20} className={busy?'mc-spin':''}/></button>}
        </div>}
        {route?.kind === 'inbox' ? <>
          {!notices.length && <p className="mc-blank">还没有新的赞和评论</p>}
          {notices.slice(0,limit).map((n,i) => <button className="mc-notice" key={i} onClick={() => push({kind:'detail',id:n.post.id})}>
            <Avatar actor={person(n.actor)}/><span><strong>{person(n.actor).name}</strong>{n.text}<small>{momentTime(n.at,now)}</small></span>
            <em>{n.post.text || '照片'}</em>
          </button>)}
        </> : <>
          {!timeline.length && ready && <div className="mc-blank">
            <p>{route?.kind === 'detail' ? '这条动态已删除' : '还没有动态'}</p>
            {(!route || profile?.id === MINE) && <button onClick={() => setCompose(true)}>分享这一刻</button>}
            {profile?.kind === 'character' && <button onClick={() => settings(profile.id)}>设置 TA 的朋友圈</button>}
          </div>}
          {timeline.slice(0,limit).map((post,i) => {
            const month = new Date(post.at);
            const last = timeline[i-1];
            const heading = profile && (!last || month.getMonth() !== new Date(last.at).getMonth() || month.getFullYear() !== new Date(last.at).getFullYear());
            return <React.Fragment key={post.id}>
              {heading && <h2 className="mc-month">{month.getFullYear()} 年 {month.getMonth()+1} 月</h2>}
              <TimelinePost post={post} now={now} person={person} profile={showProfile}
                draw={drawAction(post)} drawing={drawing.includes(post.id)}
                preview={index => setPreview({images:post.images,index})} more={() => setPanel({kind:'menu',post})}
                comment={c => openComment(post,c)} audience={() => setPanel({kind:'audience',post:posts.find(p => p.id === post.id) || post})}/>
            </React.Fragment>;
          })}
        </>}
        {(route?.kind === 'inbox' ? notices : timeline).length > limit &&
          <button className="mc-action" onClick={() => setLimit(v => v+25)}>查看更多</button>}
      </main>
      <input type="file" hidden ref={file} aria-label="选择封面" accept="image/*" onChange={e => {
        const photo = e.target.files?.[0]; if (photo) void editCover(photo); e.target.value = '';
      }}/>
      {panel && <div className="mc-shade" onClick={e => {if (e.currentTarget === e.target) setPanel(undefined);}}>
        <section className="mc-sheet overflow-y-auto" role="dialog" aria-modal="true" onKeyDown={e => {if (e.key === 'Escape') setPanel(undefined);}}>
          <button aria-label="关闭" className="mc-close" onClick={() => setPanel(undefined)}><X size={19}/></button>
          {sheet()}
        </section>
      </div>}
      {compose && <MomentsComposer characters={characters} initialCharId={filter || undefined} onBack={() => setCompose(false)}
        onPublish={async draft => {
          await publishMoment(userProfile,draft);
          if (filter && !draft.audience.includes(filter)) setFilter('');
          setCompose(false); scroll();
        }}/>}
      {preview && <MomentViewer {...preview} onClose={() => setPreview(undefined)}/>}
    </div>
  </div>;
}
