// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ApiPreset, CharacterProfile } from '../types';
import { DB } from './db';
import { readKinCircle, saveKinCircle, promoteKin, type KinContact, type KinSocial } from './kinCircle';
import { askKin } from './kinAi';
import { kinSocialHint, readKinSocial, socialKey } from './kinSocial';
import { commitMomentActivity, deleteMoment, publishMoment, readMomentSettings, saveMomentSettings } from './moments';
import { refreshMoments } from './momentsEngine';
import { refreshSpark } from './sparkEngine';
import { commitSparkBatch, publishSpark, readSparkData, saveSparkConfig } from './sparkStore';
import { exportKinText } from './kinBackup';

const ownerId = 'first-owner';
const friend = '松子（夜行人）';
const char: CharacterProfile = {
    id:ownerId, name:'林乔', avatar:'', description:'', systemPrompt:'', memories:[],
    sparkFriends:[friend, '栗子'].map(name => ({name, description:'咖啡爱好者'})),
};
const user = {name:'小夏', avatar:'', bio:''};
const presets: ApiPreset[] = [{id:'solo', name:'本地测试', config:{
    baseUrl:'https://demo.invalid/v1', apiKey:'fake', model:'mock',
}}];
const momentsId = (name: string, owner = ownerId) => 'moments:friend:' + JSON.stringify([owner,name]);
const account = 'friend:' + friend.normalize('NFKC');
const contact: KinContact = {
    id:'kin-id', name:'小松', relation:'同学', knowledge:'close', known:'', bio:'亲友本地小传',
    source:'ins', sourceId:account,
    messages: [{id:'1', role:'user', text:'仅私信可见的原话', at:1}],
    memories: [{id:'2', kind:'chat', text:'在书房加班到凌晨三点', at:2, relay:'只给主角的转告'}],
};
const linked = (): KinSocial => ({moments:momentsId(friend), ins:account, stars:[], muted:[], cues:[]});
const cue = {memoryId:'2', text:'咖啡喝多了会睡不着，可以换成牛奶'};
const network = vi.fn<typeof fetch>();
const response = (body: unknown) => Response.json({choices:[{message:{content:JSON.stringify(body)}}]});
const sent = () => String(network.mock.calls.at(-1)?.[1]?.body);
async function save(social?: KinSocial) {
    const {revision} = await readKinCircle(ownerId);
    const circle = await saveKinCircle({ownerId, revision, apiId:'solo', contacts:[{...contact, social}]});
    return circle.contacts[0];
}
const ask = async (text: string) => askKin({ownerId, contactId:contact.id, revision:(await readKinCircle(ownerId)).revision,
    userName:user.name, apiPresets:presets, text});
async function thread(owner = ownerId, text = '周末咖啡挑战') {
    const postId = await publishMoment(user,{text, images:[], audience:[owner]});
    const settings = await readMomentSettings(owner);
    await commitMomentActivity(owner, settings, {posts:[],interactions:[
        {postId,authorId:momentsId('栗子',owner),text:'我赌一块芝士蛋糕'},
        {postId,authorId:momentsId(friend,owner),text:'那我押一杯热可可'},
    ]});
    return postId;
}
async function picture() {
    const {config} = await readSparkData(char,user);
    await commitSparkBatch(ownerId,config,{strangers:[], follows:[], interactions:[], posts:[{
        content:'咖啡拉花比赛', images:[], tags:[], authorId:'friend:栗子',
        comments:[{authorId:account,content:'我画一只小鸭子'}],
    }]});
}
const feed = {char,user,presets,trigger:'reply' as const};
const post = (text: string) => publishMoment(user,{text,images:[],audience:[ownerId]});

