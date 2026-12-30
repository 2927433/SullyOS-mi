// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CharacterProfile, SocialPost } from '../types';
import { DB } from './db';
import { commitSparkBatch, publishSpark, readSparkData, saveSparkConfig, SPARK_CHANGED } from './sparkStore';
import { sparkChatHint, sparkSocialEvents, sparkSocialEventsForFeed, sparkSocialFriends } from './sparkSocial';
import type { SparkConfig } from './sparkTypes';

const owner: CharacterProfile = {
    id: 'host', name: '阿夏（夜行者）', description: '', systemPrompt: '', memories: [], avatar: '',
    sparkFriends: [
        {name: 'June（白夜侠）', description: '只有管家知道的备注'},
        {name: '小李', description: ''},
        {name: '重复', description: ''},
        {name: '重复（真实身份）', description: ''},
        {name: '秘密代号', description: ''},
    ],
};
const actor = 'friend:june(白夜侠)';
const user = { name:'晴晴', avatar:'', bio:'' };
const empty = { posts: [], follows: [], interactions: [], strangers: [] };
const draft = { content: '咖啡和草莓蛋糕', images: [], tags: [] };
const now = 1780000000000;
let cfg: SparkConfig;
const events = (id = actor) => sparkSocialEvents(owner.id, id);
const changed = () => window.dispatchEvent(new CustomEvent(SPARK_CHANGED, { detail:{ id:owner.id } }));

beforeEach(async () => {
    vi.spyOn(Date, 'now').mockReturnValue(now);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('不应联网'));
    localStorage.clear();
    await DB.deleteDB();
    await DB.saveCharacter(owner);
    changed();
    const base = (await readSparkData(owner, user)).config;
    cfg = await saveSparkConfig(owner.id, {
        ...base, presetId:'test', world:{secrets:'秘密档案, 后山基地'},
        accounts: [...base.accounts,
            {...base.accounts[1], id:'char:alias', handle:'不露面', anonymous:true, allowReveal:true},
            {...base.accounts[0], id:'alt:also', handle:'不声张', anonymous:true}],
    });
});
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); vi.restoreAllMocks(); });

it('用原好友 ID 关联，屏蔽身份备注、同名、角色与路人，不能猜昵称', async () => {
    expect(await sparkSocialFriends(owner.id)).toEqual([{ id: actor, name:'June' }, { id:'friend:小李', name:'小李' }]);
    const [p] = await commitSparkBatch(owner.id, cfg, { ...empty, posts: [{ ...draft, authorId: actor }] });
    expect(await events()).toEqual([{ source:'ins', postId:p.id, participant:'June', at:now, action:'post', text:'June：咖啡和草莓蛋糕', lines:[] }]);
    expect(await events('friend:june')).toEqual([]);
    await DB.saveSocialPost({ ...p, accountId: undefined });
    expect(await events()).toEqual([]);
    await DB.saveSocialPost({ ...p, sparkScopeCharId:'another' });
    expect(await events()).toEqual([]);
    await DB.saveSocialPost({ ...p, authorType:'character', authorCharId:owner.id });
    expect(await events()).toEqual([]);
    await DB.saveSocialPost(p);
    await DB.saveCharacter({ ...owner, sparkFriends:[] });
    expect(await events()).toEqual([]);
    expect(await sparkSocialFriends('missing')).toEqual([]);
});

it('同一批读取区分发表、点赞、明确回复和后续留言，参与者只见本帖公开内容', async () => {
    const p = await publishSpark(owner.id, cfg, draft);
    await commitSparkBatch(owner.id, cfg, { ...empty, interactions: [
        { postId:p.id, authorId:'char:default', content:'那杯咖啡怎么样？' },
        { postId:p.id, authorId:actor, content:'有点苦。', parentIndex:0 },
        { postId:p.id, authorId:'friend:小李', like:true },
        { postId:p.id, authorId:'char:default', content:'下次试试摩卡。', parentIndex:1 },
        { postId:p.id, authorId:'friend:小李', content:'隔壁新开了书店' },
    ] });
    const map = await sparkSocialEventsForFeed(owner.id, [actor, owner.id, 'friend:小李', 'me'], false);
    expect(map.get(actor)?.[0]).toMatchObject({
        text:'晴晴：咖啡和草莓蛋糕', action:'comment',
        lines:['阿夏：那杯咖啡怎么样？','June回复阿夏：有点苦。','后续，未确认看过 · 阿夏回复June：下次试试摩卡。'],
    });
    expect(map.get('friend:小李')?.[0].lines).toContain('小李点赞');
    expect(map.get('friend:小李')?.[0].lines).toContain('当时可见 · June回复阿夏：有点苦。');
    expect(map.get(owner.id)?.[0].lines).toContain('阿夏回复June：下次试试摩卡。');
    expect(map.has('me')).toBe(false);
    // Map keys are the exact local IDs. Only event values are used as material.
    expect(JSON.stringify([...map.values()])).not.toMatch(/白夜侠|夜行者|只有管家/);
});

