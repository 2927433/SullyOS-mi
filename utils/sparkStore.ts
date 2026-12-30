import type { CharacterProfile, SocialComment, SocialPost, SubAccount, UserProfile } from '../types';
import type { SparkAccount, SparkBatch, SparkConfig, SparkData, SparkDraft } from './sparkTypes';
import { DB, openDB, transactionDone } from './db';
import { needsSparkTranslation } from './sparkTranslations';

export const SPARK_CHANGED = 'spark:changed';
const configPrefix = 'spark:v2:config:';
const stateKey = (id:string) => 'spark:v2:state:' + id;
const uid = () => crypto.randomUUID();
const clean = (s:string) => s.trim().normalize('NFKC').toLowerCase();
const unique = (items:string[]) => [...new Set(items)];
const changed = (id:string,settings=false) => window.dispatchEvent(new CustomEvent(SPARK_CHANGED,{detail:{id,settings}}));
const safeJSON = <T,>(raw:string|null, fallback:T):T => {try{return raw ? JSON.parse(raw) ?? fallback : fallback;}catch{return fallback;}};
const oldHandles = () => safeJSON<Record<string,SubAccount[]>>(localStorage.getItem('spark_char_handles'),{});
export const storyActive = (post:SocialPost,now=Date.now()) => !!post.story && post.timestamp <= now && now - post.timestamp < 86400000;
export const mySpark = (cfg:SparkConfig) => cfg.accounts.find(a => a.id === cfg.activeId && a.kind === 'user') || cfg.accounts.find(a => a.id === 'me')!;

type Space = {
  // Separate from the editable accounts and the legacy handle mirror, even after discovery.
  secret?:SparkAccount;
  strangers:SparkAccount[];
  follows:Record<string,string[]>;
  followTimes:Record<string,number>;
  views:Record<string,Record<string,number>>;
  stories:Record<string,string[]>;
  read:Record<string,number>;
};
const empty = ():Space => ({strangers:[],follows:{},followTimes:{},views:{},stories:{},read:{}});
const link = (from:string,to:string) => JSON.stringify([from,to]);
export async function readSparkConfig(id:string):Promise<SparkConfig|null> {
  const config:SparkConfig|null=await DB.getAssetRaw(configPrefix+id);
  if(config?.scopeId && config.scopeId!==id)throw new Error('空间设置与角色不符');
  return config;
}
export async function autoSparkIds():Promise<string[]> {
  const db=await openDB();
  const req=db.transaction('assets').objectStore('assets').getAll(IDBKeyRange.bound(configPrefix,configPrefix+'\uffff'));
  return new Promise((resolve,reject)=>{
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result.filter(row=>row.data?.mode==='auto' && row.data.presetId).map(row=>row.id.slice(configPrefix.length)));
  });
}