beforeEach(async () => {
    vi.useFakeTimers({toFake:['Date']});
    vi.setSystemTime(new Date('2026-12-30T14:00:00Z'));
    vi.stubGlobal('fetch', network.mockReset().mockImplementation(async () => response({posts:[],interactions:[]})));
    localStorage.clear();
    localStorage.setItem('os_api_presets', JSON.stringify(presets));
    await DB.deleteDB();
    for (const actor of [char,{...char,id:'second-owner',name:'松子'}]) {
        await DB.saveCharacter(actor);
        await saveMomentSettings(actor.id,{friends:[friend,'栗子'],mode:'manual',presetId:'solo',revision:''});
    }
    const {config} = await readSparkData(char,user);
    await saveSparkConfig(ownerId,{...config,presetId:'solo',world:{secrets:'灯塔暗号'}});
});
afterEach(() => {vi.useRealTimers(); vi.unstubAllGlobals();});

it('导入的姓名或旧来源不是授权，两个平台分别确认，拒绝同圈重复和跨圈编号', async () => {
    await thread();
    await picture();
    const person = await save();
    const initial = await readKinSocial(ownerId, person);
    expect(initial.events).toEqual([]);
    expect(initial.moments).toContainEqual({id:momentsId(friend),name:'松子'});
    expect(initial.ins).toContainEqual({id:account,name:'松子'});
    expect(await kinSocialHint(ownerId,person,'朋友圈和 ins 的咖啡')).toBe('');
    const single = await save({...linked(), ins:undefined});
    expect((await readKinSocial(ownerId,single)).events.map(e => e.source)).toEqual(['moments']);
    await expect(readKinSocial(ownerId,{...single,social:linked()})).rejects.toThrow();
    await expect(save({...linked(),moments:momentsId(friend,'second-owner')})).rejects.toThrow();
    await expect(save({...linked(),ins:'char:default'})).rejects.toThrow();
    const snapshot = await readKinCircle(ownerId);
    await expect(saveKinCircle({...snapshot,contacts:[single,{...single,id:'another',sourceId:'another'}]})).rejects.toThrow(/关联/);
    expect(network).not.toHaveBeenCalled();
});

it('私信按话题回想同帖打赌，区分两平台、平行角色和敏感词，不自动沉淀或转告', async () => {
    await thread('second-owner','另一条恋爱线咖啡');
    await thread();
    await thread(ownerId,'灯塔暗号咖啡');
    await picture();
    const person = await save(linked());
    const view = await readKinSocial(ownerId,person);
    expect(view.events).toHaveLength(2);
    expect(JSON.stringify(view.events)).not.toMatch(/夜行人|灯塔暗号|另一条恋爱线/);
    expect(await kinSocialHint(ownerId,person,'你好呀')).toBe('');
    expect(await kinSocialHint(ownerId,person,'下午去海边吗')).toBe('');
    expect(await kinSocialHint(ownerId,person,'ins咖啡')).toContain('我画一只小鸭子');
    network.mockImplementationOnce(async () => response({reply:'是呀',memory:'不落库',relay:'是呀'}));
    expect(await ask('你在朋友圈跟栗子赌了什么？')).toEqual({reply:'是呀'});
    expect(sent()).toContain('本人评论（署名松子）');
    expect(sent()).toContain('我赌一块芝士蛋糕');
    expect(sent()).toContain('那我押一杯热可可');
    expect(sent()).not.toMatch(/小鸭子|夜行人|灯塔暗号|另一条恋爱线|first-owner|friend:|kin-id/);
    expect(network).toHaveBeenCalledTimes(1);
    await saveMomentSettings(ownerId,{...await readMomentSettings(ownerId),chatRecall:false});
    expect(await kinSocialHint(ownerId,person,'朋友圈')).toBe('');
    expect(await kinSocialHint(ownerId,person,'咖啡')).toContain('小鸭子');
    const {config} = await readSparkData(char,user);
    await saveSparkConfig(ownerId,{...config,chatRecall:false});
    expect(await kinSocialHint(ownerId,person,'咖啡')).toBe('');
});

