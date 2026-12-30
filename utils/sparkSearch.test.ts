// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {CharacterProfile} from '../types';
import type {SparkConfig,SparkSearchForm} from './sparkTypes';
import {getSparkSearchKey,searchSparkSources,sparkSearchQuery,suggestSparkSearch} from './sparkSearch';

const owner = {id:'first',name:'余风',systemPrompt:'所属作品：港口物语\n角色原名：林澈\n版本：第二卷\n私人备注：要带伞',
    worldview:'用户喜欢猫\n作品名：另一部作品',mountedWorldbooks:[{title:'不读取这本',content:'角色名：另一个名字'}]} as CharacterProfile;
const config = {scopeId:'first',world:{secrets:'夜鹰,海边餐厅'}} as SparkConfig;
const form:SparkSearchForm = {work:'港口物语',name:'林澈',version:'第二卷',scopes:['家人','朋友','队友']};
const network = vi.fn<typeof fetch>();
const response = (results:unknown[])=>new Response(JSON.stringify({web:{results}}));
beforeEach(()=>{
    vi.stubGlobal('fetch',network);
});
afterEach(()=>{
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    network.mockReset();
});

it('reads system Brave credentials without enabling news, falls back to the legacy browser and never writes',()=>{
    expect(getSparkSearchKey()).toBe('');
    localStorage.setItem('browser_brave_key',' browser ');
    localStorage.setItem('os_realtime_config','bad json');
    expect(getSparkSearchKey()).toBe('browser');
    const saved = JSON.stringify({newsEnabled:false,newsApiKey:' stored '});
    localStorage.setItem('os_realtime_config',saved);
    expect(getSparkSearchKey()).toBe('stored');
    expect(localStorage.getItem('os_realtime_config')).toBe(saved);
    expect(network).not.toHaveBeenCalled();
});

it('prefills standalone public labels and gives a saved search precedence only in its own space',()=>{
    expect(suggestSparkSearch(owner,config)).toEqual(form);
    const saved = {...form,version:'漫画',scopes:['社团']};
    const local = {...config,searchForm:saved};
    const suggested = suggestSparkSearch(owner,local);
    expect(suggested).toEqual(saved);
    suggested.scopes.push('校友');
    expect(saved.scopes).toEqual(['社团']);
    expect(suggestSparkSearch({id:'other',name:'镜子'} as CharacterProfile,local))
        .toEqual({work:'',version:'',name:'镜子',scopes:form.scopes});
    expect(network).not.toHaveBeenCalled();
});

it('does not copy private details, inferred text, blocked variants or a disallowed saved value into the query',()=>{
    const other = {...owner,systemPrompt:'作品：某作品，只有我知道\n角色名：夜 鹰\n原作版本：{{user}}\n提到的作品：自传',worldview:'版本：秘密版',name:'我叫夜鹰'};
    expect(suggestSparkSearch(other,config)).toEqual({work:'',name:'',version:'',scopes:form.scopes});
    expect(suggestSparkSearch(owner,{...config,searchForm:{...form,name:'夜鹰',scopes:['海边 餐厅','好友']}}))
        .toEqual({...form,name:'',scopes:['好友']});
    expect(network).not.toHaveBeenCalled();
});

it('only sends the visible preview and the explicitly supplied key, once; returns clean navigable unique sources', async()=>{
    localStorage.setItem('os_realtime_config',JSON.stringify({newsApiKey:'system-key'}));
    network.mockResolvedValueOnce(response([
        {title:'<strong>港口</strong> 物语',url:'https://example.com/wiki?utm_source=brave#title',description:'朋友&nbsp;小开 <script>bad()</script> <strong>登场</strong>'},
        {title:'同一个',url:'https://example.com/wiki',description:'重复'},
        {title:'不可用',url:'javascript:alert(1)',description:'bad'},
        {title:'不可用',url:'https://name:secret@example.com/',description:'bad'},
        {title:'不可用',url:'http://127.0.0.1/',description:'bad'},
    ]));
    const input = {...form,work:'  港口物语 ',scopes:['家人','朋友','队友','朋友']};
    expect(sparkSearchQuery(input)).toBe('港口物语 林澈 第二卷 家人 朋友 队友');
    expect(await searchSparkSources(input,' once-only ')).toEqual([
        {title:'港口 物语',description:'朋友 小开 登场',url:'https://example.com/wiki'},
    ]);
    expect(network).toHaveBeenCalledTimes(1);
    const [url,init] = network.mock.calls[0];
    expect(new URL(String(url)).searchParams.get('q')).toEqual(sparkSearchQuery(input));
    expect(new URL(String(url)).pathname).toMatch(/\/search$/);
    expect(init?.body).toBeUndefined();
    expect(new Headers(init?.headers).get('X-Brave-API-Key')).toBe('once-only');
    expect(JSON.stringify(network.mock.calls)).not.toContain('system-key');
    expect(getSparkSearchKey()).toBe('system-key');
});

it('never fires on missing credentials, incomplete fields or a preemptive cancellation',async()=>{
    localStorage.setItem('os_realtime_config',JSON.stringify({newsApiKey:'system-key'}));
    await expect(searchSparkSources(form,'')).rejects.toThrow('Brave');
    for (const patch of [{work:''},{name:''},{scopes:[]},{work:'{{user}}'},{name:'https://example.com'},{version:'x'.repeat(81)},{scopes:['a'.repeat(25)]}]) {
        expect(sparkSearchQuery({...form,...patch})).toBe('');
        await expect(searchSparkSources({...form,...patch},'test')).rejects.toThrow('公开关键词');
    }
    const stop = new AbortController();
    stop.abort();
    await expect(searchSparkSources(form,'test',stop.signal)).rejects.toMatchObject({name:'AbortError'});
    expect(network).not.toHaveBeenCalled();
});

it('distinguishes no results and unreachable service without retrying or echoing upstream details',async()=>{
    vi.spyOn(console,'error').mockImplementation(()=>{});
    network.mockResolvedValueOnce(response([])).mockRejectedValueOnce(new Error('bad-secret'));
    await expect(searchSparkSources(form,'temp-key')).rejects.toThrow('没有找到');
    await expect(searchSparkSources(form,'temp-key')).rejects.toThrow('联网检索未成功，请检查网络、代理和 Brave Search Key');
    expect(network).toHaveBeenCalledTimes(2);
});

it('drops late search results if the owner cancels while the request is in flight',async()=>{
    const ctrl = new AbortController();
    network.mockImplementationOnce(async(_,init)=>{
        expect(init?.signal).toBe(ctrl.signal);
        ctrl.abort();
        return response([{title:'不应显示',url:'https://example.com'}]);
    });
    await expect(searchSparkSources(form,'temp-key',ctrl.signal)).rejects.toMatchObject({name:'AbortError'});
    expect(network).toHaveBeenCalledTimes(1);
});