async function defaults(char:CharacterProfile,user:UserProfile):Promise<SparkConfig> {
  const raw=await DB.getAsset('spark_social_profile') || localStorage.getItem('spark_social_profile');
  const old=safeJSON(raw,{name:user.name,avatar:user.avatar,bio:''});
  const cover=await DB.getAssetRaw('spark_user_bg') || localStorage.getItem('spark_user_bg') || '';
  const main:SparkAccount={id:'me',kind:'user',handle:old.name || user.name || '我',avatar:old.avatar || user.avatar || '',bio:old.bio || '',note:'',anonymous:false,allowReveal:false,cover,profileCode:localStorage.getItem('spark_user_id') || ''};
  const inherited=oldHandles()[char.id];
  const handles=Array.isArray(inherited)?inherited.filter(h=>h?.handle?.trim()):[];
  const accounts:SparkAccount[]=(handles?.length ? handles : [{id:'default',handle:char.socialProfile?.handle || char.name,note:'主账号'}])
    .map((h,i)=>({id:'char:'+h.id,kind:'character',handle:h.handle.trim(),avatar:i?'':char.avatar || '',bio:'',note:h.note || '',anonymous:!!i,allowReveal:false}));
  return {scopeId:char.id,accounts:[main,...accounts],activeId:'me',mode:'manual',presetId:'',prompt:'',interests:[],pictures:'tap',onlyChar:true,revision:''};
}
function roster(char:CharacterProfile,config:SparkConfig,local:Space) {
  const people=[...config.accounts];
  if(local.secret)people.push(local.secret);
  const names=new Set(people.map(a=>clean(a.handle)));
  for (const f of char.sparkFriends || []) {
    const handle=f.name.trim();
    if (!handle || names.has(clean(handle))) continue;
    names.add(clean(handle));
    people.push({id:'friend:'+clean(handle),kind:'friend',handle,avatar:'',bio:'',note:f.description,
      group:f.group,knowledge:f.knowledge || 'public',anonymous:false,allowReveal:false});
  }
  for (const a of local.strangers) {
    if (!names.has(clean(a.handle))) {names.add(clean(a.handle));people.push(a);}
  }
  // Never put an undiscovered alias at a special position in people search or follower lists.
  return people.sort((a,b)=>a.handle.localeCompare(b.handle));
}
function normalize(post:SocialPost,people:SparkAccount[],activeId:string) {
  const actor=(row:SocialPost|SocialComment) => row.accountId || (row.authorType==='user'?'me':people.find(a=>a.kind===row.authorType && a.handle===row.authorName)?.id);
  const likedBy=post.likedBy ?? unique([...(post.isLiked ? ['me']:[]),...(post.friendLikes || []).map(name=>'friend:'+clean(name))]);
  const collectedBy=post.collectedBy ?? (post.isCollected?['me']:[]);
  return {...post,images:post.images||[],tags:post.tags||[],likes:post.likes||0,accountId:actor(post),likedBy,collectedBy,isLiked:likedBy.includes(activeId),isCollected:collectedBy.includes(activeId),
    comments:(post.comments||[]).filter(c=>!c.authorCharId || c.authorCharId===post.sparkScopeCharId).map(c=>({...c,accountId:actor(c)}))};
}
export async function readSparkData(char:CharacterProfile,user:UserProfile):Promise<SparkData> {
  const [cfg,state,all]=await Promise.all([readSparkConfig(char.id),DB.getAssetRaw(stateKey(char.id)),DB.getSocialPosts()]);
  const config=cfg ?? await defaults(char,user), local:Space=state ?? empty();
  const people=roster(char,config,local), id=mySpark(config).id;
  const posts=all.filter(p=>p.sparkScopeCharId===char.id && (!p.authorCharId || p.authorCharId===char.id)).map(p=>normalize(p,people,id)).sort((a,b)=>b.timestamp-a.timestamp);
  const peopleIds=new Set(people.map(a=>a.id));
  const follows=Object.fromEntries(Object.entries(local.follows).filter(([from])=>peopleIds.has(from))
    .map(([from,ids])=>[from,ids.filter(to=>peopleIds.has(to))]));
  return {config,secret:local.secret,people,posts,follows,followTimes:local.followTimes,seen:local.views[id]||{},readAt:local.read[id]||0,storyViews:local.stories[id]||[]};
}