it('收藏按需保留旧帖，静音可恢复，撤回权限和删帖后收藏不绕过来源检查，备份不复制帖子', async () => {
    vi.setSystemTime(Date.now()-40*86400000);
    const postId = await thread();
    vi.setSystemTime(Date.now()+40*86400000);
    const original = await save(linked());
    const key = socialKey((await readKinSocial(ownerId,original)).events[0]);
    expect(await kinSocialHint(ownerId,original,'咖啡')).toBe('');
    const stars = {...linked(),stars:[key]};
    const person = await save(stars);
    expect(await kinSocialHint(ownerId,person,'咖啡')).toContain('芝士蛋糕');
    const text = JSON.stringify(await exportKinText());
    expect(text).toContain(key);
    expect(text).not.toMatch(/芝士蛋糕|咖啡挑战/);
    const muted = await save({...stars, muted:[key]});
    expect(await kinSocialHint(ownerId,muted,'咖啡')).toBe('');
    const active = await save(stars);
    expect(await kinSocialHint(ownerId,active,'咖啡')).toContain('芝士蛋糕');
    const settings = await readMomentSettings(ownerId);
    await saveMomentSettings(ownerId,{...settings,historyDays:7});
    expect(await kinSocialHint(ownerId,active,'咖啡')).toBe('');
    await saveMomentSettings(ownerId,settings);
    await deleteMoment(postId);
    expect((await readKinSocial(ownerId,active)).events).toEqual([]);
});

it('删除来源时丢弃在途的私信响应，不追发请求', async () => {
    const postId = await thread();
    await save(linked());
    network.mockImplementationOnce(async () => {
        await deleteMoment(postId);
        return response({reply:'过时答复'});
    });
    await expect(ask('朋友圈咖啡')).rejects.toThrow(/来源已变化/);
    expect(network).toHaveBeenCalledTimes(1);
});

it('两平台各从原请求获得本人相关往事和单独授权的提示，互不转贴，不发送原始私信和隐藏身份', async () => {
    await thread();
    await picture();
    await save({...linked(), cues:[cue]});
    const postId = await post('又想喝一杯咖啡了');
    await refreshMoments({...feed,postId});
    expect(sent()).toContain('芝士蛋糕');
    expect(sent()).toContain(cue.text);
    expect(sent()).not.toContain('小鸭子');
    const {config} = await readSparkData(char,user);
    const p = await publishSpark(ownerId,config,{content:'今天喝咖啡',tags:[],images:[]});
    await refreshSpark({...feed,postId:p.id});
    expect(sent()).toContain('小鸭子');
    expect(sent()).toContain(cue.text);
    expect(sent()).not.toContain('芝士蛋糕');
    for (const [,init] of network.mock.calls) {
        expect(init?.body).not.toMatch(/夜行人|凌晨三点|原话|小传|只给主角|kin-id|friend:|first-owner/);
    }
    expect(network).toHaveBeenCalledTimes(2);
    await refreshMoments({...feed,postId:await post('海边的夕阳')});
    expect(sent()).not.toMatch(/continuity|芝士蛋糕|小鸭子|牛奶/);
});

it('联动只接受许可的公开提示，撤回后不再生成，不能把未完成的回应写回', async () => {
    const postId = await post('又想喝咖啡');
    await save({...linked(),cues:[{...cue,text:'咖啡是灯塔暗号'}]});
    await refreshMoments({...feed,postId});
    expect(sent()).not.toMatch(/灯塔暗号|continuity/);
    await save({...linked(),cues:[cue]});
    network.mockImplementationOnce(async () => {
        await save(linked());
        return response({interactions:[{post:'P1',author:'A2',text:'新的留言'}]});
    });
    expect(await refreshMoments({...feed,postId})).toBe(0);
    expect(sent()).toContain(cue.text);
    await refreshMoments({...feed,postId});
    expect(sent()).not.toContain(cue.text);
    expect(network).toHaveBeenCalledTimes(3);
});

