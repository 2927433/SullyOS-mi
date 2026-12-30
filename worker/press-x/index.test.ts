import { timingSafeEqual } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';

const env = { ALLOWED_ORIGIN: 'https://my.example', PRESS_ACCESS_KEY: 'test'.repeat(9), X_BEARER_TOKEN: 'test-X-secret' };
const request = (method = 'GET', origin = env.ALLOWED_ORIGIN, key = env.PRESS_ACCESS_KEY, path = '') => new Request('https://worker.example/' + path, {
    method, headers: { Origin: origin, Authorization: 'Bearer ' + key },
});
beforeEach(() => vi.stubGlobal('crypto', { subtle: { timingSafeEqual } }));
afterEach(() => vi.unstubAllGlobals());

describe('private X trend relay', () => {
    it('rejects unknown origins, insecure config, wrong passphrases and paths without spending quota', async () => {
        const fetcher = vi.fn();
        vi.stubGlobal('fetch', fetcher);
        const badOrigin = await worker.fetch(request('GET', env.ALLOWED_ORIGIN + '.invalid'), env);
        expect(badOrigin.status).toBe(403);
        expect(badOrigin.headers.has('Access-Control-Allow-Origin')).toBe(false);
        expect((await worker.fetch(request(), { ...env, PRESS_ACCESS_KEY: 'short' })).status).toBe(403);
        expect((await worker.fetch(request(), { ...env, ALLOWED_ORIGIN: '*' })).status).toBe(403);
        expect((await worker.fetch(request('GET', undefined, 'nope'.repeat(9)), env)).status).toBe(403);
        expect((await worker.fetch(request('GET', undefined, undefined, '?url=example.com'), env)).status).toBe(404);
        expect((await worker.fetch(request('POST'), env)).status).toBe(405);
        const preflight = await worker.fetch(request('OPTIONS'), env);
        expect(preflight.status).toBe(204);
        expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(env.ALLOWED_ORIGIN);
        expect(preflight.headers.get('Access-Control-Allow-Headers')).toBe('Authorization');
        expect(fetcher).not.toHaveBeenCalled();
    });

    it('only calls the fixed trends endpoint, filters results, never sends client auth upstream', async () => {
        const fetcher = vi.fn().mockResolvedValue(Response.json({ data: [{ trend_name: '#test', tweet_count: 9, extra: env.X_BEARER_TOKEN }, {}] }));
        vi.stubGlobal('fetch', fetcher);
        const response = await worker.fetch(request(), env);
        expect(fetcher).toHaveBeenCalledTimes(1);
        const [url, init] = fetcher.mock.calls[0];
        expect(url).toBe('https://api.x.com/2/trends/by/woeid/1?max_trends=10');
        expect(init.redirect).toBe('error');
        expect(init.headers.Authorization).toBe('Bearer ' + env.X_BEARER_TOKEN);
        expect(response.headers.get('Cache-Control')).toBe('no-store');
        expect(await response.json()).toEqual({ data: [{ trend_name: '#test', tweet_count: 9 }] });
    });

    it('suppresses upstream error bodies and has no retry', async () => {
        const fetcher = vi.fn().mockResolvedValue(new Response(env.X_BEARER_TOKEN, { status: 401 }));
        vi.stubGlobal('fetch', fetcher);
        const response = await worker.fetch(request(), env);
        expect(response.status).toBe(502);
        expect(await response.text()).toBe('');
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
});
