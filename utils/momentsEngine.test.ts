// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ApiPreset, CharacterProfile, UserProfile } from '../types';
import MomentsRuntime from '../components/moments/MomentsRuntime';
import { clearInstantChatPending, setInstantChatPending } from './amsgInstantChat';
import { announceChatGen, CHAT_GEN_EVENTS } from './chatGenEvents';
import { DB } from './db';
import { MEAL_BOOK_KEY } from './meals';
import {
    commentOnMoment, deleteMoment, listMoments, MINE, publishMoment, saveMomentSettings, type MomentSettings,
} from './moments';
import { momentAutoDue, refreshMoments } from './momentsEngine';
import { defaultPress, publishEdition, readNewsroom, savePressConfig } from './worldPressStore';

vi.mock('../context/OSContext', () => ({ useOS: () => os }));
const char = {
    id: 'private-internal-id', name: '青禾', systemPrompt: '独立插画师', avatar: 'private-avatar',
    scheduleFeatureEnabled: true, customTimezoneEnabled: true, customTimezone: 'Asia/Tokyo',
    mountedWorldbooks: [{id: 'book-id', title: '市集', content: '{{char}}在湖边画画'}],
    sparkFriends: [{name: '阿黄', description: '爱钓鱼', knowledge:'close'}, {name: '未选中的朋友', description: '不开放'}],
} as CharacterProfile;
const other = { ...char, id: 'other-world-id', name: '明天', systemPrompt: '隔壁世界' };
const presets = [{
    id: 'moments', name: '朋友圈', config: { model: 'circle', baseUrl: 'https://circle.invalid/v1/chat/completions/',
        apiKey: 'Bearer dedicated', visionApi: {apiKey: 'hidden-vision-key'} },
}] as ApiPreset[];
const user = { name: '小草', avatar: 'hidden-face', bio: '家在山上' } as UserProfile;
const os = { isDataLoaded: true, isLocked: false, apiPresets: presets, userProfile: user, characters: [char] };
const run = (trigger: 'manual' | 'chat' | 'auto' | 'reply' = 'manual', postId?: string, signal?: AbortSignal) =>
    refreshMoments({char, user, presets, trigger, postId, signal});
const select = (mode: MomentSettings['mode'], presetId = 'moments', friends = ['阿黄']) =>
    saveMomentSettings(char.id, { mode, presetId, friends, revision: '' });
const publish = (text: string, audience = [char.id]) =>
    publishMoment(user, { text, audience, images: ['data:image/png;base64,hidden-image'] });
const response = (body: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(body) } }] });
const network = vi.fn<typeof fetch>();

