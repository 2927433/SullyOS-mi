// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {DB} from './db';
import {prepareEdition} from './worldPressApi';
import {
    defaultPress, pressContext, publishEdition, readNewsroom, retractIssue, savePressConfig,
    type PressConfig, type PressArticle, pressFilter, screenArticles,
} from './worldPressStore';
import type {ApiPreset} from '../types';

const presets: ApiPreset[] = [
    {id:'other', name:'主聊天', config:{baseUrl:'https://other.invalid', apiKey:'wrong-token', model:'other'}},
    {id:'desk', name:'专用', config:{baseUrl:'https://news.invalid/v1', apiKey:'test-token', model:'news-model'}},
];
const cfg: PressConfig = {...defaultPress, enabled:true, world:'松林城', publicName:'小禾', chat:true,
    apiId:'desk', together:true, alias:'阿沅', secrets:'雪莲塔,Wild-Oak'};
const ordinary: PressArticle = {section:'城事',title:'冬季游园会开幕',body:'冰上起舞。',comments:[]};
const sighting: PressArticle = {section:'同框',title:'阿沅和小禾同游书市',body:'雨里同撑一把伞。',comments:['想读诗集！']};
const make = (items:PressArticle[]) => Response.json({choices:[
    {message:{content:JSON.stringify({articles:items})},finish_reason:'stop'},
]});
async function create(id: string) {
    await DB.saveCharacter({id,name:'隐藏姓名',description:'机密身世',systemPrompt:'机密档案',memories:[],avatar:'',worldview:'机密背景'});
    await DB.saveAssetRaw('spark:v2:config:'+id,{scopeId:id,world:{background:'未确认背景',secrets:'红珊瑚'}});
    return readNewsroom(id);
}
const signal = () => new AbortController().signal;
afterEach(() => vi.restoreAllMocks());

it('one independent generation, local filtering, manual publication, consent per destination, no real news', async () => {
    const request = vi.spyOn(globalThis,'fetch').mockImplementation(async () => make([
        ordinary, sighting, {...ordinary,title:'红珊瑚'}, {...ordinary,title:'雪 莲 塔开张'}, {...ordinary,title:'WILD。oak'},
        {...ordinary,title:'[[NEWS_CARD: 你好]]'},
    ]));
    const initial = await create('desk-1');
    expect(initial.config).toEqual(defaultPress);
    expect(initial.preview).toBe('未确认背景');
    await expect(prepareEdition(initial, presets,signal())).rejects.toThrow('开启');
    const room = await savePressConfig(initial, cfg);
    await expect(prepareEdition(room,[presets[0]],signal())).rejects.toThrow('独立');
    expect(request).not.toHaveBeenCalled();
    const draft = await prepareEdition(room,presets,signal());
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe('https://news.invalid/v1/chat/completions');
    const sent = String(request.mock.calls[0][1]?.body);
    expect(sent).toMatch(/松林城/);
    expect(sent).toContain('阿沅');
    expect(sent).not.toMatch(/隐藏姓名|机密|未确认背景|雪莲塔|红珊瑚|Wild-Oak|wrong-token|other/);
    expect(draft.articles).toEqual([sighting,ordinary]);
    expect((await readNewsroom(initial.charId)).issues).toEqual([]);
    expect(await pressContext(initial.charId,'chat')).toBe('');
    const published = await publishEdition(draft);
    expect(await pressContext(room.charId,'chat')).toContain(sighting.title);
    expect(await pressContext(room.charId,'chat')).not.toContain(sighting.body);
    expect(await pressContext(room.charId,'moments')).toBe('');
    expect(await pressContext('desk-unrelated','chat')).toBe('');
    const row = await DB.getAssetRaw('world-press:v1:'+room.charId);
    expect(JSON.stringify(row)).not.toMatch(/test-token|wrong-token|红珊瑚|机密背景|news.invalid/);
    await expect(publishEdition(draft)).rejects.toThrow('变化');
    await retractIssue(published,published.issues[0].id);
    expect(await pressContext(room.charId,'chat')).toBe('');
    expect(request).toHaveBeenCalledTimes(1);
});

