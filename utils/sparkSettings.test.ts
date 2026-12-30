// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SparkSettings from '../components/social/SparkSettings';
import type { ApiPreset, CharacterProfile } from '../types';
import type { SparkAccount, SparkConfig } from './sparkTypes';
import { handleLocalBack } from './localBackHandlers';
import { putImageBlob } from './blobRef';

vi.mock('./file', () => ({ processImageToBlob: async () => new Blob(['avatar']) }));
vi.mock('./blobRef', () => ({
  putImageBlob: vi.fn(async () => 'blobref:test'),
  isImageValue: Boolean, useBlobRefUrl: (src: string) => src
}));
vi.mock('./socialGeneration', () => ({ getSparkHandles: vi.fn() }));

vi.mock('./naiService',()=>({loadNaiState:async()=>({presets:[{id:'art',name:'手绘',category:'水彩'},{id:'rain',name:'雨天'}]})}));
const onBack = vi.fn(), onFriends = vi.fn(), onClear = vi.fn(), onExtract = vi.fn(), onImport = vi.fn();
const onSave = vi.fn(async (updated: SparkConfig) => {
  config = updated;
  draw();
});
const presets = [{ id: 'p', group: '社交', name: '星河', config: { model: 'txt-3', apiKey: 'key-not-for-dom' } }] as ApiPreset[];
let config: SparkConfig;
let root: Root, host: HTMLDivElement, char: CharacterProfile;
let initial: 'accounts' | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn());
  initial = undefined;
  char = { id: 'a', name: '明', avatar: '/a.jpg', sparkFriends: [{ name: '星星', description: '朋友' }] } as CharacterProfile;
  const me: SparkAccount = { id: 'me', kind: 'user', handle: '小雪', avatar: '', bio: '', note: '', anonymous: false, allowReveal: false };
  config = {
    mode: 'manual', prompt: '', presetId: '', pictures: 'tap', onlyChar: true, activeId: 'me',
    accounts: [me, { ...me, id: 'char:a', handle: '小明', kind: 'character', avatar: char.avatar, note: '旧账号' }],
    interests: [], revision: 'v1'
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  expect(handleLocalBack()).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  host.remove();
  vi.unstubAllGlobals();
});

function draw(extra: SparkAccount[] = []) {
  root.render(React.createElement(SparkSettings, {
    char, config, presets, initial, onSave, onBack, onExtract, onFriends, onClear, onImport,
    people: [...config.accounts, { ...config.accounts[0], kind: 'stranger', id: 'random', handle: 'cloud' }, ...extra]
  }));
}
const mount = () => act(async () => draw());
const named = (name: string) => Array.from(host.querySelectorAll<HTMLElement>('button, label'))
  .find(el => el.getAttribute('aria-label') === name || el.textContent?.trim().startsWith(name));
const press = (name: string) => act(async () => {
  const el = named(name);
  expect(el, name).toBeDefined();
  el!.click();
});
const back = () => act(async () => { expect(handleLocalBack()).toBe(true); });
const enter = (selector: string, value: string) => act(async () => {
  const el = host.querySelector(selector)!;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
});

it('只保存当前空间的方案引用和偏好，设置不会触发生成', async () => {
  await mount();
  await press('独立 API 与更新');
  await press('聊天联动');
  await press('保存');
  expect(host.textContent).toContain('请先选择');
  expect(onSave).not.toHaveBeenCalled();
  await enter('select', 'p');
  await enter('textarea', '只拍日常');
  expect(host.textContent).toContain('社交 / 星河 · txt-3');
  expect(host.innerHTML).not.toContain('key-not-for-dom');
  await press('保存');
  expect(config).toMatchObject({ presetId: 'p', mode: 'chat', prompt: '只拍日常' });
  await press('配图方式');
  await press('自动配图');
  await press('仅自动生成');
  await press('保存');
  await press('兴趣偏好');
  await press('摄影');
  await enter('input[type=text]', '#手帐');
  await press('保存');
  expect(config).toMatchObject({ pictures: 'auto', onlyChar: false, interests: ['摄影', '手帐'], mode: 'chat', presetId: 'p' });
  expect(config.accounts[1].note).toBe('旧账号');
  expect(onExtract).not.toHaveBeenCalled();
});

