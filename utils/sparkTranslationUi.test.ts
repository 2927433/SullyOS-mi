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
  expect(button.textContent).toBe('查看翻译');
  act(() => button.click());
  expect(button.textContent).toBe('收起翻译');
  expect(button.getAttribute('aria-expanded')).toBe('true');
  return button;
}

it.each([false,true])('动态原文与译文可同看，展开和收起不刷新或跳转，详情模式 %s', detail => {
  render(React.createElement(Post,{post,ctx,detail}));
  expect(host.textContent).not.toContain(post.translation);
  const button = toggle('.sp-caption');
  expect(host.textContent).toContain(post.content);
  expect(host.textContent).toContain(post.translation);
  act(() => button.click());
  expect(host.textContent).not.toContain(post.translation);
  expect(ctx.detail).not.toHaveBeenCalled();
  expect(ctx.refresh).not.toHaveBeenCalled();
});

it('楼中楼与评论单独展开，不触发回复', () => {
  render(React.createElement(Thread,{post,ctx}));
  toggle('.sp-reply.child');
  expect(host.textContent).toContain(post.comments[1].translation);
  expect(host.textContent).not.toContain(post.comments[0].translation);
  toggle('.sp-reply:not(.child)');
  expect(host.textContent).toContain(post.comments[0].translation);
  expect(host.querySelector('.sp-type>button')).toBeNull();
  expect(ctx.refresh).not.toHaveBeenCalled();
});

it('下一条限时动态默认收起译文', () => {
  const close = vi.fn();
  const first = {...post,story:true};
  const second = {...first,id:'next',content:'Late again.',translation:'又迟到了。'};
  ctx.data.posts=[second,first];
  render(React.createElement(Story,{post:first,ctx,close}));
  toggle('.sp-storymain');
  expect(host.textContent).toContain(first.translation);
  render(React.createElement(Story,{post:second,ctx,close}));
  expect(host.textContent).not.toContain(second.translation);
  expect(host.textContent).not.toContain(first.translation);
  expect(ctx.story).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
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
