// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import { DB } from './db';
import * as moments from './moments';
import { momentSocialEvents, momentSocialEventsForFeed, momentSocialFriends } from './momentSocial';
import {
    MINE, circleActors, commentOnMoment, commitMomentActivity, deleteMoment, deleteMomentComment,
    listMoments, publishMoment, readMoment, readMomentSettings, saveMomentSettings, type MomentSettings,
} from './moments';

const owner: CharacterProfile = {
    id: 'host', name: '乔（晴天侠）', avatar: '', description: '', systemPrompt: '', memories: [],
    sparkFriends: [{ name:'陈曦（白昼）', description:'不公开的备注' }, { name:'小兔', description:'' }],
};
const other = {...owner, id:'visitor', name:'李'};
const user = {name:'小梨', avatar:'我的头像', bio:''};
const publish = (text:string, audience = [owner.id,other.id]) => publishMoment(user, {
    text, audience, images:['照片原文'], location:'门牌号',
});
const setup = async (c: CharacterProfile) => {
    await DB.saveCharacter(c);
    return saveMomentSettings(c.id, {
        ...await readMomentSettings(c.id), presetId:'test', friends:c.sparkFriends!.map(f=>f.name),
    });
};
let cfg: MomentSettings, elsewhere: MomentSettings;
let friend: string, pal: string, stranger: string;
const act = (postId:string, authorId:string, text?:string, replyTo?:string) => {
    const settings = authorId === stranger ? elsewhere : cfg;
    return commitMomentActivity(settings.circleId!, settings, {posts:[], interactions:[
        {postId, authorId, text, replyTo, like:!text},
    ]});
};
const recent = (id=friend) => momentSocialEvents(owner.id,id);
const at = 1780000000000;
beforeEach(async () => {
    await DB.deleteDB();
    cfg = await setup(owner);
    elsewhere = await setup(other);
    [,friend,pal] = circleActors(owner,cfg).map(a=>a.id);
    stranger = circleActors(other,elsewhere)[1].id;
});
afterEach(() => vi.restoreAllMocks());

it('只允许手动关联勾选的本圈好友，公开名不含代号，重复时不猜身份', async () => {
    expect(await momentSocialFriends(owner.id)).toEqual([{id:friend, name:'陈曦'}, {id:pal, name:'小兔'}]);
    const post = await publish('花园开了');
    await act(post,friend,'记得带伞');
    expect(await recent(stranger)).toEqual([]);
    expect(await recent(MINE)).toEqual([]);
    expect(await recent(other.id)).toEqual([]);
    expect(await recent(owner.id)).toEqual([]);
    await setup({...owner, sparkFriends:[...owner.sparkFriends!, {name:'陈曦',description:''}]});
    expect(await momentSocialFriends(owner.id)).toEqual([{id:pal,name:'小兔'}]);
    expect(await recent()).toEqual([]);
    await saveMomentSettings(owner.id,{...cfg, friends:[]});
    expect(await recent()).toEqual([]);
    expect(await momentSocialFriends(owner.id)).toEqual([]);
});

it('一个帖子只归一条，保留署名和回复对象，区分当时可见和后续回复，排除后来无关评论及其他圈子', async () => {
    const clock = vi.spyOn(Date,'now').mockReturnValue(at);
    const post = await publish('梅花开了');
    await act(post,pal,'明天去公园吗');
    const parent = (await readMoment(post))!.comments[0].id;
    await act(post,owner.id,'去公园');
    await act(post,stranger,'来自别处的评论');
    await commentOnMoment(post,user,'南门集合',undefined,other.id);
    clock.mockReturnValue(at+10);
    await act(post,friend);
    await act(post,friend,'我去接你',parent);
    const reply = (await readMoment(post))!.comments.slice(-1)[0].id;
    await act(post,pal,'同一批但稍后的评论');
    clock.mockReturnValue(at+100);
    await commentOnMoment(post,user,'七点见',reply);
    await act(post,pal,'后来遇到一只小猫');
    const events = await recent();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({source:'moments', action:'comment', postId:post, at:at+10});
    const text = JSON.stringify(events);
    expect(text).toMatch(/用户：梅花开了.*1 张图片/);
    expect(text).toContain('陈曦点赞');
    expect(text).toContain('小兔：明天去公园吗');
    expect(text).toContain('陈曦回复小兔：我去接你');
    expect(text).toMatch(/当时可见.*乔：去公园/);
    expect(text).toMatch(/未确认看过.*用户回复陈曦：七点见/);
    expect(text).not.toMatch(/白昼|晴天侠|小梨|不公开的备注|门牌|照片原文|来自别处|南门集合|遇到一只小猫|同一批但稍后/);
});

it('区分发帖和点赞，只取真实动作，不把同圈好友都当做互动过，正式角色的回想开关不控制亲友授权', async () => {
    await commitMomentActivity(owner.id,cfg,{interactions:[],posts:[{
        authorId:friend, text:'晚餐时间', likes:[owner.id],
    }]});
    const post = (await listMoments())[0];
    expect((await recent())[0]).toMatchObject({action:'post',text:'陈曦：晚餐时间'});
    expect(await recent(pal)).toEqual([]);
    expect((await recent(owner.id))[0]).toMatchObject({action:'like', lines:['乔点赞']});
    await saveMomentSettings(owner.id,{...cfg, chatRecall:false});
    expect(await recent()).toHaveLength(1);
    await deleteMoment(post.id);
    expect(await recent()).toEqual([]);
});

