// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Post, Story, Thread, type FeedProps } from '../components/social/SparkFeed';
import type { SocialPost } from '../types';
import type { SparkAccount } from './sparkTypes';

let root: Root, host: HTMLDivElement, ctx: FeedProps, post: SocialPost;
const me: SparkAccount = { id:'me', handle:'me', kind:'user', avatar:'', bio:'', note:'', anonymous:false, allowReveal:false };
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn());
  host = document.createElement('div');
  root = createRoot(host);
  post = {
    id:'post', accountId:'author', authorName:'rain', authorAvatar:'', authorType:'character',
    content:'Hope you all leave work early.', translation:'希望大家都能早点下班。', title:'',
    timestamp:Date.now(), likes:0, isCollected:false, isLiked:false, tags:['work'], images:[],
    comments:[
      {id:'c1', authorName:'sea', authorType:'friend', content:'Still at the office?', translation:'还在办公室吗？', likes:0},
      {id:'c2', authorName:'rain', authorType:'character', replyTo:'c1', content:'Almost done.', translation:'快忙完了。', likes:0},
    ],
  };
  ctx = {
    me, now:post.timestamp, people:new Map(), busy:'',
    data:{
      posts:[post], people:[], follows:{}, seen:{}, readAt:0, storyViews:[],
      config:{presetId:'api', prompt:'', mode:'manual', pictures:'tap', onlyChar:true, interests:[], accounts:[me], activeId:'me', revision:'1'},
    },
    action:vi.fn(), visit:vi.fn(), follow:vi.fn(), story:vi.fn(), create:vi.fn(), detail:vi.fn(),
    tag:vi.fn(), preview:vi.fn(), menu:vi.fn(), picture:vi.fn(), share:vi.fn(), refresh:vi.fn(),
  };
});
afterEach(() => {
  act(() => root.unmount());
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
const render = (node:React.ReactNode) => act(() => root.render(node));
function toggle(where:string) {
  const button = host.querySelector<HTMLButtonElement>(where+' .sp-translate')!;
  expect(button.textContent).toBe('收起翻译');
  expect(button.getAttribute('aria-expanded')).toBe('true');
  act(() => button.click());
  expect(button.textContent).toBe('查看翻译');
  expect(button.getAttribute('aria-expanded')).toBe('false');
  return button;
}

it.each([false,true])('动态原文与译文可同看，展开和收起不刷新或跳转，详情模式 %s', detail => {
  render(React.createElement(Post,{post,ctx,detail}));
  expect(host.textContent).toContain(post.translation);
  const button = toggle('.sp-caption');
  expect(host.textContent).toContain(post.content);
  expect(host.textContent).not.toContain(post.translation);
  act(() => button.click());
  expect(host.textContent).toContain(post.translation);
  expect(ctx.detail).not.toHaveBeenCalled();
  expect(ctx.refresh).not.toHaveBeenCalled();
});

it('楼中楼与评论默认展开，可单独收起，不触发回复', () => {
  render(React.createElement(Thread,{post,ctx}));
  expect(host.textContent).toContain(post.comments[1].translation);
  toggle('.sp-reply.child');
  expect(host.textContent).not.toContain(post.comments[1].translation);
  expect(host.textContent).toContain(post.comments[0].translation);
  expect(host.querySelector('.sp-type>button')).toBeNull();
  expect(ctx.refresh).not.toHaveBeenCalled();
});

it('切换到下一条日文限时动态默认展开译文', () => {
  const close = vi.fn();
  const first = {...post,story:true};
  const second = {...first,id:'next',content:'また遅刻した。',translation:'又迟到了。'};
  ctx.data.posts=[second,first];
  render(React.createElement(Story,{post:first,ctx,close}));
  expect(host.textContent).toContain(first.translation);
  toggle('.sp-storymain');
  render(React.createElement(Story,{post:second,ctx,close}));
  expect(host.textContent).toContain(second.translation);
  expect(host.textContent).not.toContain(first.translation);
  expect(ctx.story).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
});

it.each([false,true])('第 2 张照片可单独重画，不影响查看大图或触发刷新，详情模式 %s', detail=>{
  const p = {...post,images:['data:image/png;base64,QQ==','data:image/png;base64,Qg=='],prompts:['one','two']};
  render(React.createElement(Post,{post:p,ctx,detail}));
  act(()=>host.querySelector<HTMLButtonElement>('[aria-label="重画第 2 张照片"]')!.click());
  expect(ctx.picture).toHaveBeenCalledWith(p,1,true);
  expect(ctx.preview).not.toHaveBeenCalled();
  act(()=>host.querySelectorAll<HTMLButtonElement>('[aria-label="查看大图"]')[1].click());
  expect(ctx.preview).toHaveBeenCalledWith(p,1);
  expect(ctx.refresh).not.toHaveBeenCalled();
  render(React.createElement(Post,{post:{...p,authorType:'user'},ctx,detail}));
  expect(host.querySelector('.sp-redraw')).toBeNull();
});

it('限时动态支持重画，纯文字模式不显示入口',()=>{
  const p={...post,story:true,images:['data:image/png;base64,QQ=='],descriptions:['树上的雪']};
  ctx.data.posts=[p];
  render(React.createElement(Story,{post:p,ctx,close:vi.fn()}));
  act(()=>host.querySelector<HTMLButtonElement>('.sp-storymain .sp-redraw')!.click());
  expect(ctx.picture).toHaveBeenCalledWith(p,0,true);
  ctx.data.config.pictures='text';
  render(React.createElement(Story,{post:p,ctx,close:vi.fn()}));
  expect(host.querySelector('.sp-redraw')).toBeNull();
});

it('旧帖和漏译的评论沿用原有刷新入口，中文和本人发言不提示补译', () => {
  const old = {...post,translation:undefined};
  render(React.createElement(Post,{post:old,ctx,detail:true}));
  expect(host.querySelector('.sp-translate')).toBeNull();
  render(React.createElement(Thread,{post:old,ctx}));
  expect(host.textContent).toContain('看新回应并补译');
  const missing = {...post.comments[0],translation:undefined};
  const current = {...post,comments:[missing]};
  render(React.createElement(Thread,{post:current,ctx}));
  const button=host.querySelector<HTMLButtonElement>('.sp-pill')!;
  expect(button.textContent).toContain('看新回应并补译');
  act(() => button.click());
  expect(ctx.refresh).toHaveBeenCalledTimes(1);
  expect(ctx.refresh).toHaveBeenCalledWith(current);
  render(React.createElement(Thread,{post:{...current,comments:[{...missing,authorType:'user'},{...missing,id:'cn',content:'再见'}]},ctx}));
  expect(host.textContent).toContain('看看新回应');
});