it('我的小号默认匿名且禁止掉马，可切换身份，移除当前小号时回到主号', async () => {
  initial = 'accounts';
  await mount();
  await press('添加我的小号');
  await enter('input[type=text]', '＠ＣＬＯＵＤ');
  await press('保存');
  expect(host.textContent).toContain('这个昵称已被占用');
  await enter('input[type=text]', '@小云');
  await press('保存');
  expect(config.accounts[2]).toMatchObject({ id: expect.stringMatching(/^alt:/), anonymous: true, allowReveal: false, avatar: '', handle: '小云' });
  await press('切换至 小云');
  expect(config.activeId).toBe(config.accounts[2].id);
  await press('编辑 小云');
  await press('移除账号');
  await back();
  expect(config.accounts.length).toBe(3);
  await press('移除账号');
  await act(async () => host.querySelector<HTMLButtonElement>('[role=alertdialog] button')!.click());
  expect(config.activeId).toBe('me');
  expect(config.accounts.length).toBe(2);
  await press('编辑 小雪');
  expect(named('移除账号')).toBeUndefined();
  await back();
  await back();
  expect(onBack).toHaveBeenCalledOnce();
});

it('仅剩一个角色账号时不能移除，匿名不沿用角色头像，公开后再次匿名需重新允许掉马', async () => {
  await mount();
  await press('账号管理');
  await press('编辑 小明');
  expect(named('移除账号')).toBeUndefined();
  await press('匿名身份');
  expect(host.querySelector('img')).toBeNull();
  await press('允许掉马');
  await press('保存');
  expect(config.accounts[1]).toMatchObject({ anonymous: true, allowReveal: true, avatar: '' });
  await press('编辑 小明');
  await press('匿名身份');
  await press('匿名身份');
  await press('保存');
  expect(config.accounts[1].allowReveal).toBe(false);
  await press('添加 TA 的小号');
  await enter('input[type=text]', '山海');
  const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [new File(['photo'], 'test.jpg', { type: 'image/jpeg' })] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await press('保存');
  expect(putImageBlob).toHaveBeenCalledOnce();
  expect(config.accounts[2]).toMatchObject({ kind: 'character', id: expect.stringMatching(/^char:/), avatar: 'blobref:test' });
});

it('社交圈只在主动提取时调用独立方案，保留手填朋友，核对后才写入', async () => {
  config.presetId = 'p';
  onExtract.mockResolvedValueOnce({friends:[
    {name:'星星',description:'不要覆盖',source:'profile'},
    {name:'小熊',description:'同学',source:'profile',evidence:'明的同学是小熊'},
    {name:'小云',description:'原作角色',source:'canon'},
  ],lore:[]});
  await mount();
  await press('社交圈');
  expect(onExtract).not.toHaveBeenCalled();
  await press('从角色设定和世界书提取');
  expect(onExtract).toHaveBeenCalledOnce();
  expect(onExtract).toHaveBeenCalledWith('p', expect.any(AbortSignal));
  expect(host.textContent).not.toContain('小云');
  expect(host.textContent).not.toContain('不要覆盖');
  expect(named('保存')).toBeUndefined();
  await press('编辑朋友 小熊');
  expect(host.textContent).toContain('明的同学是小熊');
  await press('确认加入');
  expect(onFriends).not.toHaveBeenCalled();
  await press('保存');
  expect(onFriends).toHaveBeenCalledWith([{ name: '星星', description: '朋友' }, { name: '小熊', description: '同学' }]);
  await press('社交圈');
  await press('编辑朋友 星星');
  await press('移除');
  await press('保存');
  expect(onFriends).toHaveBeenCalledOnce();
  await press('确认清空');
  expect(onFriends).toHaveBeenLastCalledWith([]);
});

it('停止提取后，即使结果晚到也不会覆盖原有好友或未保存的手填内容', async () => {
  config.presetId = 'p';
  onExtract.mockImplementationOnce((_id: string, signal: AbortSignal) =>
    new Promise(resolve => signal.addEventListener('abort', () => resolve([{name:'迟到',description:'同学',source:'profile'}]))));
  await mount();
  await press('社交圈');
  await enter('textarea', '流水|城南的邻居');
  await press('从角色设定和世界书提取');
  await press('停止');
  expect(onExtract.mock.calls[0][1].aborted).toBe(true);
  expect(host.querySelector('textarea')?.value).toBe('流水|城南的邻居');
  expect(onFriends).not.toHaveBeenCalled();
});