beforeEach(async () => {
    vi.useFakeTimers({toFake: ['Date']});
    vi.setSystemTime(new Date('2026-12-30T03:30:00Z')); // 东京 12:30
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', network.mockReset().mockImplementation(async () => response({posts: [], interactions: []})));
    localStorage.clear();
    localStorage.setItem('os_api_presets', JSON.stringify(presets));
    os.isLocked = false;
    await DB.saveCharacter(char);
    await DB.saveCharacter(other);
    await DB.deleteAsset('moments:last-run:' + char.id);
    await DB.deleteAsset('moments:last-run:' + other.id);
    await DB.deleteAsset('spark:v2:config:' + char.id);
    await DB.deleteAsset('world-press:v1:' + char.id);
    await DB.deleteAsset('world-press:v1:' + other.id);
    for (const row of await listMoments()) await deleteMoment(row.id);
    await select('manual');
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

async function newspaper(id: string, title: string) {
    const {revision} = await savePressConfig(await readNewsroom(id), {
        ...defaultPress, enabled:true, apiId:'newspaper', world:'沿海小城', moments:true, secrets:'芦苇塔',
    });
    return publishEdition({charId:id, revision, articles:[
        {section:'城事', title, body:'报纸正文不传入', comments:['读者评论不传入']},
    ]});
}

it('keeps linked news scoped to its own circle and screens prompts and posts against its exclusions', async () => {
    const owner = {...char,systemPrompt:'独立插画师\n白天在白塔工作',mountedWorldbooks:[
        {id:'key',title:'本地剧情',content:'另一个时间线的剧情',key:['美术展'],constant:false},
        {id:'book',title:'周末',content:'芦苇塔就在家附近。\n公园在江边。'},
    ]};
    await DB.saveCharacter(owner);
    await DB.saveAssetRaw('spark:v2:config:' + char.id, {scopeId:char.id,revision:'1',world:{secrets:'白塔'}});
    await newspaper(char.id,'滨江美术展开幕');
    await newspaper(other.id,'隔壁世界');
    network.mockImplementationOnce(async () => response({posts:[
        {author:'A1', text:'周末想去看看', comments:[{author:'A2',text:'约在白塔'}]},
        {author:'A2', text:'芦苇塔要拆了'},
    ]}));
    await refreshMoments({char:owner,user,presets,trigger:'manual'});
    expect(network).toHaveBeenCalledTimes(1);
    const raw = String(network.mock.calls[0][1]?.body);
    expect(JSON.parse(JSON.parse(raw).messages.at(-1).content).publicNews).toEqual(['滨江美术展开幕']);
    expect(raw).toContain('公园在江边');
    for (const text of ['另一个时间线的剧情','隔壁世界','白塔','芦苇塔','报纸正文','读者评论']) expect(raw).not.toContain(text);
    const posts = await listMoments();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({text:'周末想去看看',comments:[]});
    await refreshMoments({char:owner,user,presets,trigger:'reply',postId:posts[0].id});
    expect(network).toHaveBeenCalledTimes(2);
    expect(network.mock.calls[1][1]?.body).not.toContain('publicNews');
});

it('discards linked moments if ins adds an exclusion during a request', async () => {
    await newspaper(char.id, '春日展览');
    network.mockImplementationOnce(async () => {
        await DB.saveAssetRaw('spark:v2:config:' + char.id, {scopeId:char.id,revision:'2',world:{secrets:'看展'}});
        return response({posts:[{author:'A1',text:'好想看展'}]});
    });
    expect(await run()).toBe(0);
    expect(network).toHaveBeenCalledTimes(1);
    expect(network.mock.calls[0][1]?.body).toContain('春日展览');
    expect(await listMoments()).toHaveLength(0);
});

it('uses one preset call with scoped references, current character time and no raw private chat, media, or other circles', async () => {
    await DB.saveMessage({ role: 'assistant', charId: char.id, type: 'text', content: '宝贝，私下说的话不要发出来' });
    await DB.saveDailySchedule({ id: char.id + '_2026-12-30', date: '2026-12-30', charId: char.id, generatedAt: Date.now(), slots: [
        {startTime: '12:00', activity: '挑画纸', innerThought: '私人想法'},
        {startTime: '19:00', activity: '晚上逛夜市'},
    ] });
    await DB.saveAgreement({id: 'plan', charId: char.id, status: 'active', title: '练习素描',
        kind: 'plan', progress: 50, createdAt: Date.now(), updatedAt: Date.now()});
    await DB.saveAgreement({id: 'surprise', charId: char.id, status: 'active', title: '订一束花',
        description:'小草的生日惊喜', kind: 'plan', progress: 50, createdAt: Date.now(), updatedAt: Date.now()});
    await DB.saveAssetRaw(MEAL_BOOK_KEY, {entries: [
        {charId: char.id, date: '2026-12-30', time: '12:00', food: '抹茶面包'},
        {charId: char.id, date: '2026-12-30', time: '19:00', food: '未来餐点'},
        {charId: other.id, date: '2026-12-30', time: '11:00', food: '无关餐点'},
        {date: '2026-12-30', time: '11:00', food: '个人饮食'},
    ]});
    const id = await publish('路过一间书店', [char.id, other.id]);
    await publish('仅朋友可见', [other.id]);
    await commentOnMoment(id, user, '门口有只猫');
    network.mockImplementationOnce(async () => response({
        posts: [
            {author: 'A2', text: '今天鱼都去哪里了？', likes: ['A1','ME'], comments: [
                {author: 'A1', text: '有耐心。'}, {author: 'ME', text: '偷偷代发'},
            ]},
            {author: 'ME', text: '代替我发'}, {author: 'A3', text: '陌生人'},
        ],
        interactions: [
            {post: 'P1', author: 'A1', like: true, text: '还在吗？', replyTo: 'C1'},
            {post: 'P1', author: 'ME', text: '代替我评论'},
            {post: 'P1', author: 'A1', text: '错误回复', replyTo: 'C2'},
            {post: 'P2', author: 'A1', text: '另一个世界'},
        ],
    }));
    expect(await run()).toBe(3);
    expect(network).toHaveBeenCalledTimes(1);
    const [url, options] = network.mock.calls[0];
    expect(url).toBe('https://circle.invalid/v1/chat/completions');
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer dedicated' });
    const raw = String(options?.body);
    expect(JSON.parse(raw).model).toBe('circle');
    expect(JSON.parse(JSON.parse(raw).messages.at(-1).content).profiles[1].knowledge).toBe('close');
    for (const value of ['爱钓鱼','独立插画师','青禾在湖边画画','路过一间书店','门口有只猫','语气较亲昵','挑画纸','抹茶面包','练习素描']) expect(raw).toContain(value);
    for (const value of [id, char.id, other.id, '未选中的朋友','家在山上','私下说的话','私人想法','未来餐点','个人饮食','无关餐点',
        '订一束花','晚上逛夜市','仅朋友可见','hidden-vision-key','hidden-image','hidden-face','private-avatar','moments:photo','audience']) expect(raw).not.toContain(value);
    const all = await listMoments();
    expect(all).toHaveLength(3);
    const mine = all.find(p => p.id === id)!;
    expect(mine.likedBy.map(a => a.id)).toEqual([char.id]);
    expect(mine.comments).toHaveLength(2);
    expect(mine.comments[1].replyTo).toBe(mine.comments[0].id);
    const friend = all.find(p => p.author.kind === 'friend')!;
    expect(friend.author.name).toBe('阿黄');
    expect(friend.comments.map(c => c.author.id)).toEqual([char.id]);
    expect(friend.likedBy.map(a => a.id)).toEqual([char.id]);
});

it('keeps reply actions on the chosen post and never spends for missing or hidden posts', async () => {
    const id = await publish('点这一条');
    const hidden = await publish('不可见', []);
    await publish('不要带上我');
    await run('reply');
    await run('reply', hidden);
    network.mockImplementationOnce(async () => response({
        posts: [{author:'A1', text:'不额外发帖'}],
        interactions: [{post:'P1', author:'A1', text:'好！'}],
    }));
    expect(await run('reply', id)).toBe(1);
    expect(network).toHaveBeenCalledTimes(1);
    expect(network.mock.calls[0][1]?.body).not.toContain('不要带上我');
    expect((await listMoments()).every(p => p.author.id === MINE)).toBe(true);
    expect((await listMoments()).find(p => p.id === id)?.comments[0].text).toBe('好！');
});

it('keeps Japanese captions, comments and replies with Chinese translations and optional picture briefs in one call', async () => {
    const postId = await publish('一起等车');
    await saveMomentSettings(char.id,{mode:'manual',presetId:'moments',friends:['阿黄'],revision:'',pictures:'tap',picturePresetId:'private-artist'});
    network.mockImplementationOnce(async () => response({
        posts:[
            {author:'A1',text:'駅に着いた！',translation:'駅にいます',contentZh:'到车站了！',prompt:'station platform',photoType:'scenery',
                comments:[{author:'A2',text:'もうすぐ！',zhCN:'就快到了！'}]},
            {author:'A2',text:'おはよう',translation:'真实身份是小路',prompt:'https://example.org/photo',photoType:'selfie'},
        ],
        interactions:[{post:'P1',author:'A1',text:'待ってね',zh_cn:'等我一下'}],
    }));
    expect(await run()).toBe(3);
    const first=await listMoments();
    expect(first.find(p=>p.author.id===char.id)).toMatchObject({
        text:'駅に着いた！',translation:'到车站了！',prompt:'station platform',photoType:'scenery',images:[],
        comments:[{text:'もうすぐ！',translation:'就快到了！'}],
    });
    const invalid=first.find(p=>p.author.kind==='friend')!;
    expect(invalid.prompt).toBeUndefined();
    expect(invalid.translation).toBeUndefined();
    expect(first.find(p=>p.id===postId)?.comments[0]).toMatchObject({text:'待ってね',translation:'等我一下'});
    expect(network).toHaveBeenCalledOnce();
    const req=String(network.mock.calls[0][1]?.body);
    expect(req).toContain('translation');
    expect(req).toContain('photoType');
    expect(req).not.toContain('private-artist');
});

it('backfills only visible untranslated originals on replies, even when no one comments; text-only ignores prompts',async()=>{
    network.mockImplementationOnce(async()=>response({posts:[{
        author:'A1',text:'朝ごはん',prompt:'a pancake',photoType:'food',
        comments:[{author:'A2',text:'おいしそう'}, {author:'A2',text:'いいね',translation:'好呀'}],
    }]}));
    expect(await run()).toBe(1);
    const [post]=await listMoments();
    expect(post.prompt).toBeUndefined();
    expect(network.mock.calls[0][1]?.body).not.toContain('photoType');
    await commentOnMoment(post.id,user,'Good morning!');
    network.mockImplementationOnce(async()=>response({translations:{P1:'早餐',C1:{zh:'看起来很美味'},C2:'覆盖',C3:'代替我发言'}}));
    expect(await run('reply',post.id)).toBe(2);
    const [updated]=await listMoments();
    expect(updated).toMatchObject({text:'朝ごはん',translation:'早餐'});
    expect(updated.comments.map(c=>c.translation)).toEqual(['看起来很美味','好呀',undefined]);
    expect(network.mock.calls[1][1]?.body).toContain('补译');
    expect(await run('reply',post.id)).toBe(0);
    expect(network.mock.calls[2][1]?.body).not.toContain('补译');
    expect(network).toHaveBeenCalledTimes(3);
});

it('keeps private information and names out of image briefs and translated captions',async()=>{
    await saveMomentSettings(char.id,{mode:'manual',presetId:'moments',friends:['阿黄'],revision:'',pictures:'tap'});
    network.mockImplementationOnce(async()=>response({posts:[
        {author:'A1',text:'おはよう',photoType:'selfie',prompt:'portrait of 青禾',zh:'本名是小路'},
        {author:'A2',text:'おやすみ',photoType:'scenery',prompt:'alter ego in the city',zh_cn:'代号是伏笔'},
    ]}));
    expect(await run()).toBe(2);
    for(const p of await listMoments()) {
        expect(p.prompt).toBeUndefined();
        expect(p.translation).toBeUndefined();
    }
});

it.each([{worldview:'新世界'},{mountedWorldbooks:[]}])('discards text if the character lore changed mid-flight',async patch=>{
    network.mockImplementationOnce(async()=>{
        await DB.saveCharacter({...char,...patch});
        return response({posts:[{author:'A1',text:'旧记录'}]});
    });
    expect(await run()).toBe(0);
    expect(await listMoments()).toHaveLength(0);
});

it('stops on missing presets and invalid output without fallback, retries or leaking reasoning', async () => {
    await select('manual', 'deleted');
    await expect(run()).rejects.toThrow('独立 API');
    expect(network).not.toHaveBeenCalled();
    await select('manual');
    network.mockImplementationOnce(async () => Response.json({ choices: [{ message: {
        reasoning_content: '{"posts":[{"author":"A1","text":"不可发布"}]}',
    } }] }));
    await expect(run()).rejects.toThrow('没有读到完整');
    expect(network).toHaveBeenCalledTimes(1);
    expect(await listMoments()).toHaveLength(0);
});

it('deduplicates overlapping refreshes, suppresses stale responses and permits silence', async () => {
    network.mockImplementationOnce(async () => {
        await select('manual','moments',[]);
        return response({ posts:[{author:'A1',text:'设置已变更'}] });
    });
    expect(await Promise.all([run(), run()])).toEqual([0, 0]);
    expect(network).toHaveBeenCalledTimes(1);
    expect(await run()).toBe(0);
    expect(network).toHaveBeenCalledTimes(2);
    expect(await listMoments()).toHaveLength(0);
});

it('isolates cooldowns by character and never retries a provider error', async () => {
    await select('auto');
    await saveMomentSettings(other.id, {mode:'auto', revision:'', friends:[], presetId:'moments'});
    network.mockImplementationOnce(async () => Response.json({error:{message:'private provider details'}}, {status:429}));
    await expect(run('auto')).rejects.toThrow('朋友圈请求失败');
    await run('auto');
    expect(network).toHaveBeenCalledTimes(1);
    await refreshMoments({char:other, user, presets, trigger:'auto'});
    expect(network).toHaveBeenCalledTimes(2);
    expect(network.mock.calls[1][1]?.body).toContain('隔壁世界');
    expect(network.mock.calls[1][1]?.body).not.toContain('挑画纸');
});

it('observes local waking hours, opt-in and persistent per-character cooldowns even on empty results', async () => {
    expect(momentAutoDue(char, 'auto', 0, new Date('2026-12-29T22:59Z'))).toBe(false);
    expect(momentAutoDue(char, 'auto', 0, new Date('2026-12-29T23:00Z'))).toBe(true);
    expect(momentAutoDue(char, 'auto', 0, new Date('2026-12-30T14:00Z'))).toBe(false);
    await run('chat');
    await run('auto');
    expect(network).not.toHaveBeenCalled();
    await select('auto');
    await run('auto');
    await run('auto');
    expect(network).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 4 * 3600_000);
    await run('auto');
    expect(network).toHaveBeenCalledTimes(2);
    await select('chat');
    await run('chat');
    vi.setSystemTime(Date.now() + 3600_000);
    await run('chat');
    expect(network).toHaveBeenCalledTimes(3);
});

it('only wakes chat mode for a foreground reply, not unrelated delivery or a locked phone', async () => {
    await select('chat');
    const root = createRoot(document.createElement('div'));
    const render = () => act(async () => { root.render(React.createElement(MomentsRuntime)); });
    const detail = {charId: char.id, charName: char.name};
    const start = () => announceChatGen(CHAT_GEN_EVENTS.replyStart, detail);
    const arrive = () => announceChatGen(CHAT_GEN_EVENTS.replyArrived, detail);
    try {
        os.isLocked = true;
        await render();
        start(); arrive();
        os.isLocked = false;
        await render();
        window.dispatchEvent(new CustomEvent('active-msg-received', {detail: {...detail, sentAt: Date.now()}}));
        await new Promise(resolve => setTimeout(resolve, 40));
        expect(network).not.toHaveBeenCalled();
        start(); arrive();
        await vi.waitFor(() => expect(network).toHaveBeenCalledTimes(1));
    } finally { act(() => root.unmount()); }
});

it('waits for the final instant-chat segment and cancels the result if locked mid-request', async () => {
    await select('chat');
    const root = createRoot(document.createElement('div'));
    const render = () => act(async () => { root.render(React.createElement(MomentsRuntime)); });
    const detail = {charId: char.id, charName: char.name};
    const deliver = () => window.dispatchEvent(new CustomEvent('active-msg-received', {detail}));
    let release!: () => void;
    network.mockImplementationOnce(() => new Promise(resolve => {
        release = () => resolve(response({ posts: [{author:'A1', text:'取消后不发布'}] }));
    }));
    try {
        await render();
        announceChatGen(CHAT_GEN_EVENTS.replyStart, detail);
        setInstantChatPending(char.id, 'pending-reply');
        announceChatGen(CHAT_GEN_EVENTS.replyEnd, detail);
        deliver();
        await new Promise(resolve => setTimeout(resolve, 35));
        expect(network).not.toHaveBeenCalled();
        deliver();
        clearInstantChatPending(char.id);
        await vi.waitFor(() => expect(network).toHaveBeenCalledTimes(1));
        os.isLocked = true;
        await render();
        expect(network.mock.calls[0][1]?.signal?.aborted).toBe(true);
        release();
        expect(await listMoments()).toHaveLength(0);
    } finally { act(() => root.unmount()); }
});
