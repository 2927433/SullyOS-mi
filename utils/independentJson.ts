import type { ApiPreset } from '../types';
import { normalizeApiConfig } from './apiConfigNormalize';
import type { ApiCallMeta } from './apiCallLog';
import { extractContent, extractJson, safeFetchJson } from './safeApi';

// Only a reference belongs in the app. Never fill missing values from a chat or character API.
export function resolveIndependentApi(id: string, presets: ApiPreset[], app: string) {
    const selected = id && presets.find(p => p.id === id)?.config;
    if (!selected) throw new Error('请先在' + app + '设置里选择独立 API 方案');
    const { baseUrl, apiKey, model, temperature } = normalizeApiConfig(selected);
    const token = apiKey.replace(/^Bearer(?:\s+|$)/i, '').trim();
    const invalid = new Error('请检查' + app + '独立 API 的地址、Key 和模型');
    let url: URL;
    try { url = new URL(baseUrl); } catch { throw invalid; }
    if (!token || !model || !/^https?:$/.test(url.protocol) || url.username || url.password || /[?#]/.test(baseUrl)) {
        throw invalid;
    }
    const gemini = url.hostname === 'generativelanguage.googleapis.com'
        && !/\/openai(?:\/|$)|\/chat\/completions/i.test(url.pathname);
    const version = url.pathname.match(/^\/(v1(?:alpha|beta)?)(?:\/|$)/)?.[1] || 'v1beta';
    const endpoint = gemini
        ? url.origin + '/' + version + '/models/' + encodeURIComponent(model.replace(/^models\//, '')) + ':generateContent'
        : url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '') + '/chat/completions';
    return { endpoint, token, model, temperature: temperature ?? 0.9, gemini };
}

export async function requestIndependentJson(
    api: ReturnType<typeof resolveIndependentApi>, messages: {role: string; content: unknown}[],
    meta: ApiCallMeta, signal?: AbortSignal,
): Promise<unknown> {
    const checkCancelled = (s?: AbortSignal) => { if (s?.aborted) throw new DOMException('请求已取消', 'AbortError'); };
    checkCancelled(signal);
    const { endpoint, token, model, temperature, gemini } = api;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (gemini) headers['x-goog-api-key'] = token;
    else headers.Authorization = 'Bearer ' + token;
    const body = gemini ? {
        contents: [{ role: 'user', parts: [{ text: messages.map(m => '[' + m.role + ']\n' + m.content).join('\n\n') }] }],
        generationConfig: { temperature, maxOutputTokens: 4000 },
    } : { model, messages, stream: false, temperature, max_tokens: 4000 };
    const data = await safeFetchJson(endpoint, {
        method: 'POST', headers, body: JSON.stringify(body), signal, redirect: 'error',
    }, 0, 120000, meta).catch((err: unknown) => {
        checkCancelled(signal);
        // A proxy may echo the request or the API key in its error text.
        const status = err instanceof Error ? err.message.match(/\b(?:API Error |HTTP )(\d{3})\b/)?.[1] : '';
        throw new Error(meta.appName + '请求失败' + (status ? '（HTTP ' + status + '）' : '，请检查网络和独立 API 方案'));
    });
    checkCancelled(signal);
    const choice = gemini ? data?.candidates?.[0] : data?.choices?.[0];
    const content: unknown = gemini ? choice?.content?.parts : choice?.message?.content;
    const visible = Array.isArray(content)
        ? content.filter(part => !part?.thought && !/thinking|thought|reasoning/i.test(part?.type))
        : typeof content === 'string' ? content : '';
    const text = extractContent({ choices: [{ message: { content: visible } }] });
    const result: unknown = extractJson(text, { allowTruncated: false, silent: true });
    if (!result || typeof result !== 'object' || ['length', 'content_filter'].includes(choice?.finish_reason)
        || ['MAX_TOKENS', 'SAFETY'].includes(choice?.finishReason)) {
        throw new Error(meta.appName + '没有收到完整的内容');
    }
    return result;
}
