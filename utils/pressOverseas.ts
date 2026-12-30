import { fetchPressDirect } from './pressRequestPrivacy';

export type OverseasQuery =
    | { site: 'x'; endpoint: string; passphrase: string }
    | { site: 'instagram'; accountId: string; tag: string; token: string };

export interface OverseasItem {
    title: string;
    url: string;
    count?: number;
}

class QueryError extends Error {}

function record(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

async function readRows(url: URL, token: string, signal: AbortSignal): Promise<Record<string, unknown>[]> {
    const response = await fetchPressDirect(new Request(url, {
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
        credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer', signal,
    }));
    if (response.status === 429) throw new QueryError('平台暂时限流，请稍后再试。');
    if (response.status === 401 || response.status === 403) throw new QueryError('授权未通过，请检查凭据和权限。');
    if (!response.ok) throw new QueryError('查询未成功，请检查服务配置、账号权限和可用额度。');
    const { data } = record(await response.json());
    if (!Array.isArray(data)) throw new QueryError('平台返回的格式无法识别。');
    return data.slice(0, 10).map(record);
}

async function xTrends(query: Extract<OverseasQuery, { site: 'x' }>, signal: AbortSignal): Promise<OverseasItem[]> {
    const address = query.endpoint.trim();
    let endpoint: URL;
    try { endpoint = new URL(address); }
    catch { throw new QueryError('请填写自建服务的 HTTPS 地址。'); }
    if (endpoint.protocol !== 'https:' || ![endpoint.origin, endpoint.origin + '/'].includes(address)) {
        throw new QueryError('请只填写自建服务的 HTTPS 域名，不要附带路径、口令或参数。');
    }
    const passphrase = query.passphrase.trim();
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(passphrase)) throw new QueryError('请输入自建服务的 32–128 位专用口令。');
    const rows = await readRows(endpoint, passphrase, signal);
    return rows.flatMap(({ trend_name, tweet_count }) => {
        if (typeof trend_name !== 'string' || !trend_name.trim()) return [];
        const title = trend_name.trim().slice(0, 150);
        const count = typeof tweet_count === 'number' && Number.isSafeInteger(tweet_count) && tweet_count >= 0 ? tweet_count : undefined;
        return [{ title, count, url: 'https://x.com/search?q=' + encodeURIComponent(title) }];
    });
}

async function instagramTop(query: Extract<OverseasQuery, { site: 'instagram' }>, signal: AbortSignal): Promise<OverseasItem[]> {
    const accountId = query.accountId.trim();
    const tag = query.tag.trim().replace(/^#/, '');
    const token = query.token.trim();
    if (!/^\d{1,30}$/.test(accountId)) throw new QueryError('请填写专业账号的数字 ID。');
    if (!/^[\p{L}\p{N}\p{M}_]{1,100}$/u.test(tag)) throw new QueryError('请填写一个话题标签，不含空格或表情。');
    if (!/^[!-~]{1,4096}$/.test(token)) throw new QueryError('请填写有效的 Meta 访问令牌。');
    const base = 'https://graph.facebook.com/v24.0/';
    const search = new URL('ig_hashtag_search', base);
    search.search = new URLSearchParams({ user_id: accountId, q: tag }).toString();
    const [first] = await readRows(search, token, signal);
    if (!first) return [];
    if (typeof first.id !== 'string' || !/^\d{1,30}$/.test(first.id)) throw new QueryError('未识别到该话题的 ID。');
    const top = new URL(first.id + '/top_media', base);
    top.search = new URLSearchParams({ user_id: accountId, fields: 'caption,permalink', limit: '10' }).toString();
    const rows = await readRows(top, token, signal);
    return rows.flatMap(({ permalink, caption }) => {
        if (typeof permalink !== 'string' || !/^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[a-zA-Z0-9_-]+\/?(?:[?#].*)?$/.test(permalink)) return [];
        const title = typeof caption === 'string' && caption.trim() ? caption.trim().slice(0, 240) : '#' + tag;
        return [{ title, url: permalink.split(/[?#]/)[0] }];
    });
}

export async function queryPressOverseas(query: OverseasQuery, signal: AbortSignal): Promise<OverseasItem[]> {
    try {
        return await (query.site === 'x' ? xTrends(query, signal) : instagramTop(query, signal));
    } catch (error) {
        if (error instanceof QueryError) throw error;
        // 不转发服务器返回的原文或浏览器异常，避免泄漏服务地址、令牌和账号。
        throw new Error(signal.aborted ? '查询已中止或超时。' : '暂时无法读取，请检查网络和服务配置。');
    }
}
