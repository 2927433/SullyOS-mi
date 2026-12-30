// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import CircleSettings from '../components/moments/CircleSettings';
import type { CharacterProfile } from '../types';
import { DB } from './db';
import { momentChatHint } from './momentChat';
import * as moments from './moments';

const mine = { name: '茶茶', avatar: '我的头像', bio: '' };
const char: CharacterProfile = {
    id: 'north', name: '阿北', avatar: '', description: '', systemPrompt: '', memories: [],
    sparkFriends: [{name:'小霜（白骑士）', description:'朋友私密设定', knowledge:'trusted'}],
};
const other = {...char, id:'south', name:'阿南'};
const post = (text: string, audience = [char.id, other.id], images: string[] = []) =>
    moments.publishMoment(mine, { text, audience, images, location: '我家门口' });
const ask = (id = char.id) => momentChatHint(id, '我发的朋友圈呢？');
const interact = async (id: string, authorId: string, postId: string, text: string, replyTo?: string) =>
    moments.commitMomentActivity(id, await moments.readMomentSettings(id), {
        posts: [], interactions: [{ postId, authorId, like:true, text, replyTo }],
    });

beforeEach(async () => {
    await DB.deleteDB();
    for (const c of [char,other]) {
        await DB.saveCharacter(c);
        await moments.saveMomentSettings(c.id, {
            ...await moments.readMomentSettings(c.id), presetId:'test', friends:['小霜（白骑士）'],
        });
    }
});
afterEach(() => vi.restoreAllMocks());

it('朋友圈设置默认为私聊开启，可单独保存且不依赖独立 API 方案', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    await moments.saveMomentSettings(char.id, {...await moments.readMomentSettings(char.id), presetId:''});
    const host = document.createElement('div');
    const root = createRoot(host);
    const done = vi.fn();
    try {
        await act(async () => root.render(createElement(CircleSettings, {char,presets:[],done})));
        await act(async () => { await moments.readMomentSettings(char.id); });
        const toggle = host.querySelector<HTMLInputElement>('input[aria-label="私聊时想起朋友圈"]')!;
        expect(toggle.checked).toBe(true);
        act(() => toggle.click());
        await act(async () => {
            host.querySelector<HTMLButtonElement>('button.mc-primary')!.click();
            await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
        });
        expect((await moments.readMomentSettings(char.id)).chatRecall).toBe(false);
        expect((await moments.readMomentSettings(other.id)).chatRecall).toBeUndefined();
    } finally {
        act(() => root.unmount());
    }
});

it('自动区分可见和实际参与，动态按发布范围过滤，不传图片、位置、非本人的评论或其他圈子', async () => {
    const target = await post('水果捞放满了', undefined, ['照片原件']);
    await post('另一个世界', [other.id]);
    await post('个人日记', []);
    const context = await ask();
    expect(context).toContain('水果捞放满了');
    expect(context).toContain('未确认看过');
    expect(context).toContain('"图片数":1');
    expect(context).not.toMatch(/照片原件|我家门口|另一个世界|个人日记|我的头像|我的评论|已点赞/);
    await interact(char.id, char.id, target, '这份芒果真多');
    await interact(other.id, other.id, target, '芒果过敏');
    expect(await ask()).toMatch(/已互动.*已点赞.*这份芒果真多/);
    expect(await ask()).not.toContain('芒果过敏');
    expect(await ask(other.id)).not.toContain('这份芒果真多');
    expect(await ask('deleted')).toBe('');
});

it('话题命中只想起自己实际互动过的动态，平常不重复扫库，原件变更或删除不沿用缓存', async () => {
    const scan = vi.spyOn(moments,'listMoments');
    const id = await post('草莓水果捞');
    const recall = () => momentChatHint(char.id, '我又想吃水果捞了');
    expect(await recall()).toBe('');
    await interact(char.id, char.id, id, '');
    expect(await recall()).toContain('草莓水果捞');
    expect(await momentChatHint(other.id, '我又想吃水果捞了')).toBe('');
    scan.mockClear();
    expect(await momentChatHint(char.id, '你在做什么呀')).toBe('');
    expect(await momentChatHint(char.id, '微博上的水果捞')).toBe('');
    expect(await recall()).toContain('草莓水果捞');
    expect(scan).not.toHaveBeenCalled();
    const p = await moments.readMoment(id);
    await DB.saveAssetRaw('moments:post:' + id, {...p, audience:[other.id]});
    expect(await recall()).toBe('');
    await moments.deleteMoment(id);
    expect(await ask()).toBe('');
});

