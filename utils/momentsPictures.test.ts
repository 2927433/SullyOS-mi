// @vitest-environment jsdom
import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {CharacterProfile,UserProfile} from '../types';
import CircleSettings from '../components/moments/CircleSettings';
import TimelinePost from '../components/moments/TimelinePost';
import {DB} from './db';
import {defaultNaiState,emptyNaiCharacter,NAI_ASSET_ID} from './nai';
import {
  canDrawMoment,circleActors,commentOnMoment,commitMomentActivity,deleteMoment,listMoments,
  momentPictureSettings,publishMoment,readMomentSettings,saveMomentSettings,
  type MomentPost,type MomentSettings,
} from './moments';
import {generateMomentPicture} from './momentsPictures';

vi.mock('./blobRef', async original=>({
  ...await original<typeof import('./blobRef')>(),
  putImageBlob:vi.fn(async()=> 'blobref:b_' + crypto.randomUUID()),
}));
const char={id:'gallery',name:'青禾',sparkFriends:[{name:'小路',description:'朋友'}]} as CharacterProfile;
const peer={...char,id:'gallery-peer',name:'小青'};
const me={name:'我'} as UserProfile;
const network=vi.fn<typeof fetch>();
const response=()=>new Response('image',{headers:{'Content-Type':'image/png'}});
let settings:MomentSettings;
let portrait:MomentPost, friend:MomentPost, scene:MomentPost, old:MomentPost;
const stored=async(p:MomentPost)=>(await listMoments()).find(r=>r.id===p.id)!;
const draw=(post:MomentPost)=>generateMomentPicture(char,settings,post);

beforeEach(async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.stubGlobal('fetch',network.mockReset().mockImplementation(async()=>response()));
  await DB.saveCharacter(char);
  await DB.saveCharacter(peer);
  for(const p of await listMoments()) await deleteMoment(p.id);
  settings=await saveMomentSettings(char.id,{presetId:'text',revision:'',mode:'manual',pictures:'tap',
    picturePresetId:'land',selfiePresetId:'self',friends:['小路']});
  const [,npc]=circleActors(char,settings);
  await commitMomentActivity(char.id,settings,{interactions:[],posts:[
    {authorId:char.id,text:'肖像',prompt:'one smile',photoType:'selfie'},
    {authorId:npc.id,text:'好友',prompt:'street photographer',photoType:'selfie'},
    {authorId:char.id,text:'风景',prompt:'a hill',photoType:'scenery'},
    {authorId:char.id,text:'昨晚的海边'},
  ]});
  const all=await listMoments();
  [portrait,friend,scene,old]=['肖像','好友','风景','昨晚的海边'].map(text=>all.find(p=>p.text===text)!);
  const state=defaultNaiState();
  state.presets=['land','self'].map(id=>({id,name:id,category:'',positive:id+'-style',negative:''}));
  state.connection.apiKey='test';
  state.characters[char.id]={...emptyNaiCharacter(),includeUser:true,positive:'my-subject'};
  state.characters[peer.id]={...emptyNaiCharacter(),positive:'peer-subject'};
  state.characters.__user__={...emptyNaiCharacter(),positive:'user-subject'};
  await DB.saveAssetRaw(NAI_ASSET_ID,state);
});
afterEach(()=>vi.unstubAllGlobals());

it('manual drawing deduplicates taps, isolates portrait presets and does not attach faces to friends, scenes or old captions',async()=>{
  expect(network).not.toHaveBeenCalled();
  await Promise.all([draw(portrait),draw(portrait)]);
  for(const p of [friend,scene,old]) await draw(p);
  expect(network).toHaveBeenCalledTimes(4);
  const payloads=network.mock.calls.map(([,opts])=>String(opts?.body));
  expect(payloads[0]).toContain('my-subject');
  expect(payloads[0]).toContain('self-style');
  for(const body of payloads.slice(1)){
    expect(body).not.toMatch(/-subject|self-style/);
    expect(body).toContain('land-style');
  }
  expect(payloads[3]).toContain('昨晚的海边');
  expect((await stored(friend)).images).toEqual([expect.stringMatching(/^blobref:/)]);
});