it('世界观五个字段只在本角色点击保存后更新，切换角色时不会带出屏蔽词', async () => {
  const original = { ...config, scopeId:'a' };
  config = original;
  await mount();
  await press('世界观');
  const values = ['海港','大二','实习生','不提家人','夜船'];
  const fields = Array.from(host.querySelectorAll('textarea'));
  expect(fields.map(el => el.maxLength)).toEqual([1600,400,400,800,500]);
  for(const [i,el] of fields.entries()) await enter('textarea[aria-label="'+el.getAttribute('aria-label')+'"]',values[i]);
  expect(onSave).not.toHaveBeenCalled();
  await press('保存');
  expect(onSave).toHaveBeenCalledWith({ ...original, world:{
    background:'海港',timeline:'大二',publicIdentity:'实习生',rules:'不提家人',secrets:'夜船'
  }});
  expect(onExtract).not.toHaveBeenCalled();
  await press('世界观');
  char = {...char,id:'b'};
  config = {...original,scopeId:'b'};
  await mount();
  await press('世界观');
  expect(Array.from(host.querySelectorAll('textarea')).every(el=>!el.value)).toBe(true);
});

it('允许原作补全即时保存，按角色关闭；原作项必须勾选，编辑分组和知情后再确认保存', async () => {
  const original={...config,presetId:'p',scopeId:'a'};
  config=original;
  char={...char,sparkFriends:[{name:'星星',description:'朋友',group:'家庭',knowledge:'close'}]};
  onExtract.mockResolvedValueOnce({friends:[
    {name:'伍',description:'停车场同事',source:'profile',group:'同事'},
    {name:'阿香',description:'老师',source:'canon',group:'其他'},
    {name:'阿花',description:'邻居',source:'canon'},
  ],lore:[]});
  await mount();
  await press('社交圈');
  const activeMode=()=>host.querySelector('.spset-tabs [aria-pressed=true]')?.textContent;
  expect(activeMode()).toBe('仅本地设定');
  await press('原作补全');
  expect(onSave).toHaveBeenCalledWith({...original,extractionMode:'canon',allowCanon:true});
  expect(onExtract).not.toHaveBeenCalled();
  await enter('textarea','小梅|画师');
  await press('从角色设定和世界书提取');
  expect(host.textContent).toContain('已选 1 / 3');
  const select=(name:string)=>act(async()=>host.querySelector<HTMLInputElement>('[aria-label="选中 '+name+'"]')!.click());
  await select('伍');
  await select('阿香');
  await press('编辑朋友 阿香');
  await enter('input[aria-label="朋友姓名"]','阿湘');
  await enter('textarea[aria-label="公开印象"]','美术老师');
  await enter('input[aria-label="分组"]','画室');
  await enter('select[aria-label="知情范围"]','trusted');
  await press('确认加入');
  expect(onFriends).not.toHaveBeenCalled();
  await press('画室');
  expect(named('编辑朋友 阿湘')).toBeTruthy();
  expect(named('编辑朋友 星星')).toBeUndefined();
  await press('保存');
  expect(onFriends).toHaveBeenCalledWith([
    char.sparkFriends![0],{name:'小梅',description:'画师'},
    {name:'阿湘',description:'美术老师',group:'画室',knowledge:'trusted'}
  ]);
  expect(onExtract).toHaveBeenCalledOnce();
  char={...char,id:'b',sparkFriends:[]};
  config={...original,scopeId:'b'};
  await mount();
  await press('社交圈');
  expect(activeMode()).toBe('仅本地设定');
  expect(host.textContent).not.toContain('阿湘');
});

it('取消核对保留手填未保存内容；返回退出和切换角色不会写入候选',async()=>{
  config={...config,presetId:'p',allowCanon:true};
  const picks=[{name:'原作人物',source:'canon',description:'咖啡店老板'}];
  onExtract.mockResolvedValue({friends:picks,lore:[]});
  await mount();
  await press('社交圈');
  await enter('textarea','小松|同事');
  await press('从角色设定和世界书提取');
  await press('确认加入');
  expect(host.textContent).toContain('请先选择');
  await press('取消提取');
  expect(host.querySelector('textarea')?.value).toBe('小松|同事');
  await press('从角色设定和世界书提取');
  char={...char,id:'b',sparkFriends:[]};
  await mount();
  expect(host.textContent).not.toContain('原作人物');
  expect(onFriends).not.toHaveBeenCalled();
});

it('原名单可以分组并逐人修改，批量添加不得覆盖已设知情或突破 60 人',async()=>{
  await mount();
  await press('社交圈');
  await press('编辑朋友 星星');
  await press('家庭');
  await enter('select[aria-label="知情范围"]','close');
  await press('收起');
  await enter('textarea','星星|冲突');
  await press('保存');
  expect(host.textContent).toContain('重名');
  await enter('textarea',Array.from({length:60},(_,i)=>'同学'+i+'|老友').join('\n'));
  await press('保存');
  expect(host.textContent).toContain('最多保留 60 位朋友');
  expect(onFriends).not.toHaveBeenCalled();
  await enter('textarea','小芸|老友');
  await press('保存');
  expect(onFriends).toHaveBeenCalledWith([
    {name:'星星',description:'朋友',group:'家庭',knowledge:'close'},
    {name:'小芸',description:'老友'}
  ]);
});

