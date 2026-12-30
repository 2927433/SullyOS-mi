import { afterEach, describe, expect, it, vi } from 'vitest';
import { queryPressOverseas } from './pressOverseas';
import { isPressOverseasRequest } from './pressRequestPrivacy';

const signal = new AbortController().signal;
const x = { site: 'x', endpoint: 'https://example.org', passphrase: 'test'.repeat(9) } as const;
const ig = { site: 'instagram', token: 'test-token', accountId: '12345', tag: '#摄影' } as const;
afterEach(() => vi.unstubAllGlobals());

describe('国际版授权查询', () => {
    it('X 仅向指定服务发一次请求，用专用口令且禁止凭据、重定向、缓存和日志探测', async () => {
        const fetcher = vi.fn(async (_r: Request) => Response.json({ data: [
            { trend_name: '#hello & bye', tweet_count: 8, url: 'https://example.com' }, null,
        ] }));
        vi.stubGlobal('fetch', fetcher);
        const rows = await queryPressOverseas(x, signal);
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(rows).toEqual([{ title: '#hello & bye', count: 8, url: 'https://x.com/search?q=%23hello%20%26%20bye' }]);
        const [request] = fetcher.mock.calls[0];
        expect(request).toMatchObject({
            method: 'GET', url: x.endpoint + '/', credentials: 'omit', referrerPolicy: 'no-referrer',
            cache: 'no-store', redirect: 'error', body: null,
        });
        expect(request.headers.get('Authorization')).toBe('Bearer ' + x.passphrase);
        expect(isPressOverseasRequest(request)).toBe(true);
        expect(isPressOverseasRequest(new Request(request))).toBe(false);
        expect(isPressOverseasRequest(request.url)).toBe(false);
    });

    it('Instagram 仅查询当前标签，校验跳转域名，令牌不写入 URL', async () => {
        const fetcher = vi.fn()
            .mockResolvedValueOnce(Response.json({ data: [{ id: '7889' }] }))
            .mockResolvedValueOnce(Response.json({ data: [
                { permalink: 'https://www.instagram.com/reel/abc/?src=test', caption: '街角' },
                { permalink: 'https://instagram.com/p/test/' },
                { permalink: 'https://instagram.com.evil.example/p/test/' }, null,
            ] }));
        vi.stubGlobal('fetch', fetcher);
        const rows = await queryPressOverseas(ig, signal);
        expect(fetcher).toHaveBeenCalledTimes(2);
        expect(rows).toEqual([
            { title: '街角', url: 'https://www.instagram.com/reel/abc/' },
            { title: '#摄影', url: 'https://instagram.com/p/test/' },
        ]);
        for (const [request] of fetcher.mock.calls) {
            expect(isPressOverseasRequest(request)).toBe(true);
            expect(request.url).not.toContain(ig.token);
            expect(new URL(request.url).origin).toBe('https://graph.facebook.com');
            expect(request.headers.get('Authorization')).toBe('Bearer ' + ig.token);
            expect(new URL(request.url).searchParams.get('user_id')).toBe(ig.accountId);
        }
        expect(new URL(fetcher.mock.calls[0][0].url).searchParams.get('q')).toBe('摄影');
        expect(new URL(fetcher.mock.calls[1][0].url).pathname).toBe('/v24.0/7889/top_media');
    });

    it('在网络请求前拒绝不合法输入', async () => {
        const fetcher = vi.fn();
        vi.stubGlobal('fetch', fetcher);
        for (const endpoint of ['http://example.org', 'https://x:pass@example.org/', 'https://example.org/?key=test', 'https://example.org/chat/completions']) {
            await expect(queryPressOverseas({ ...x, endpoint }, signal)).rejects.toThrow('HTTPS');
        }
        await expect(queryPressOverseas({ ...ig, tag: '#两个 #标签' }, signal)).rejects.toThrow('标签');
        await expect(queryPressOverseas({ ...ig, accountId: 'xx' }, signal)).rejects.toThrow('数字');
        expect(fetcher).not.toHaveBeenCalled();
    });

    it('授权失败或标签无效时终止，无重试、无上游原文', async () => {
        const fetcher = vi.fn()
            .mockResolvedValueOnce(Response.json({ data: [] }))
            .mockResolvedValueOnce(Response.json({ data: [{ id: '/other' }] }))
            .mockResolvedValueOnce(Response.json({ error: ig.token }, { status: 403 }))
            .mockRejectedValueOnce(new Error('Can not connect ' + x.endpoint + ' ' + x.passphrase));
        vi.stubGlobal('fetch', fetcher);
        expect(await queryPressOverseas(ig, signal)).toEqual([]);
        await expect(queryPressOverseas(ig, signal)).rejects.toThrow('话题的 ID');
        await expect(queryPressOverseas(ig, signal)).rejects.toThrow(/^授权未通过，请检查凭据和权限。$/);
        await expect(queryPressOverseas(x, signal)).rejects.toThrow(/^暂时无法读取，请检查网络和服务配置。$/);
        expect(fetcher).toHaveBeenCalledTimes(4);
    });
});