it('redraw keeps the previous photo on error and preserves concurrent comments on success',async()=>{
  await draw(scene);
  const before=await stored(scene);
  network.mockRejectedValueOnce(new Error('failed'));
  await expect(draw(before)).rejects.toThrow();
  expect((await stored(scene)).images).toEqual(before.images);
  network.mockImplementationOnce(async()=>{await commentOnMoment(scene.id,me,'好美');return response();});
  await draw(before);
  const next=await stored(scene);
  expect(next.images).toHaveLength(1);
  expect(next.images).not.toEqual(before.images);
  expect(next.comments[0].text).toBe('好美');
  expect(network).toHaveBeenCalledTimes(3);
});

it('rejects user uploads, other circles, removed posts, stale settings, and late images after opting out',async()=>{
  const id=await publishMoment(me,{text:'我的',audience:[char.id],images:['data:image/png;base64,AQ==']});
  const own=(await listMoments()).find(p=>p.id===id)!;
  await draw(own);
  await generateMomentPicture(peer,settings,friend);
  await expect(saveMomentSettings(peer.id,settings)).rejects.toThrow('角色');
  await deleteMoment(scene.id);
  await expect(draw(scene)).rejects.toThrow('变化');
  await expect(generateMomentPicture(char,{...settings,revision:'old'},portrait)).rejects.toThrow('变化');
  expect(network).not.toHaveBeenCalled();
  network.mockImplementationOnce(async()=>{await saveMomentSettings(char.id,{...settings,pictures:'text'});return response();});
  await expect(draw(friend)).rejects.toThrow('未替换');
  expect((await stored(friend)).images).toEqual([]);
  expect((await stored(own)).images).toEqual(own.images);
  expect((await momentPictureSettings()).has(char.id)).toBe(false);
  expect(canDrawMoment(own,char,settings)).toBe(false);
  expect(network).toHaveBeenCalledOnce();
});

it('shows translations directly under posts and comments; artist controls stay in the enabled circle',async()=>{
  const host=document.createElement('div');
  const root=createRoot(host);
  try {
    const post={...portrait,text:'こんばんは',translation:'晚上好',comments:[{
      author:friend.author,text:'また明日',translation:'明天见',id:'x',at:1,
    }]};
    const fn=vi.fn();
    await act(async()=>root.render(React.createElement(TimelinePost,{post,now:Date.now(),person:a=>a,
      preview:fn,more:fn,profile:fn,comment:fn,audience:fn,draw:fn})));
    expect(host.querySelector('.mc-copy')?.textContent).toBe('こんばんは');
    expect(host.querySelector('.mc-copy + .mc-translation')?.textContent).toBe('晚上好');
    expect(host.querySelector('.mc-comment .mc-translation')?.textContent).toBe('明天见');
    const select=async(c:CharacterProfile)=>{
      await act(async()=>root.render(React.createElement(CircleSettings,{key:c.id,char:c,presets:[],done:fn})));
      await act(async()=>{await readMomentSettings(c.id);await DB.getAssetRaw(NAI_ASSET_ID);});
    };
    await select(char);
    expect(host.querySelector('[aria-label="按需配图"]')).toMatchObject({checked:true});
    expect(host.querySelector('[aria-label="角色自拍"]')).toBeTruthy();
    expect(host.querySelector('[aria-label="NPC 与其他配图"]')).toBeTruthy();
    await select(peer);
    expect(host.querySelector('[aria-label="按需配图"]')).toMatchObject({checked:false});
    expect(host.querySelector('[aria-label="角色自拍"]')).toBeNull();
    expect(network).not.toHaveBeenCalled();
  } finally { await act(async()=>root.unmount()); }
});