it('悄悄开小号按角色单独保存，默认关闭，切换时不生成或改动账号', async () => {
  initial = 'accounts';
  config.scopeId = 'a';
  const original = config;
  const toggle = () => named('允许 TA 悄悄开小号')!.querySelector<HTMLInputElement>('[role=switch]')!;
  await mount();
  expect(toggle().checked).toBe(false);
  await press('允许 TA 悄悄开小号');
  expect(onSave).toHaveBeenCalledWith({ ...original, allowSecret: true });
  expect(toggle().checked).toBe(true);
  const first = config;
  char = { ...char, id: 'b', name: '阿月' };
  config = { ...original, scopeId: 'b' };
  await mount();
  expect(toggle().checked).toBe(false);
  char = { ...char, id: 'a', name: '明' };
  config = first;
  await mount();
  expect(toggle().checked).toBe(true);
  await press('允许 TA 悄悄开小号');
  expect(config).toEqual({ ...original, allowSecret: false });
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(onExtract).not.toHaveBeenCalled();
});

it('公开名单中含秘密账号时设置页不变，重名检查和普通路人一致', async () => {
  initial = 'accounts';
  config.allowSecret = true;
  await mount();
  const before = host.innerHTML;
  await act(async () => draw([{
    ...config.accounts[1], id: 'npc:secret', handle: 'dusk', note: '旧码头', anonymous: true, allowReveal: true
  }]));
  expect(host.innerHTML).toEqual(before);
  await press('添加我的小号');
  await enter('input[type=text]', 'cloud');
  await press('保存');
  const collision = host.querySelector('[role=alert]')!.textContent;
  await enter('input[type=text]', 'ＤＵＳＫ');
  await press('保存');
  expect(host.querySelector('[role=alert]')!.textContent).toEqual(collision);
  expect(onSave).not.toHaveBeenCalled();
});

const article = {title:'河畔 · 介绍',url:'https://books.example.org/river',description:'完整摘要不要持久化'};
const sea = {category:'城市与地区',content:'城市北侧有一座码头。',citations:[article]};
const found = {friends:[{name:'小梅',source:'web',description:'摄影师',knowledge:'close',citations:[article]}],lore:[sea]};
const lookup = async () => {
  onExtract.mockResolvedValueOnce(found);
  await mount();
  await press('社交圈');
  await press('联网补全');
  await enter('[aria-label=所属作品]','河畔');
  await enter('[aria-label=原作版本]','原著');
  await enter('[aria-label=自定义检索范围]','港口协会');
  await press('添加范围');
  await enter('[aria-label="本次检索 Key"]','temp-only');
  expect(host.querySelector('.spset-query')?.textContent).toContain('河畔 明 原著 家人 朋友 队友 港口协会');
  expect(onExtract).not.toHaveBeenCalled();
  await press('搜索并提取');
};
const tick = (label:string)=>act(async()=>host.querySelector<HTMLInputElement>('[aria-label="'+label+'"]')!.click());

it.each([true,false])('联网两份草稿能按任意顺序分别保存，不写原有设定和世界书 · 名单优先 %s',async first=>{
  const before={category:'社会背景',content:'茶市兴盛。',citations:[]};
  const world={background:'旧背景',secrets:'禁词'};
  config={...config,presetId:'p',lore:[before],world};
  await lookup();
  expect(onExtract).toHaveBeenCalledWith('p',expect.any(AbortSignal),{form:config.searchForm,key:'temp-only'});
  expect(JSON.stringify(config)).not.toContain('temp-only');
  expect(named('保存名单')?.hasAttribute('disabled')).toBe(true);
  await press('编辑朋友 小梅');
  expect(host.querySelector('a')?.href).toBe(article.url);
  await tick('选中 小梅');
  await press('世界观');
  await tick('采纳 城市与地区 1');
  await enter('[aria-label="修改资料 1"]','港区有座旧码头。');
  const people=async()=>{
    await press('社交圈');
    await press('保存名单');
    expect(onFriends).not.toHaveBeenCalled();
    await press('确认加入');
    expect(onFriends).toHaveBeenCalledWith([...char.sparkFriends!,{name:'小梅',description:'摄影师',knowledge:'close'}]);
    char={...char,sparkFriends:onFriends.mock.calls[0][0]};
    await mount();
  };
  const lore=async()=>{
    await press('世界观');
    await press('保存资料');
    expect(config.lore).toEqual([before]);
    await press('确认采纳');
    expect(config.lore).toEqual([before,{...sea,content:'港区有座旧码头。',citations:[{...article,description:''}]}]);
  };
  if(first){await people();expect(config.lore).toEqual([before]);await lore();}
  else {await lore();expect(onFriends).not.toHaveBeenCalled();await people();}
  expect(onExtract).toHaveBeenCalledOnce();
  expect(onFriends).toHaveBeenCalledOnce();
  expect(config.world).toEqual(world);
  await press('完成');
  await back();
  await press('世界观');
  expect(host.textContent).toContain('港区有座旧码头。');
  await press('导入世界书');
  await press('取消');
  expect(onImport).not.toHaveBeenCalled();
  await press('导入世界书');
  await press('确认导入');
  expect(onImport).toHaveBeenCalledOnce();
  expect(onImport.mock.calls[0][0]).toMatchObject({id:expect.stringMatching(/^wb-ins-/),content:'茶市兴盛。'});
  expect(char.mountedWorldbooks).toBeUndefined();
});