it('keeps separate local newspapers and public identities for two simultaneous subscriptions', async () => {
    const local = [
        {id:'city-east', paper:'纽约日报', publicName:'彼得·帕克', world:'纽约，皇后区', headline:'皇后区周末举办露天摄影展'},
        {id:'city-west', paper:'哥谭日报', publicName:'提姆', world:'哥谭，东区', headline:'东区电车跨年夜延长运营'},
    ];
    const request = vi.spyOn(globalThis,'fetch').mockImplementation(async (_url, init) => {
        const copy = String(init?.body);
        const city = local.find(c => copy.includes(c.paper));
        if (!city) throw new Error('missing newspaper');
        return make([{...ordinary, title:city.headline}]);
    });
    await Promise.all(local.map(async city => {
        const room = await savePressConfig(await create(city.id), {
            ...defaultPress, enabled:true, apiId:'desk', chat:true, ins:true, moments:true,
            world:city.world, paper:city.paper, publicName:city.publicName,
        });
        const draft = await prepareEdition(room,presets,signal());
        await publishEdition(draft);
    }));
    expect(request).toHaveBeenCalledTimes(2);
    for (const [i, city] of local.entries()) {
        const other = local[1-i];
        const copy = request.mock.calls.map(([,init]) => String(init?.body)).find(v => v.includes(city.paper))!;
        expect(copy).toContain(city.publicName);
        expect(copy).toContain(city.world);
        for (const term of [other.paper,other.publicName,other.world]) expect(copy).not.toContain(term);
        const opened = await readNewsroom(city.id);
        expect(opened.issues.map(i => i.paper)).toEqual([city.paper]);
        for (const target of ['chat','ins','moments'] as const) {
            const news = await pressContext(city.id,target);
            expect(news).toContain(city.headline);
            expect(news).not.toContain(other.headline);
        }
    }
});

it('does not transmit a disabled alias or allow sightings and local fingerprints in disguised fields', async () => {
    const request = vi.spyOn(globalThis,'fetch').mockImplementation(async () => make([sighting,
        {...ordinary,comments:['街上热闹','雪莲塔','红珊瑚','阿沅']},
    ]));
    const initial = await create('desk-2');
    const room = await savePressConfig(initial,{...cfg,together:false});
    const draft = await prepareEdition(room,presets,signal());
    expect(String(request.mock.calls[0][1]?.body)).not.toContain('阿沅');
    expect(draft.articles).toEqual([{...ordinary,comments:['街上热闹']}]);
    const invalid = [{...sighting,title:'没有指定人名'}, {...ordinary,title:'［［行动］］'},
        {...ordinary,title:'小禾的真实身份'}, {...ordinary,body:'别名：W i l d Oak'}];
    expect(screenArticles(invalid,cfg,pressFilter(cfg))).toEqual([]);
    await expect(savePressConfig(room,{...cfg,paper:'红珊瑚日报'})).rejects.toThrow('隐私');
});

it('rejects delayed responses if the edition changed or the character was deleted', async () => {
    const room = await savePressConfig(await create('desk-3'),cfg);
    const request = vi.spyOn(globalThis,'fetch').mockImplementationOnce(async () => {
        await savePressConfig(room,{...cfg,enabled:false});
        return make([ordinary]);
    });
    await expect(prepareEdition(room,presets,signal())).rejects.toThrow('变化');
    expect(request).toHaveBeenCalledTimes(1);
    expect((await readNewsroom(room.charId)).issues).toHaveLength(0);
    await DB.deleteCharacter(room.charId);
    expect(await DB.getAssetRaw('world-press:v1:'+room.charId)).toBeNull();
    await expect(readNewsroom(room.charId)).rejects.toThrow('变化');
});

it('rechecks fresh exclusions before publishing, local security updates never expose an older headline', async () => {
    const room = await savePressConfig(await create('desk-4'),cfg);
    const draft = {charId:room.charId, revision:room.revision, articles:[ordinary]};
    await DB.saveAssetRaw('spark:v2:config:'+room.charId,{scopeId:room.charId,world:{secrets:'游园'}});
    await expect(publishEdition(draft)).rejects.toThrow('复核');
    await DB.saveAssetRaw('spark:v2:config:'+room.charId,{scopeId:room.charId,world:{}});
    const prev = await publishEdition({...draft,articles:[sighting]});
    const issue = await publishEdition({...draft,revision:prev.revision});
    expect(await pressContext(room.charId,'chat')).toContain(ordinary.title);
    const now = Date.now();
    const time = vi.spyOn(Date,'now').mockReturnValue(now+86400001);
    expect(await pressContext(room.charId,'chat')).toBe('');
    time.mockRestore();
    await DB.saveAssetRaw('spark:v2:config:'+room.charId,{scopeId:room.charId,world:{secrets:'游园'}});
    expect(await pressContext(room.charId,'chat')).toBe('');
    const revised = await savePressConfig(issue,{...cfg,world:'新世界'});
    expect(revised.desk).not.toBe(issue.desk);
    expect(await pressContext(room.charId,'chat')).toBe('');
    await DB.saveAssetRaw('spark:v2:config:'+room.charId,{scopeId:'other',world:{}});
    await expect(readNewsroom(room.charId)).rejects.toThrow('变化');
});

it('no retries, no echoed model errors or unauthorized fallback', async () => {
    const room = await savePressConfig(await create('desk-5'),cfg);
    const request = vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response('invalid test-token',{status:403}));
    await expect(prepareEdition(room,presets,signal())).rejects.toThrow(/^跨世界报社请求失败（HTTP 403）$/);
    expect(request).toHaveBeenCalledTimes(1);
});
