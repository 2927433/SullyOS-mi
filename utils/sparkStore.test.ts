// @vitest-environment jsdom
import {beforeEach, expect, it} from 'vitest';
import {DB} from './db';
import type {CharacterProfile, UserProfile} from '../types';
import {actSpark, clearSpark, commitSparkBatch, followSpark, guessSparkAccount, markSparkRead, publishSpark, readSparkData, saveSparkConfig, sparkNotices, sparkRank, storyActive} from './sparkStore';
import {sparkShareCard} from './sparkShare';
import type {SparkConfig, SparkBatch} from './sparkTypes';

const user={name:'小雨',avatar:'',bio:''} as UserProfile;
const a={id:'sa',name:'江',avatar:'',sparkFriends:[{name:'小林',description:'同学'}]} as CharacterProfile;
const b={id:'sb',name:'林',avatar:''} as CharacterProfile;
const read=(c=a)=>readSparkData(c,user);
let cfg:SparkConfig;
const batch:SparkBatch={strangers:[],posts:[],interactions:[],follows:[]};
const draft={tags:['咖啡'],content:'周末',images:[]};
const alias={id:'npc:visitor',handle:'风筝',kind:'character' as const,avatar:'private',bio:'日记',note:'私人风格',anonymous:true,allowReveal:true};
const ordinary={...alias,id:'npc:other',kind:'stranger' as const,handle:'友邻'};
const first:SparkBatch={...batch,secret:alias,strangers:[ordinary],posts:[{...draft,authorId:alias.id}]};
beforeEach(async()=>{
  localStorage.clear();
  await DB.clearSocialPosts();
  for(const c of [a,b]){
    await DB.saveCharacter(c);
    await DB.deleteAsset('spark:v2:config:'+c.id);
    await DB.deleteAsset('spark:v2:state:'+c.id);
  }
  cfg=await saveSparkConfig(a.id,{...(await read()).config,presetId:'test'});
});
it('rejects a restored config whose explicit owner does not match its storage key',async()=>{
  await DB.saveAssetRaw('spark:v2:config:'+b.id,{...cfg,world:{background:'另一个世界'}});
  await expect(read(b)).rejects.toThrow('角色不符');
});
it('imports old account data into the intended space without copying private bios',async()=>{
  const profile={...user,bio:'私人资料'};
  const data=await readSparkData(b,profile);
  expect(data.config.accounts[0].bio).toBe('');
  localStorage.setItem('spark_char_handles',JSON.stringify({[b.id]:[{id:'first',handle:'旧名字'},{id:'other',handle:'路过的人'}]}));
  await DB.saveAsset('spark_user_bg','blobref:original');
  await DB.saveAsset('spark_social_profile',JSON.stringify({name:'旧昵称',bio:'公开介绍',avatar:'blobref:portrait'}));
  const {config}=await readSparkData(b,profile);
  expect(config.accounts[0]).toMatchObject({handle:'旧昵称',cover:'blobref:original',avatar:'blobref:portrait',bio:'公开介绍'});
  expect(config.accounts[2]).toMatchObject({id:'char:other',anonymous:true,allowReveal:false,avatar:''});
  expect((await read()).config.accounts[0].handle).toBe(user.name);
  await DB.deleteAsset('spark_user_bg');
  await DB.deleteAsset('spark_social_profile');
});
it('keeps feeds, handles, follows, reads and interactions separate',async()=>{
  await expect(saveSparkConfig(b.id,cfg)).rejects.toThrow();
  await expect(publishSpark(b.id,{...cfg,revision:''},draft)).rejects.toThrow();
  const p=await publishSpark(a.id,cfg,draft);
  const other=await saveSparkConfig(b.id,{...(await read(b)).config,presetId:'other'});
  await followSpark(a.id,cfg,'friend:小林');
  expect((await read(b)).posts).toEqual([]);
  expect((await read(b)).follows).toEqual({});
  await expect(actSpark(b.id,other,p.id,{type:'delete'})).rejects.toThrow();
  await expect(followSpark(b.id,other,'friend:小林')).rejects.toThrow();
  await commitSparkBatch(b.id,other,{...batch,interactions:[{postId:p.id,authorId:'char:default',content:'另一个世界'}]});
  expect((await read()).posts[0].comments).toEqual([]);
  await commitSparkBatch(a.id,cfg,{...batch,follows:[{from:'friend:小林',to:'me'}],interactions:[{postId:p.id,authorId:'char:default',like:true}]});
  expect(sparkNotices(await read())).toHaveLength(2);
  await markSparkRead(a.id,cfg);
  expect((await read()).readAt).toBeGreaterThan(0);
  expect((await read(b)).readAt).toBe(0);
});
it('keeps a secret out of settings, chat and notices until the correct profile is confirmed',async()=>{
  const enabled=await saveSparkConfig(a.id,{...cfg,allowSecret:true});
  const [post]=await commitSparkBatch(a.id,enabled,first);
  const data=await read();
  expect(data.secret).toMatchObject({id:alias.id,avatar:''});
  expect(data.config.accounts).toEqual(cfg.accounts);
  expect(data.people.find(t=>t.id===alias.id)?.handle).toBe(alias.handle);
  expect(sparkNotices(data)).toEqual([]);
  expect(localStorage.getItem('spark_char_handles')).not.toContain(alias.handle);
  const card=sparkShareCard(post,data,a.id);
  expect(card.recognition).toBeUndefined();
  expect(JSON.stringify(card)).not.toMatch(/私人风格|visitor|private/);
  await expect(guessSparkAccount(a.id,enabled,ordinary.id)).resolves.toBe(false);
  expect((await read()).secret?.discoveredAt).toBeUndefined();
  await expect(guessSparkAccount(b.id,enabled,alias.id)).rejects.toThrow();
  expect((await read(b)).secret).toBeUndefined();
  await expect(guessSparkAccount(a.id,enabled,alias.id)).resolves.toBe(true);
  const found=await read();
  expect(found.secret?.discoveredAt).toBeGreaterThan(0);
  expect(sparkShareCard(post,found,a.id).recognition).toBe('discovered');
  expect(card.recognition).toBeUndefined();
  await followSpark(a.id,enabled,alias.id);
  await clearSpark(a.id,enabled);
  expect((await read()).secret).toBeUndefined();
  expect((await read()).follows.me).not.toContain(alias.id);
});
it('rejects unsolicited, duplicate and empty registrations, and preserves past posts on opt-out',async()=>{
  await commitSparkBatch(a.id,cfg,first);
  expect((await read()).secret).toBeUndefined();
  const enabled=await saveSparkConfig(a.id,{...cfg,allowSecret:true});
  await commitSparkBatch(a.id,enabled,{...first,posts:[]});
  await commitSparkBatch(a.id,enabled,{...first,posts:first.posts.map(t=>({...t,story:true}))});
  expect((await read()).secret).toBeUndefined();
  await Promise.all([commitSparkBatch(a.id,enabled,first),commitSparkBatch(a.id,enabled,{
    ...first,secret:{...alias,id:'npc:duplicate',handle:'大海'},posts:[{...draft,authorId:'npc:duplicate'}]
  })]);
  const before=await read();
  expect(before.posts).toHaveLength(1);
  const off=await saveSparkConfig(a.id,{...enabled,allowSecret:false});
  await commitSparkBatch(a.id,off,{...batch,posts:[{...draft,authorId:before.secret!.id}]});
  await expect(guessSparkAccount(a.id,off,before.secret!.id)).rejects.toThrow();
  expect((await read()).posts).toEqual(before.posts);
});
it('separates identity actions, preserves posts across switches and rejects stale writers',async()=>{
  const p=await publishSpark(a.id,cfg,draft);
  await Promise.all([actSpark(a.id,cfg,p.id,{type:'like'}),actSpark(a.id,cfg,p.id,{type:'save'}),actSpark(a.id,cfg,p.id,{type:'seen'})]);
  const next=await saveSparkConfig(a.id,{...cfg,activeId:'alias',accounts:[...cfg.accounts,{...cfg.accounts[0],handle:'夏天',id:'alias',anonymous:true}]});
  await expect(actSpark(a.id,cfg,p.id,{type:'delete'})).rejects.toThrow();
  expect((await read()).posts[0]).toMatchObject({likes:1,isLiked:false,isCollected:false});
  expect((await read()).seen).toEqual({});
  await actSpark(a.id,next,p.id,{type:'like'});
  await saveSparkConfig(a.id,{...next,activeId:'me'});
  expect((await read()).posts[0]).toMatchObject({likes:2,isLiked:true,isCollected:true});
  expect((await read()).seen[p.id]).toBe(1);
});
it('checks expiry at vote time and preserves the archive after 24 hours',async()=>{
  const p=await publishSpark(a.id,cfg,{...draft,story:true,poll:['茶','咖啡']});
  await actSpark(a.id,cfg,p.id,{type:'vote',option:0});
  await actSpark(a.id,cfg,p.id,{type:'vote',option:1});
  expect(storyActive(p,p.timestamp+86400000)).toBe(false);
  expect(storyActive(p,p.timestamp+86399999)).toBe(true);
  await DB.saveSocialPost({...((await read()).posts[0]),timestamp:Date.now()-86400000});
  await expect(actSpark(a.id,cfg,p.id,{type:'like'})).rejects.toThrow();
  await actSpark(a.id,cfg,p.id,{type:'highlight'});
  expect((await read()).posts[0]).toMatchObject({votes:{me:0},highlight:true});
  expect(sparkRank(await read())).toHaveLength(0);
});
it('retains concurrent local replies, counts likes and deletes only one branch',async()=>{
  const [p]=await commitSparkBatch(a.id,cfg,{...batch,posts:[{...draft,authorId:'friend:小林'}]});
  await actSpark(a.id,cfg,p.id,{type:'comment',content:'一起去？'});
  const commentId=(await read()).posts[0].comments[0].id;
  await commitSparkBatch(a.id,cfg,{...batch,interactions:[{postId:p.id,authorId:'friend:小林',content:'好',replyTo:commentId}]});
  await actSpark(a.id,cfg,p.id,{type:'comment',content:'出发'});
  await actSpark(a.id,cfg,p.id,{type:'likeComment',commentId});
  expect((await read()).posts[0].comments[0].likes).toBe(1);
  expect(sparkNotices(await read())[0].text).toBe('好');
  await actSpark(a.id,cfg,p.id,{type:'deleteComment',commentId});
  expect((await read()).posts[0].comments.map(c=>c.content)).toEqual(['出发']);
});
it('uses affinity locally and keeps legacy posts out of recommendations and resets',async()=>{
  const p=await publishSpark(a.id,cfg,draft);
  const q=await publishSpark(a.id,cfg,{...draft,tags:['音乐']});
  await DB.saveSocialPost({...q,id:'legacy',sparkScopeCharId:undefined});
  const d=await read();
  d.config.interests=['咖啡'];
  await actSpark(a.id,cfg,p.id,{type:'save'});
  const ranked=sparkRank({...d,posts:(await read()).posts});
  expect(ranked.map(r=>r.id)).toEqual([p.id,q.id]);
  await clearSpark(a.id,cfg);
  await expect(publishSpark(a.id,cfg,draft)).rejects.toThrow();
  expect((await DB.getSocialPosts()).map(t=>t.id)).toEqual(['legacy']);
});