it('编辑记忆、改绑和升级不继承先前授权，已有私信保留', async () => {
    const original = {...linked(), stars:['moments:p','ins:p'],cues:[cue]};
    await save(original);
    const snapshot = await readKinCircle(ownerId);
    snapshot.contacts[0].memories[0].text = '补充说明';
    expect((await saveKinCircle(snapshot)).contacts[0].social?.cues).toEqual([]);
    await save(original);
    const changed = await save({...original,ins:'friend:栗子'});
    expect(changed.social).toMatchObject({stars:['moments:p'],cues:[]});
    const elevated = await promoteKin(ownerId,contact.id,(await readKinCircle(ownerId)).revision);
    expect(elevated.circle.contacts[0].social).toBeUndefined();
    expect(elevated.circle.contacts[0].messages).toEqual(contact.messages);
    expect(JSON.stringify(elevated.character)).not.toMatch(/牛奶|moments:p|friend:栗子/);
});

it('两位亲友的同帖记忆各有视角，公开联动不会借用另一位的署名或看到后来的闲聊', async () => {
    await thread();
    const second = { ...contact, id:'kin-two', name:'小栗', sourceId:'friend:栗子',
        social:{...linked(),ins:undefined,moments:momentsId('栗子')} };
    await saveKinCircle({ownerId,revision:0,apiId:'solo',contacts:[{...contact,social:linked()},second]});
    const postId = await post('咖啡挑战结束啦');
    await refreshMoments({...feed,postId});
    const payload = JSON.parse(JSON.parse(sent()).messages.at(-1).content);
    const memories = payload.continuity as {ref:string;past:string}[];
    expect(memories).toHaveLength(2);
    expect(memories.find(item => item.ref === 'A2')?.past).toMatch(/署名松子.*\n.*\n.*芝士蛋糕.*\n.*热可可/);
    const nut = memories.find(item => item.ref === 'A3')?.past;
    expect(nut).toContain('署名栗子');
    expect(nut).not.toContain('热可可');
    expect(network).toHaveBeenCalledTimes(1);
});

it('匿名帖禁用关联，不依据主账号或公开的旧事识别马甲', async () => {
    await save({...linked(),cues:[cue]});
    await picture();
    const {config} = await readSparkData(char,user);
    const activeId = 'alt:kite';
    const cfg = await saveSparkConfig(ownerId,{...config,activeId,accounts:[...config.accounts,
        {...config.accounts[0],id:activeId,handle:'蓝风筝',anonymous:true}]});
    const p = await publishSpark(ownerId,cfg,{content:'今天喝咖啡',tags:[],images:[]});
    await refreshSpark({...feed,postId:p.id});
    expect(network).toHaveBeenCalledTimes(1);
    expect(sent()).not.toMatch(/continuity|小鸭子|牛奶|亲友本地小传/);
});

it('只公开经确认的小提示，代号、私信和提示原句不从回复或翻译中泄出', async () => {
    await save({...linked(),cues:[cue]});
    const secret = '夜行人';
    const changed = {...char,systemPrompt:'他是夜行人',sparkFriends:[
        {name:friend,description:'夜行人会喝咖啡'}, {name:'栗子',description:'灯塔暗号'},
    ]};
    await DB.saveCharacter(changed);
    const postId = await post('今天喝咖啡');
    network.mockImplementationOnce(async () => response({interactions:[
        {post:'P1',author:'A2',text:cue.text}, {post:'P1',author:'A1',text:secret},
    ]}));
    expect(await refreshMoments({...feed,char:changed,postId})).toBe(0);
    expect(sent()).toContain(cue.text);
    expect(sent()).not.toMatch(/夜行人|灯塔暗号|凌晨三点/);
    const {config} = await readSparkData(changed,user);
    const p = await publishSpark(ownerId,config,{content:'今天喝咖啡',tags:[],images:[]});
    network.mockImplementationOnce(async () => response({interactions:[
        {post:'P1',author:'A1',content:secret}, {post:'P1',author:'A1',content:cue.text},
    ]}));
    expect(await refreshSpark({...feed,char:changed,postId:p.id})).toBe(0);
    expect(sent()).toContain(cue.text);
    expect(sent()).not.toMatch(/夜行人|灯塔暗号|凌晨三点/);
    expect(network).toHaveBeenCalledTimes(2);
});
