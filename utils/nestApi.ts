import type { ApiPreset, CharacterProfile } from '../types';
import { normalizeApiConfig } from './apiConfigNormalize';
import { bm25Search } from './memoryPalace/bm25';
import { MemoryNodeDB } from './memoryPalace/db';
import { getEnabledPresetTexts } from './promptPresetBridge';
import type { NestKind } from './presetStore';
import { extractContent, safeFetchJson } from './safeApi';

export { openNestPresets, type NestKind } from './presetStore';

const titles = { room: '小小窝', dream: '梦境剧场' };
const key = (kind: NestKind) => 'os_nest_api_' + kind;

export function getNestApiId(kind: NestKind): string {
    try { return localStorage.getItem(key(kind)) || ''; } catch { return ''; }
}

export function setNestApiId(kind: NestKind, id: string) {
    if (id) localStorage.setItem(key(kind), id);
    else localStorage.removeItem(key(kind));
}

// Only a preset ID is stored. A deleted or incomplete preset cannot fall back
// to chat, a character's default API, or the other part of the nest.
function resolveApi(kind: NestKind, presets: ApiPreset[]) {
    const id = getNestApiId(kind);
    const config = id && presets.find(p => p.id === id)?.config;
    if (!config) throw new Error('请在小小窝设置里选择「' + titles[kind] + '」的独立 API 方案');
    const { baseUrl, apiKey, model, temperature } = normalizeApiConfig(config);
    const token = apiKey.replace(/^Bearer(?:\s+|$)/i, '').trim();
    const invalid = new Error('请检查' + titles[kind] + ' API 方案的地址、Key 和模型');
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
    return { endpoint, token, model, temperature, gemini };
}

export function nestApiIssue(kind: NestKind, apiPresets: ApiPreset[]): string {
    try { resolveApi(kind, apiPresets); return ''; }
    catch (e) { return e instanceof Error ? e.message : '请检查独立 API 方案'; }
}

// Local, read-only recall. Do not launch a vector search or reranker in
// addition to the room/dream request, or reuse a previous chat's recall.
export async function nestMemoryContext(char: CharacterProfile, topic: string): Promise<string> {
    if (!char.id || !char.memoryPalaceEnabled) return '';
    const nodes = (await MemoryNodeDB.getByCharId(char.id).catch(() => []))
        .filter(n => n.charId === char.id && !n.groupId && !n.archived && n.embedded && n.content?.trim());
    const hits = bm25Search(topic.trim().slice(-160), nodes, 3).map(hit => hit.node);
    const selected = hits.length ? hits : nodes.sort((a, b) => b.createdAt - a.createdAt).slice(0, 2);
    return selected.map(n => n.content.trim().slice(0, 180)).join('\n');
}

interface NestInput {
    kind: NestKind;
    apiPresets: ApiPreset[];
    char: CharacterProfile;
    messages: { role: string; content: string }[];
    userName?: string;
    temperature?: number;
    maxTokens?: number;
}

export async function requestNest(input: NestInput): Promise<string> {
    const { kind, apiPresets, char, userName, maxTokens } = input;
    if (!char?.id) throw new Error('请先选择角色');
    const api = resolveApi(kind, apiPresets);
    const rules = await getEnabledPresetTexts(kind, char.id);
    const styles = [...new Set(rules.map(text => text.replace(/\{\{\s*(char|user)\s*\}\}/gi, (_, key) =>
        key.toLowerCase() === 'char' ? char.name : userName || '用户')))];
    const messages = styles.length ? [
        { role: 'system', content: titles[kind] + '文风，仅调整表达，保留后文指定的输出格式。\n' + styles.join('\n') },
        ...input.messages,
    ] : input.messages;
    const temperature = input.temperature ?? api.temperature ?? 0.9;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (api.gemini) headers['x-goog-api-key'] = api.token;
    else headers.Authorization = 'Bearer ' + api.token;
    const body = api.gemini ? {
        contents: [{ role: 'user', parts: [{ text: messages.map(m => '[' + m.role + ']\n' + m.content).join('\n\n') }] }],
        generationConfig: { temperature, maxOutputTokens: maxTokens },
    } : { model: api.model, messages, temperature, max_tokens: maxTokens, stream: false };
    const data = await safeFetchJson(api.endpoint, {
        method: 'POST', headers, body: JSON.stringify(body),
    }, 0, 120000, {
        appId: 'room', appName: '小小窝', purpose: kind === 'room' ? '房间互动' : '梦境演出',
        charId: char.id, charName: char.name,
    });
    const choice = api.gemini ? data?.candidates?.[0] : data?.choices?.[0];
    if (choice?.finish_reason === 'length' || choice?.finishReason === 'MAX_TOKENS') {
        throw new Error(titles[kind] + '的回复被截断了');
    }
    const content = api.gemini ? choice?.content?.parts : choice?.message?.content;
    const visible = Array.isArray(content)
        ? content.filter(p => !p?.thought && !/thinking|thought|reasoning/i.test(p?.type))
        : typeof content === 'string' ? content : '';
    const text = extractContent({ choices: [{ message: { content: visible } }] });
    if (!text || choice?.finish_reason === 'content_filter' || choice?.finishReason === 'SAFETY') {
        throw new Error('没有收到' + titles[kind] + '的内容');
    }
    return text;
}