it('取消联网核对和切换角色不会写候选、泄漏 Key 或改名册',async()=>{
  config={...config,presetId:'p'};
  await lookup();
  await tick('选中 小梅');
  await press('保存名单');
  await press('取消');
  await back();
  await press('结束核对');
  expect(config.lore).toBeUndefined();
  expect(onFriends).not.toHaveBeenCalled();
  expect(onImport).not.toHaveBeenCalled();
  expect(host.querySelector<HTMLInputElement>('input[type=password]')?.value).toBe('');
  char={...char,id:'b',name:'另一位'};
  config={...config,scopeId:'b',extractionMode:undefined,searchForm:undefined};
  await mount();
  await press('社交圈');
  expect(host.textContent).not.toContain('港口协会');
  expect(host.querySelector('[aria-pressed=true]')?.textContent).toBe('仅本地设定');
});

it('按角色保存两个画师组合 ID，不请求网络，也不修改账号',async()=>{
  await mount();
  const prev=config.accounts;
  await press('配图方式');
  await enter('select[aria-label="NPC 与其他配图"]','0');
  await enter('select[aria-label="角色自拍"]','1');
  await press('保存');
  expect(config).toMatchObject({accounts:prev,picturePresetId:'art',selfiePresetId:'rain'});
  await press('配图方式');
  await enter('select[aria-label="NPC 与其他配图"]','none');
  await enter('select[aria-label="角色自拍"]','inherit');
  await press('保存');
  expect(config.picturePresetId).toBe('');
  expect(config.selfiePresetId).toBeUndefined();
  expect(onExtract).not.toHaveBeenCalled();
});

it('主页背景图和 ins ID 独立保存在我的每个账号中，移除背景无须再次上传', async () => {
  initial = 'accounts';
  config.accounts[0].profileCode = '原主号';
  await mount();
  await press('添加我的小号');
  await enter('input[type=text]', '同学');
  await enter('input[aria-label="ins ID"]', 'my-alt');
  const input = host.querySelector<HTMLInputElement>('input[aria-label=上传主页背景]')!;
  Object.defineProperty(input, 'files', { value: [new File(['e'], 'photo.jpg', { type: 'image/jpeg' })] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(host.querySelector('.spset-cover img')?.getAttribute('src')).toBe('blobref:test');
  await press('保存');
  expect(config.accounts[2]).toMatchObject({ cover: 'blobref:test', profileCode: 'my-alt', avatar: '' });
  expect(config.accounts[0].profileCode).toBe('原主号');
  expect(config.accounts[0].cover).toBeUndefined();
  await press('编辑 同学');
  await press('移除背景');
  await press('保存');
  expect(config.accounts[2].cover).toBe('');
  expect(putImageBlob).toHaveBeenCalledOnce();
});

it('返回可撤销草稿，切换角色不会带入其他空间的编辑或清空确认', async () => {
  await mount();
  await press('账号管理');
  await press('编辑 小明');
  await enter('input[type=text]', '这个名字不能外泄');
  await back();
  expect(host.textContent).toContain('放弃本次修改');
  await press('放弃修改');
  await back();
  await press('清空本空间内容');
  expect(onClear).not.toHaveBeenCalled();
  char = { ...char, id: 'b', name: '阿月' };
  await mount();
  expect(host.textContent).toContain('阿月');
  expect(host.querySelector('[role=alertdialog]')).toBeNull();
  await press('清空本空间内容');
  await act(async () => host.querySelector<HTMLButtonElement>('[role=alertdialog] button')!.click());
  expect(onClear).toHaveBeenCalledOnce();
  expect(onSave).not.toHaveBeenCalled();
});