it('匿名、已被揭晓的小号、隐私别名与无效评论树不能成为回忆', async () => {
    const p = await publishSpark(owner.id, cfg, draft);
    await DB.saveAssetRaw('spark:v2:state:' + owner.id, {
        secret: { id:'npc:s', kind:'character', handle:'乌木', anonymous:true, discoveredAt:now },
        strangers:[],
    });
    const c = {id:'1', accountId:actor, authorName:'June', authorType:'friend' as const, at:now, content:'很漂亮', likes:0};
    const comments = [
        {...c, id:'1', authorType:'character' as const, authorCharId:owner.id, accountId:'npc:s'},
        {...c, id:'2', replyTo:'1'},
        {...c, id:'3', replyTo:'2'},
        {...c, id:'4', content:'后山基地'},
        {...c, id:'5', content:'白夜侠'},
        {...c, id:'6', content:'乌木'},
        {...c, id:'7', authorType:'character' as const, authorCharId:'wrong', accountId:'char:default'},
        {...c, id:'8', at:now+1},
        {...c, id:'9', deleted:true},
    ];
    const variations = [
        { comments }, { anonymous:true }, { hidden:true }, { deleted:true }, { accountId:'alt:also' },
        { authorType:'character', accountId:'char:alias', authorCharId:owner.id }, { content:'去后山基地' },
        { content:'夜行者' }, { translation:'私信记录' }, { timestamp:now+1 },
        { story:true, highlight:true, timestamp:now-86400000 },
    ] as Partial<SocialPost>[];
    for (const [i, variation] of variations.entries()) {
        await DB.saveSocialPost({ ...p, id:String(i), ...variation, likedBy: i ? [actor] : [], likeTimes:{[actor]:now} });
    }
    expect(await sparkSocialEvents(owner.id, actor, {all:true})).toEqual([]);
    expect(await events(owner.id)).toEqual([]);
    expect(await events('npc:s')).toEqual([]);
});

it('只认本次仍有效的点赞和时间，历史非限时帖子仅在查看旧事时可用', async () => {
    const p = await publishSpark(owner.id, cfg, draft);
    const at = now-40*86400000;
    await DB.saveSocialPost({ ...p, timestamp:at, likedBy:[actor], likeTimes:{[actor]:at} });
    const cursor = vi.spyOn(IDBObjectStore.prototype, 'openCursor');
    expect(await events()).toEqual([]);
    const old = await sparkSocialEvents(owner.id, actor, {all:true});
    expect(old[0]).toMatchObject({at, action:'like', lines:['June点赞']});
    await DB.saveSocialPost({ ...p, likedBy:[], likeTimes:{[actor]:now} });
    expect(await sparkSocialEvents(owner.id, actor, {all:true})).toEqual([]);
    await DB.saveSocialPost({ ...p, likedBy:[actor] });
    expect(await sparkSocialEvents(owner.id, actor, {all:true})).toEqual([]);
    expect(cursor).toHaveBeenCalledTimes(1);
});

it('中文关键词按需命中；热查询不扫描，删除和配置变化立即生效', async () => {
    const p = await publishSpark(owner.id, cfg, draft);
    await commitSparkBatch(owner.id, cfg, { ...empty, interactions:[{postId:p.id, authorId:'char:default', like:true}] });
    const cursor = vi.spyOn(IDBObjectStore.prototype, 'openCursor');
    expect(await sparkChatHint(owner.id, '晚安')).toBe('');
    expect(await sparkChatHint(owner.id, '朋友圈那条蛋糕呢？')).toBe('');
    expect(cursor).not.toHaveBeenCalled();
    expect(await sparkChatHint(owner.id, '草莓蛋糕好吃吗？')).toContain('阿夏点赞');
    expect(await sparkChatHint(owner.id, '你最近的 ins 呢？')).toContain('晴晴：咖啡和草莓蛋糕');
    expect(await sparkChatHint(owner.id, '要去剪头发吗？')).toBe('');
    expect(cursor).toHaveBeenCalledTimes(1);
    await DB.deleteSocialPost(p.id);
    expect(await sparkChatHint(owner.id, 'ins')).toBe('');
    const [post] = await commitSparkBatch(owner.id, cfg, { ...empty, posts:[{...draft, authorId:'char:default'}] });
    expect(await sparkChatHint(owner.id, 'ins')).toContain('本人发布');
    cfg = await saveSparkConfig(owner.id, {...cfg, chatRecall:false});
    expect(await sparkChatHint(owner.id, 'ins')).toBe('');
    expect((await events(owner.id))[0].postId).toBe(post.id);
    await DB.deleteAsset('spark:v2:config:' + owner.id);
    cursor.mockClear();
    expect(await sparkChatHint(owner.id, 'ins')).toBe('');
    expect(cursor).not.toHaveBeenCalled();
});