// A write reads the current scope, revision, character and target posts under the same IDB lock.
// A late model response can never replace a newer comment or resurrect a deleted post.
type Tx = {posts:Map<string,SocialPost>; people:SparkAccount[]; space:Space; config:SparkConfig; assets:IDBObjectStore; store:IDBObjectStore; put:(p:SocialPost)=>void};
async function write<T>(id:string,cfg:SparkConfig,ids:string[]|'all',apply:(tx:Tx)=>T,settings=false):Promise<T> {
  if (!id) throw new Error('旧记录仅供查看');
  if(cfg.scopeId && cfg.scopeId!==id)throw new Error('无法跨空间写入');
  const db=await openDB();
  const tx=db.transaction(['assets','social_posts','characters'],'readwrite');
  const done=transactionDone(tx,'sparkSpace');
  const store=tx.objectStore('social_posts'),assets=tx.objectStore('assets');
  const character=tx.objectStore('characters').get(id), current=assets.get(configPrefix+id);
  const posts=new Map<string,SocialPost>();
  const remember=(p:SocialPost)=>{if(p?.sparkScopeCharId===id && (!p.authorCharId || p.authorCharId===id)) posts.set(p.id,p);};
  if(ids==='all'){
    const rows=store.getAll();
    rows.onsuccess=()=>rows.result.forEach(remember);
  } else for (const key of unique(ids)) {
    const row=store.get(key);
    row.onsuccess=()=>remember(row.result);
  }
  const data=assets.get(stateKey(id));
  let result!:T, failure:unknown;
  data.onsuccess=()=>{
    try {
      if (!character.result || (current.result?.data?.revision || '')!==cfg.revision
        || (current.result?.data?.scopeId && current.result.data.scopeId!==id)) throw new Error('空间设置已变动，请重新打开');
      const space:Space=data.result?.data ?? empty();
      const config=current.result?.data || cfg;
      const people=roster(character.result,config,space);
      for(const [key,p] of posts) posts.set(key,normalize(p,people,cfg.activeId));
      result=apply({posts,people,space,config,assets,store,put:p=>{
        if(p.sparkScopeCharId!==id) throw new Error('无法跨空间写入');
        store.put(p);
      }});
      assets.put({id:stateKey(id),data:space});
    }catch(e){failure=e;tx.abort();}
  };
  try{await done;}catch(e){throw failure || e;}
  changed(id,settings);
  return result;
}

export async function saveSparkConfig(id:string,cfg:SparkConfig):Promise<SparkConfig> {
  const accounts=cfg.accounts;
  if (!accounts.some(a=>a.kind==='character') || !accounts.some(a=>a.kind==='user'&&a.id==='me') ||
      !accounts.some(a=>a.kind==='user'&&a.id===cfg.activeId) || accounts.some(a=>!a.handle.trim()||!['user','character'].includes(a.kind))
      || unique(accounts.map(a=>a.id)).length!==accounts.length
      || unique(accounts.map(a=>clean(a.handle))).length!==accounts.length) throw new Error('请检查账号和当前身份，昵称不能重复');
  const next={...cfg,scopeId:id,revision:uid()};
  await write(id,cfg,[],({assets,people})=>{
    for (const a of accounts) {
      if (people.some(p=>p.id!==a.id && clean(p.handle)===clean(a.handle)) && !people.some(p=>p.id===a.id && p.handle===a.handle))
        throw new Error('这个昵称已被使用');
    }
    assets.put({id:configPrefix+id,data:next});
  },true);
  // Preserve the legacy chat/backup lookup for previous shares. Never include image bytes or credentials.
  try {
    const handles=oldHandles();
    handles[id]=accounts.filter(a=>a.kind==='character').map(a=>({id:a.id.replace(/^char:/,''),handle:a.handle,note:a.note}));
    localStorage.setItem('spark_char_handles',JSON.stringify(handles));
  } catch { /* The per-world IndexedDB configuration is authoritative. */ }
  return next;
}