it('按当前角色计算可见天数，关闭、过期和未来的动态不引用', async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date,'now').mockReturnValue(now);
    await post('红茶拿铁');
    const saved = await moments.saveMomentSettings(char.id, {...await moments.readMomentSettings(char.id), historyDays:3});
    clock.mockReturnValue(now - 1);
    expect(await ask()).toBe('');
    clock.mockReturnValue(now + 3 * 86400000 + 1);
    expect(await ask()).toBe('');
    expect(await ask(other.id)).toContain('红茶拿铁');
    await moments.saveMomentSettings(char.id, {...saved, historyDays:0,chatRecall:false});
    expect(await ask()).toBe('');
    await moments.saveMomentSettings(char.id, {...saved, historyDays:0,chatRecall:true});
    expect(await ask()).toContain('红茶拿铁');
});

it('屏蔽秘密身份、禁词、好友备注及不可见父评论的回复链', async () => {
    const config = await moments.readMomentSettings(char.id);
    const friend = moments.circleActors(char, config)[1];
    await DB.saveAssetRaw('spark:v2:config:' + char.id, {scopeId:char.id, world:{secrets:'蓝蔷薇'}});
    await post('她的真名是珊珊');
    await post('消失的蓝蔷薇');
    const id = await post('新蛋糕到了');
    await interact(char.id, friend.id, id, '是那款吗');
    const reply = (await moments.readMoment(id))!.comments[0];
    await interact(char.id, char.id, id, '我来切',reply.id);
    expect(await ask()).toContain('回复小霜：我来切');
    expect(await ask()).not.toMatch(/白骑士|朋友私密设定|蓝蔷薇|珊珊/);
    await moments.saveMomentSettings(char.id, {...config,friends:[]});
    expect(await ask()).not.toMatch(/小霜|我来切/);
});

it('只附三条短摘录，不引用隐藏内容，关闭时间感知后不带时间', async () => {
    await DB.saveCharacter({...char,timeAwarenessEnabled:false});
    for (let i=0;i<6;i++) await post('奶油蘑菇汤' + i + '莓'.repeat(180));
    const hidden = await post('隐藏的照片');
    await DB.saveAssetRaw('moments:post:' + hidden, {...await moments.readMoment(hidden),hidden:true});
    const result = await ask();
    expect(result.match(/奶油蘑菇汤/g)).toHaveLength(3);
    expect(result).not.toMatch(/时间|隐藏的照片|莓{101}/);
});

it('参与时带上同圈对话和署名，其他人的后续留言不当作自己看过', async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date,'now').mockReturnValue(now);
    const config = await moments.readMomentSettings(char.id);
    const friend = moments.circleActors(char, config)[1];
    const id = await post('出来玩');
    await interact(char.id, friend.id, id, '海底隧道今天开了');
    expect(await ask()).not.toContain('海底隧道');
    const comments = await momentChatHint(char.id,'谁评论了我的朋友圈？');
    expect(comments).toMatch(/仅可见，未确认看过.*小霜：海底隧道/);
    expect(comments).toContain('小霜点赞');
    expect(await momentChatHint(char.id,'海底隧道怎么走')).toBe('');
    await interact(char.id, char.id, id, '我带相机');
    const parent = (await moments.readMoment(id))!.comments[1];
    clock.mockReturnValue(now+1000);
    await moments.commentOnMoment(id,mine,'我也去',parent.id);
    await interact(char.id,friend.id,id,'不在场的后来发言');
    const result = await momentChatHint(char.id,'你要去海底隧道吗？');
    expect(result).toMatch(/当时可见.*小霜：海底隧道/);
    expect(result).toContain('阿北：我带相机');
    expect(result).toMatch(/未确认看过.*用户回复阿北：我也去/);
    expect(result).not.toMatch(/白骑士|不在场的后来发言/);
});
