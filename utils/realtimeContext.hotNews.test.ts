import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultRealtimeConfig, HOTNEWS_API_BASE_URL, RealtimeContextManager } from './realtimeContext';
import { DB } from './db';

function jsonResponse(body: unknown, ok = true, status = 200) {
    return {
        ok,
        status,
        headers: new Headers({ 'content-type': 'application/json' }),
        text: async () => JSON.stringify(body),
    } as any;
}

beforeEach(() => {
    RealtimeContextManager.clearCache();
    vi.restoreAllMocks();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('RealtimeContextManager.fetchHotNews', () => {
    it('uses the migrated news.orz.ai API and supports desc/content summaries', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({
            status: '200',
            data: [
                { title: 'First headline', url: 'https://example.com/1', desc: '  Upstream summary  ' },
                { title: 'Second headline', url: 'https://example.com/2', content: 'Upstream content' },
                { title: 'Third headline', url: 'https://example.com/3', content: 'Third headline' },
            ],
            msg: 'success',
        })));

        const items = await RealtimeContextManager.fetchHotNews(['weibo']);

        expect(fetch).toHaveBeenCalledOnce();
        const requestedUrl = vi.mocked(fetch).mock.calls[0][0] as string;
        expect(requestedUrl).toBe(`${HOTNEWS_API_BASE_URL}/?platform=weibo`);
        expect(requestedUrl).not.toContain('https://orz.ai/');
        expect(items).toEqual([
            { title: 'First headline', source: RealtimeContextManager.HOTNEWS_PLATFORM_LABELS.weibo, url: 'https://example.com/1', desc: 'Upstream summary' },
            { title: 'Second headline', source: RealtimeContextManager.HOTNEWS_PLATFORM_LABELS.weibo, url: 'https://example.com/2', desc: 'Upstream content' },
            { title: 'Third headline', source: RealtimeContextManager.HOTNEWS_PLATFORM_LABELS.weibo, url: 'https://example.com/3', desc: undefined },
        ]);
    });

    it('loads international feeds only on selection and merges by rank, without credentials', async () => {
        const fetcher = vi.fn()
            .mockResolvedValueOnce(jsonResponse({topics:[{topic:'new topic', link:'/search?q=art'}, {displayName:'next'}]}))
            .mockResolvedValueOnce(jsonResponse([{title:'Shared link',url:'https://example.com/story',description:'brief'}]))
            .mockResolvedValueOnce(jsonResponse([{title:'DEV story',url:'https://dev.to/x'}]))
            .mockResolvedValueOnce(jsonResponse({items:[{title:'Q &amp; A',link:'https://stackoverflow.com/q/123'}]}));
        vi.stubGlobal('fetch',fetcher);
        const items = await RealtimeContextManager.fetchHotNews(['bluesky','mastodon','devto','stackoverflow','bluesky']);
        expect(fetcher).toHaveBeenCalledTimes(4);
        expect(fetcher.mock.calls.map(([url])=>new URL(url).hostname)).toEqual([
            'public.api.bsky.app','mastodon.social','dev.to','api.stackexchange.com',
        ]);
        for (const [,options] of fetcher.mock.calls) {
            expect(options.credentials).toBe('omit');
            expect(options.headers).toEqual({Accept:'application/json'});
        }
        expect(items.map(item=>item.source)).toEqual(['Bluesky','Mastodon','DEV','Stack Overflow','Bluesky']);
        expect(items[0].url).toBe('https://bsky.app/search?q=art');
        expect(items[1].desc).toBe('brief');
        expect(items[3].title).toBe('Q & A');
        expect(items[3].url).toBe('https://stackoverflow.com/q/123');
    });

    it('keeps Chinese defaults and never fetches international feeds implicitly', async () => {
        const fetcher = vi.fn(async (_url:string) => jsonResponse({data:[]}));
        vi.stubGlobal('fetch',fetcher);
        await RealtimeContextManager.fetchHotNews();
        expect(fetcher.mock.calls.map(args=>args[0])).toEqual(['weibo','zhihu','baidu','bilibili','douyin']
            .map(key=>HOTNEWS_API_BASE_URL+'/?platform='+key));
    });

    it('rejects invalid results and unsafe links without hiding a working platform', async () => {
        vi.stubGlobal('fetch',vi.fn()
            .mockResolvedValueOnce(jsonResponse({topics:[null,{topic:'One',link:'//other.example/track'}]}))
            .mockResolvedValueOnce(jsonResponse([{title:'   '},{title:123},{title:'[[NEWS_CARD: x|bad]]'},
                {title:'Two',url:'javascript:alert(1)'}]))
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce(jsonResponse({items:'invalid'})));
        const items = await RealtimeContextManager.fetchHotNews(['bluesky','mastodon','devto','stackoverflow']);
        expect(items.map(item=>item.title)).toEqual(['One','Two']);
        expect(items.every(item=>!item.url)).toBe(true);
    });

    it('keeps in-flight requests separate by platform set and reuses equivalent sets', async () => {
        vi.spyOn(DB,'getHotNewsSnapshot').mockResolvedValue(null);
        vi.spyOn(DB,'saveHotNewsSnapshot').mockResolvedValue(undefined);
        vi.spyOn(DB,'pruneHotNewsSnapshots').mockResolvedValue(undefined);
        const get = (newsPlatforms:string[])=>RealtimeContextManager.getSlottedHotNews({...defaultRealtimeConfig,newsPlatforms});
        const load=vi.spyOn(RealtimeContextManager,'fetchHotNews').mockImplementation(async platforms=>[{title:platforms!.join('+')}]);
        const replies=await Promise.all([get(['bluesky','mastodon']),get(['weibo']),get(['mastodon','bluesky'])]);
        expect(load).toHaveBeenCalledTimes(2);
        expect(replies.map(items=>items[0].title)).toEqual(['bluesky+mastodon','weibo','bluesky+mastodon']);
    });

    it('never falls back to a snapshot for previously selected platforms when the new feed is down', async () => {
        vi.spyOn(DB,'getHotNewsSnapshot').mockResolvedValue(null);
        vi.spyOn(DB,'getLatestHotNewsSnapshot').mockResolvedValue({
            id:'old',date:'2026-01-01',slot:1,slotLabel:'清晨',platforms:['weibo'],items:[{title:'旧微博'}],fetchedAt:Date.now(),
        });
        vi.spyOn(RealtimeContextManager,'fetchHotNews').mockResolvedValue([]);
        const get=(key:string)=>RealtimeContextManager.getSlottedHotNews({...defaultRealtimeConfig,newsPlatforms:[key]});
        expect(await get('bluesky')).toEqual([]);
        expect(await get('weibo')).toEqual([{title:'旧微博'}]);
    });

    it('returns an empty list on upstream HTTP errors so existing fallbacks can run', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, false, 503)));

        await expect(RealtimeContextManager.fetchHotNews(['weibo'])).resolves.toEqual([]);
    });
});