function authored(a:SparkAccount,charId:string) {
  return {accountId:a.id,authorName:a.handle,authorAvatar:a.avatar,authorType:a.kind,
    authorCharId:a.kind==='character'?charId:undefined};
}
function makePost(id:string,a:SparkAccount,d:SparkDraft):SocialPost {
  if(!d.content.trim() && !d.images.length && !d.poll?.length && !d.music) throw new Error('先写点什么吧');
  return {...authored(a,id),id:uid(),sparkScopeCharId:id,timestamp:Date.now(),anonymous:a.anonymous,
    content:d.content.trim(),images:d.images.slice(0,9),tags:unique(d.tags.map(t=>t.replace(/^#/,'').trim()).filter(Boolean)).slice(0,12),
    title:d.title || '',story:d.story,poll:d.poll?.slice(0,4),music:d.music,likes:0,likedBy:[],collectedBy:[],isLiked:false,isCollected:false,comments:[]};
}
function addComment(p:SocialPost,a:SparkAccount,text:string,replyTo?:string,translation?:string) {
  const content=text.trim().slice(0,1200);
  if(!content || (replyTo && !p.comments.some(c=>c.id===replyTo)))return;
  if(p.comments.some(c=>c.accountId===a.id && c.replyTo===replyTo && c.content===content))return;
  const c={id:uid(),...authored(a,p.sparkScopeCharId!),content,translation,likes:0,replyTo,at:Date.now()};
  p.comments.push(c);
  return c.id;
}
// A reader's direct reply addresses one account, even if another account
// belongs to the same character. An unavailable recipient cannot be replaced.
// undefined = open thread, null = do not answer this comment directly.
export function sparkAnswerBy(p:SocialPost,c:SocialComment,accounts:Map<string,SparkAccount>) {
  if(accounts.get(c.accountId!)?.kind!=='user')return undefined;
  const recipient=c.replyTo?p.comments.find(row=>row.id===c.replyTo):p;
  const a=recipient && accounts.get(recipient.accountId!);
  if(!a || (recipient?.authorType && a.kind!==recipient.authorType))return null;
  if(a.kind==='user')return c.replyTo?null:undefined;
  return a.id;
}
function liked(p:SocialPost | SocialComment,id:string,add:boolean) {
  const before=p.likedBy || [];
  if(before.includes(id)===add)return;
  p.likedBy=add ? [...before,id] : before.filter(x=>x!==id);
  p.likes=Math.max(0,p.likes+(add?1:-1));
  if('sparkScopeCharId' in p) p.likeTimes={...p.likeTimes,[id]:Date.now()};
}
function follow(s:Space,from:string,to:string,add:boolean) {
  const before=s.follows[from]||[];
  if(from===to || before.includes(to)===add)return;
  s.follows[from]=add ? [...before,to] : before.filter(x=>x!==to);
  if(add)s.followTimes[link(from,to)]=Date.now();
  else delete s.followTimes[link(from,to)];
}
export async function commitSparkBatch(id:string,cfg:SparkConfig,batch:SparkBatch):Promise<SocialPost[]> {
  if(!cfg.presetId || !cfg.revision) return [];
  const targets=[...batch.interactions,...(batch.translations || [])].map(i=>i.postId);
  return write(id,cfg,targets,({people,space,posts,put,config})=>{
    const list=new Map(people.map(a=>[a.id,a]));
    // Validate the switch, the first post and uniqueness again inside the same IDB
    // transaction. Two tabs cannot create two aliases or overwrite an existing one.
    const proposed=batch.secret;
    if(config.allowSecret && !space.secret && proposed?.kind==='character' && proposed.id.startsWith('npc:')
      && proposed.handle.trim() && !list.has(proposed.id)
      && !people.some(a=>clean(a.handle)===clean(proposed.handle))
      && batch.posts.some(p=>p.authorId===proposed.id && p.content?.trim() && !p.story)){
      space.secret={id:proposed.id,handle:proposed.handle.trim(),bio:proposed.bio,note:proposed.note,
        kind:'character',avatar:'',anonymous:true,allowReveal:true};
      list.set(space.secret.id,space.secret);
    }
    if(space.secret && !config.allowSecret)list.delete(space.secret.id);
    for(const s of batch.strangers){
      if(!s.id.startsWith('npc:') || s.kind!=='stranger' || !s.handle.trim() || list.has(s.id) ||
        [...list.values()].some(a=>clean(a.handle)===clean(s.handle)))continue;
      const npc={...s,avatar:'',note:'',anonymous:false,allowReveal:false};
      space.strangers.push(npc);
      list.set(npc.id,npc);
    }
    const writer=(key:string)=>{const a=list.get(key);return a && a.kind!=='user'?a:undefined;};
    const updated=new Map<string,SocialPost>();
    for(const d of batch.posts) {
      const a=writer(d.authorId);
      if(!a || !d.content?.trim())continue;
      const p=makePost(id,a,{...d,images:[]});
      p.translation=d.translation;
      p.prompts=d.prompts?.slice(0,3);
      p.descriptions=d.descriptions?.slice(0,3);
      p.photoType=d.photoType;
      for(const key of d.likes || []) if(writer(key) && key!==a.id)liked(p,key,true);
      const comments:(string|undefined)[]=[];
      for(const c of d.comments || []) {
        const by=writer(c.authorId),parent=c.parentIndex===undefined ? undefined : comments[c.parentIndex];
        comments.push(by && (c.parentIndex===undefined || parent)?addComment(p,by,c.content,parent,c.translation):undefined);
      }
      updated.set(p.id,p);
    }
    const interactionIds:(string|undefined)[]=[];
    for(const [index,i] of batch.interactions.entries()) {
      const p=posts.get(i.postId),a=writer(i.authorId);
      if(!p || !a || (p.story && !storyActive(p)))continue;
      const replyTo=i.parentIndex===undefined?i.replyTo:interactionIds[i.parentIndex];
      if(i.parentIndex!==undefined && (i.replyTo || !replyTo))continue;
      if(replyTo){
        const parent=p.comments.find(c=>c.id===replyTo);
        if(!parent || !list.has(parent.accountId!))continue;
        const required=sparkAnswerBy(p,parent,list);
        if(required!==undefined && required!==a.id)continue;
      }
      if(i.like && a.id!==p.accountId)liked(p,a.id,true);
      if(i.content)interactionIds[index]=addComment(p,a,i.content,replyTo,i.translation);
      updated.set(p.id,p);
    }
    // Only patch the original text we sent. Keep newer comments, likes and
    // translations even when a second tab finishes a refresh first.
    for(const patch of batch.translations || []) {
      const p=posts.get(patch.postId);
      if(!p || (p.story && !storyActive(p)) || !writer(patch.authorId))continue;
      const row=patch.commentId===undefined ? p : p.comments.find(c=>c.id===patch.commentId);
      if(!row || row.accountId!==patch.authorId || row.content!==patch.content || !needsSparkTranslation(row))continue;
      row.translation=patch.translation;
      updated.set(p.id,p);
    }
    for(const item of batch.follows) if(writer(item.from) && list.has(item.to))follow(space,item.from,item.to,true);
    updated.forEach(put);
    return [...updated.values()];
  });
}

// Only the explicit confirmation in a profile calls this. A miss has no effect
// on chat, on future registration or on other characters' data.
export const guessSparkAccount=(id:string,cfg:SparkConfig,accountId:string)=>
  write(id,cfg,[],({config,space,people})=>{
    if(!config.allowSecret || !accountId.startsWith('npc:') || !people.some(p=>p.id===accountId))
      throw new Error('账号或设置已变动，请重新打开主页');
    if(space.secret?.id!==accountId)return false;
    space.secret.discoveredAt ||= Date.now();
    return true;
  });

export const sparkPicturePrompt = (p:SocialPost,index:number) =>
  p.authorType && p.authorType !== 'user' && p.accountId !== 'me' ? (p.prompts?.[index]?.trim() || p.descriptions?.[index]?.trim() || '') : '';

// The feed resolves older authors by handle. Apply that same mapping to just
// the requested row, without rescanning the entire photo archive or migrating it.
export async function readSparkPicture(id:string,postId:string,revision:string) {
  const db=await openDB();
  const request=db.transaction('social_posts').objectStore('social_posts').get(postId);
  const [post,stored]=await Promise.all([new Promise<SocialPost|undefined>((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  }), readSparkConfig(id)]);
  if(!post || post.sparkScopeCharId!==id || (post.authorCharId && post.authorCharId!==id)
    || (stored?.revision || '')!==revision)return;
  if(stored && post.accountId)return {current:stored,saved:post};
  const owner=await DB.getCharacter(id);
  if(!owner)return;
  const current=stored ?? await defaults(owner,await DB.getUserProfile() ?? {name:'我',avatar:'',bio:''});
  const people=roster(owner,current,await DB.getAssetRaw(stateKey(id)) ?? empty());
  const saved=normalize(post,people,current.activeId);
  if(!saved.accountId || (!post.accountId && people.filter(a=>a.kind===post.authorType && a.handle===post.authorName).length!==1)){
    throw new Error('无法确认旧动态的作者，请核对这个世界的账号和社交圈');
  }
  return {current,saved};
}

// Ignore concurrent likes and replies, but never replace a changed slot or expose
// a new owner's appearance after an account / anonymity change.
export function sameSparkPicture(p:SocialPost,expected:SocialPost,index:number) {
  return p.id===expected.id && p.accountId===expected.accountId && p.authorType===expected.authorType && p.authorName===expected.authorName
    && p.authorCharId===expected.authorCharId && p.anonymous===expected.anonymous && p.photoType===expected.photoType
    && (p.images?.[index] || '')===(expected.images?.[index] || '')
    && sparkPicturePrompt(p,index)===sparkPicturePrompt(expected,index);
}

export async function saveSparkImage(id:string,postId:string,index:number,ref:string,revision:string,expected?:SocialPost,initial?:SparkConfig) {
  const config=await readSparkConfig(id) ?? (revision==='' && initial?.scopeId===id ? initial : undefined);
  if(!config || config.revision!==revision || !Number.isInteger(index) || index<0 || !ref)return false;
  return write(id,config,[postId],({posts,put})=>{
    const p=posts.get(postId);
    if(!p || !sparkPicturePrompt(p,index) || (expected ? !sameSparkPicture(p,expected,index) : !!p.images[index]))return false;
    while(p.images.length<=index)p.images.push('');
    p.images[index]=ref;
    put(p);
    return true;
  });
}

export const publishSpark = (id:string,cfg:SparkConfig,draft:SparkDraft) =>
  write(id,cfg,[],({put})=>{const p=makePost(id,mySpark(cfg),draft);put(p);return p;});

export type SparkAction =
  | {type:'like'|'save'|'highlight'|'delete'|'seen'}
  | {type:'vote';option:number}
  | {type:'likeComment'|'deleteComment';commentId:string}
  | {type:'comment';content:string;replyTo?:string};

export async function actSpark(id:string,cfg:SparkConfig,postId:string,action:SparkAction) {
  const me=mySpark(cfg).id;
  await write(id,cfg,[postId],({posts,put,space,store})=>{
    const p=posts.get(postId);
    if(!p)throw new Error('动态已移除');
    if(action.type==='delete'){
      store.delete(p.id);
      for(const views of Object.values(space.views))delete views[p.id];
      for(const key of Object.keys(space.stories))space.stories[key]=space.stories[key].filter(x=>x!==p.id);
      return;
    }
    if(action.type==='seen'){
      const views=space.views[me] ||= {};
      views[p.id]=Math.min(6,(views[p.id] || 0)+1);
      if(p.story)space.stories[me]=unique([...(space.stories[me]||[]),p.id]);
      return;
    }
    if(action.type==='highlight'){
      if(p.story && p.accountId===me)p.highlight=!p.highlight;
    } else {
      if(p.story && !storyActive(p)) throw new Error('限时动态已结束');
      switch(action.type){
        case 'like': liked(p,me,!p.isLiked);p.isLiked=!p.isLiked;break;
        case 'save': p.collectedBy=p.isCollected?p.collectedBy!.filter(x=>x!==me):[...p.collectedBy!,me];p.isCollected=!p.isCollected;break;
        case 'vote':
          if(!p.poll?.[action.option] || p.votes?.[me]!==undefined)return;
          p.votes={...p.votes,[me]:action.option};break;
        case 'comment':
          if(!addComment(p,mySpark(cfg),action.content,action.replyTo))throw new Error('请检查评论内容或回复对象');
          break;
        case 'likeComment': {
          const c=p.comments.find(c=>c.id===action.commentId);
          if(c)liked(c,me,!c.likedBy?.includes(me));break;
        }
        case 'deleteComment': {
          const c=p.comments.find(c=>c.id===action.commentId);
          if(!c || (c.accountId!==me && p.accountId!==me))return;
          const remove=new Set([c.id]);
          p.comments=p.comments.filter(row=>{
            if(row.replyTo && remove.has(row.replyTo))remove.add(row.id);
            return !remove.has(row.id);
          });
        }
      }
    }
    put(p);
  });
}
export const followSpark=(id:string,cfg:SparkConfig,to:string)=>write(id,cfg,[],({space,people})=>{
  if(!people.some(a=>a.id===to))throw new Error('账号已移除');
  follow(space,cfg.activeId,to,!space.follows[cfg.activeId]?.includes(to));
});
export const markSparkRead=(id:string,cfg:SparkConfig)=>write(id,cfg,[],({space})=>{space.read[cfg.activeId]=Date.now();});
export const clearSpark=(id:string,cfg:SparkConfig)=>write(id,cfg,'all',({space,posts,store,assets})=>{
  posts.forEach(p=>store.delete(p.id));
  space.views={};space.stories={};space.read={};
  if(space.secret){
    const key=space.secret.id;
    for(const [from,targets] of Object.entries(space.follows)){
      for(const to of targets)if(from===key || to===key)delete space.followTimes[link(from,to)];
      space.follows[from]=targets.filter(to=>to!==key);
    }
    delete space.follows[key];
    delete space.secret;
  }
  assets.put({id:configPrefix+id,data:{...cfg,revision:uid()}});
},true);

// Pure local ranking. A small deterministic daily lift brings unfamiliar voices into view.
export function sparkRank(data:SparkData,now=Date.now()) {
  const tags=new Map(data.config.interests.map(t=>[clean(t),3]));
  const following=data.follows[data.config.activeId] || [];
  for(const p of data.posts) {
    if((p.story && !storyActive(p,now)) || (data.config.scopeId && data.config.scopeId!==p.sparkScopeCharId))continue;
    const strength=(p.isLiked?2:0)+(p.isCollected?3:0)+Math.min(1,(data.seen[p.id] || 0)*.25);
    if(strength)for(const t of p.tags)tags.set(clean(t),Math.min(9,(tags.get(clean(t))||0)+strength));
  }
  const score=(p:SocialPost)=>{
    let hash=Math.floor(now/86400000);
    for(const c of p.id) hash=Math.imul(31,hash)+c.charCodeAt(0)|0;
    const affinity=p.tags.reduce((n,t)=>Math.max(n,tags.get(clean(t))||0),0);
    const known=following.includes(p.accountId || '');
    const bump=known ? 2 : Math.abs(hash)%7===0 ? 4 : 0;
    return affinity+bump-Math.log2(1+Math.max(0,now-p.timestamp)/3600000)*2-(data.seen[p.id]||0);
  };
  return data.posts.filter(p=>!p.story && p.sparkScopeCharId && (!data.config.scopeId || data.config.scopeId===p.sparkScopeCharId)).map(p=>({p,value:score(p)}))
    .sort((a,b)=>b.value-a.value || b.p.timestamp-a.p.timestamp).map(r=>r.p);
}
export function sparkNotices(data:SparkData) {
  const id=data.config.activeId;
  const rows:{from:string;at:number;text:string;postId?:string}[]=[];
  for(const [from,ids] of Object.entries(data.follows))if(ids.includes(id))rows.push({from,at:data.followTimes?.[link(from,id)] || 0,text:'关注了你'});
  for(const p of data.posts){
    const own=p.accountId===id;
    if(!own && p.story && !storyActive(p) && !p.highlight)continue;
    if(own)for(const from of p.likedBy||[])if(from!==id)rows.push({from,text:'赞了你的动态',at:p.likeTimes?.[from] || p.timestamp,postId:p.id});
    for(const c of p.comments){
      if(c.accountId && c.accountId!==id && (own || (c.replyTo && p.comments.some(other=>other.id===c.replyTo && other.accountId===id))))
        rows.push({from:c.accountId,text:c.content,at:c.at || p.timestamp,postId:p.id});
    }
  }
  return rows.sort((a,b)=>b.at-a.at);
}