it('父链上隐藏、删除、禁词命中时排除整条回复，屏蔽带代号文字和机密内容', async () => {
    await DB.saveAssetRaw('spark:v2:config:' + owner.id, {scopeId:owner.id, world:{secrets:'红糖'}});
    for (const text of ['红糖奶茶', '白昼的明信片', '代号藏在这里']) {
        await act(await publish(text),friend);
    }
    const post = await publish('看花');
    await commentOnMoment(post,user,'我的回复');
    const p = (await readMoment(post))!;
    const root = p.comments[0].id;
    await act(post,friend,'今天去吗',root);
    const data = (await readMoment(post))!;
    expect(await recent()).toHaveLength(1);
    for (const edit of [{hidden:true},{deleted:true},{text:'红糖'},{circle:other.id}]) {
        await DB.saveAssetRaw('moments:post:' + post,{...data, comments:[{...p.comments[0],...edit}, data.comments[1]]});
        expect(await recent()).toEqual([]);
    }
    await DB.saveAssetRaw('moments:post:' + post,data);
    await deleteMomentComment(post, root);
    expect(await recent()).toEqual([]);
});

it('历史入口放宽近期限制，不能越过时效、未来时间或重新校验后的好友名单', async () => {
    const clock = vi.spyOn(Date,'now').mockReturnValue(at);
    const post = await publish('三月的风');
    await act(post,friend);
    const history = () => momentSocialEvents(owner.id,friend,{all:true});
    clock.mockReturnValue(at-100);
    expect(await history()).toEqual([]);
    clock.mockReturnValue(at + 32 * 86400000);
    expect(await recent()).toEqual([]);
    expect(await history()).toHaveLength(1);
    await saveMomentSettings(owner.id,{...cfg, historyDays:3});
    expect(await history()).toEqual([]);
    await saveMomentSettings(owner.id,cfg);
    await DB.saveCharacter({...owner, sparkFriends:[]});
    expect(await history()).toEqual([]);
});

it('批量只用传入的帖子，按人区分最近互动时间，旧帖新回复只唤起近期参与的人', async () => {
    const clock = vi.spyOn(Date,'now').mockReturnValue(at);
    const post = await publish('一直留着的旧帖');
    await act(post,owner.id);
    await act(post,pal,'去踏青');
    clock.mockReturnValue(at + 35 * 86400000);
    await act(post,friend,'祝你玩得开心');
    const common = await listMoments();
    const expected = await recent();
    await act(await publish('列表外的新帖'),friend,'没传入的内容');
    const group = await momentSocialEventsForFeed(owner.id,[friend,pal,owner.id,stranger,MINE],common,false);
    expect(group.get(friend)).toEqual(expected);
    expect(group.get(owner.id)).toEqual([]);
    expect(group.get(pal)).toEqual([]);
    expect(group.has(stranger)).toBe(false);
    expect(group.has(MINE)).toBe(false);
    const [record] = group.get(friend)!;
    expect(record.at).toBe(at + 35 * 86400000);
    expect(record.lines).toContain('当时可见 · 乔点赞');
    const history = await momentSocialEventsForFeed(owner.id,[pal,owner.id],common,true);
    expect(history.get(owner.id)?.[0].action).toBe('like');
    expect(history.get(pal)?.[0].action).toBe('comment');
    expect(JSON.stringify([...history])).not.toContain('祝你玩得开心');
});

it('私聊热索引只留最近参与的 ID，按 ID 重读，改设置、删帖失效，主动回看和公共素材不借用索引', async () => {
    const scan = vi.spyOn(moments,'listMoments');
    const read = vi.spyOn(moments,'readMoment');
    const post = await publish('紫藤萝');
    await publish('没有参与的猫咖');
    await act(post,friend,'我去浇水');
    expect(await recent()).toHaveLength(1);
    expect(scan).toHaveBeenCalledTimes(1);
    expect(await recent()).toHaveLength(1);
    expect(await recent(pal)).toEqual([]);
    expect(scan).toHaveBeenCalledTimes(1);
    expect(read.mock.calls).toEqual([[post]]);
    await momentSocialEventsForFeed(owner.id,[friend],[],false);
    expect(scan).toHaveBeenCalledTimes(1);
    await momentSocialEvents(owner.id,friend,{all:true});
    expect(scan).toHaveBeenCalledTimes(2);
    const saved = await moments.readMoment(post);
    await DB.saveAssetRaw('moments:post:' + post,{...saved, audience:[other.id]});
    expect(await recent()).toEqual([]);
    expect(scan).toHaveBeenCalledTimes(2);
    await moments.saveMomentSettings(owner.id,{...cfg, historyDays:3});
    expect(await recent()).toEqual([]);
    expect(scan).toHaveBeenCalledTimes(3);
    await deleteMoment(post);
    expect(await recent()).toEqual([]);
    expect(scan).toHaveBeenCalledTimes(4);
});

it('屏蔽隐藏好友和意外出现在正文里的 ins 匿名号、角色秘密小号', async () => {
    await DB.saveAssetRaw('spark:v2:config:' + owner.id,{scopeId:owner.id, accounts:[{anonymous:true,handle:'cloud_town'}]});
    await DB.saveAssetRaw('spark:v2:state:' + owner.id,{secret:{handle:'secretfox'}});
    await act(await publish('刚遇到 cloud_town'),friend);
    await act(await publish('看见 secretfox'),friend);
    await act(await publish('红丝绒蛋糕'),friend);
    expect(await recent()).toHaveLength(1);
    const changed = {...owner, sparkFriends: owner.sparkFriends!.map(f=>({...f,hidden:true}))};
    await DB.saveCharacter(changed);
    expect(await recent()).toEqual([]);
    expect(await momentSocialFriends(owner.id)).toEqual([]);
});
