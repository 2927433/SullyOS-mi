// Standalone, optional Cloudflare Worker. Never expose X_BEARER_TOKEN to the client.
const X_TRENDS = 'https://api.x.com/2/trends/by/woeid/1?max_trends=10';

function trustedOrigin(value) {
    if (typeof value !== 'string') return false;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && value === url.origin && !value.includes('*');
    } catch {
        return false;
    }
}

function authorized(request, passphrase) {
    if (typeof passphrase !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(passphrase)) return false;
    const encoder = new TextEncoder();
    const supplied = encoder.encode(request.headers.get('Authorization') || '');
    const expected = encoder.encode('Bearer ' + passphrase);
    return supplied.byteLength === expected.byteLength && crypto.subtle.timingSafeEqual(supplied, expected);
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin');
        const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
        const empty = status => new Response(null, { status, headers });
        if (!trustedOrigin(env.ALLOWED_ORIGIN) || env.ALLOWED_ORIGIN !== origin) return empty(403);
        headers['Access-Control-Allow-Origin'] = origin;
        const url = new URL(request.url);
        if (url.protocol !== 'https:' || url.pathname !== '/' || url.search) return empty(404);
        if (request.method === 'OPTIONS') {
            headers['Access-Control-Allow-Methods'] = 'GET';
            headers['Access-Control-Allow-Headers'] = 'Authorization';
            return empty(204);
        }
        if (request.method !== 'GET') return empty(405);
        if (!env.X_BEARER_TOKEN || env.X_BEARER_TOKEN === env.PRESS_ACCESS_KEY || !authorized(request, env.PRESS_ACCESS_KEY)) return empty(403);
        try {
            const response = await fetch(X_TRENDS, {
                headers: { Authorization: 'Bearer ' + env.X_BEARER_TOKEN, Accept: 'application/json' },
                redirect: 'error', signal: AbortSignal.timeout(10000),
            });
            if (!response.ok) return empty(response.status === 429 ? 429 : 502);
            const payload = await response.json();
            if (!Array.isArray(payload?.data)) return empty(502);
            const data = payload.data.slice(0, 10).flatMap(row => {
                if (typeof row?.trend_name !== 'string' || !row.trend_name.trim()) return [];
                const item = { trend_name: row.trend_name.trim().slice(0, 150) };
                if (Number.isSafeInteger(row.tweet_count) && row.tweet_count >= 0) item.tweet_count = row.tweet_count;
                return [item];
            });
            return Response.json({ data }, { headers });
        } catch {
            return empty(502);
        }
    },
};
