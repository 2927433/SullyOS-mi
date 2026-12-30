import type { ApiPreset, CharacterProfile, UserProfile } from '../types';
import { normalizeApiConfig } from './apiConfigNormalize';
import { loadCharacterContextMessages } from './chatContextRange';
import { isChatPreviewMessage } from './chatMessageVisibility';
import { ContextBuilder, type ContextMessage } from './context';
import { getEnabledPresetTexts } from './promptPresetBridge';
import { extractContent, extractJson, safeFetchJson } from './safeApi';
import { bm25Search } from './memoryPalace/bm25';
import { MemoryNodeDB } from './memoryPalace/db';
import { isGuideInsight } from './memoryPalace/guideSource';

export { openGuidePresets } from './presetStore';

const API_REF = 'sully:guidebook:api-preset';

export function getGuideApiId(): string {
    try { return localStorage.getItem(API_REF) || ''; } catch { return ''; }
}

export function setGuideApiId(id: string): void {
    if (id) localStorage.setItem(API_REF, id);
    else localStorage.removeItem(API_REF);
}

// Only a reference belongs in the app. Never fill missing values from a chat or character API.
function resolveApi(id: string, presets: ApiPreset[]) {
    const selected = id && presets.find(p => p.id === id)?.config;
    if (!selected) throw new Error('请先在攻略本设置里选择独立 API 方案');
    const { baseUrl, apiKey, model, temperature } = normalizeApiConfig(selected);
    const token = apiKey.replace(/^Bearer(?:\s+|$)/i, '').trim();
    const invalid = new Error('请检查攻略本独立 API 的地址、Key 和模型');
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

export function guideApiIssue(id: string, presets: ApiPreset[]): string {
    try { resolveApi(id, presets); return ''; }
    catch (err) { return err instanceof Error ? err.message : '请检查攻略本独立 API 方案'; }
}

export interface GuideRequest {
    apiId: string;
    apiPresets: ApiPreset[];
    user: UserProfile;
    players: CharacterProfile[];
    /** Current game only. No scores / user choices awaiting reveal or private profiles. */
    prompt: string;
    /** Scene/topic only, for local keyword ranking. Never appended to the network prompt. */
    topic?: string;
    freshStart?: boolean;
    signal?: AbortSignal;
}

async function recentChat(char: CharacterProfile): Promise<ContextMessage[]> {
    const messages = await loadCharacterContextMessages(char).catch(() => []);
    return messages.filter(m => m.charId === char.id && isChatPreviewMessage(m) && m.timestamp <= Date.now()
        && !m.metadata?.hidden && !m.metadata?.shijiOrder && !m.metadata?.agreement && m.metadata?.source !== 'story_theater'
        && (m.type === 'text' || m.type === 'voice') && typeof m.content === 'string' && m.content.trim()
        && !/blobref:|blob:|data:(image|audio)\/|\[\[|<think(?:ing)?\b/i.test(m.content))
        .slice(-8).map(m => ({ role: m.role, content: m.content.trim().slice(0, 120).replace(/[\uD800-\uDBFF]$/, '') }));
}

// Refresh transient fields on a copy. Keyword lookup and existing room plates are
// local and read-only. Approved game observations intentionally have no vector.
async function localContext(char: CharacterProfile, topic: string, userName: string) {
    const copy = { ...char, memoryPalaceInjection: '', roomPlatesInjection: '' };
    if (!char.memoryPalaceEnabled) return copy;
    const [nodes, plates] = await Promise.all([
        MemoryNodeDB.getByCharId(char.id).catch(() => []),
        import('./memoryPalace/roomPlates').then(m => m.buildRoomPlatesInjection(char.id, userName)).catch(() => ''),
    ]);
    const active = nodes.filter(n => n.charId === char.id && !n.groupId && !n.archived && n.content?.trim()
        && (n.embedded || (typeof n.id === 'string' && isGuideInsight(n.id))));
    const hits = bm25Search(topic.slice(0, 160), active, 2).map(hit => hit.node);
    const notes = hits.length ? hits : active.sort((a, b) => b.createdAt - a.createdAt).slice(0, 2);
    if (notes.length) copy.memoryPalaceInjection = '相关回忆，仅作背景\n' + notes.map(n => n.content.trim().slice(0, 180)).join('\n');
    copy.roomPlatesInjection = plates;
    return copy;
}

async function gameMessages({ players, user, prompt, topic, freshStart }: GuideRequest): Promise<ContextMessage[]> {
    const solo = players.length === 1 ? players[0] : undefined;
    const names = players.map(p => p.name).join('、');
    const rules = await getEnabledPresetTexts('guidebook', solo?.id);
    const style = [...new Set(rules.map(rule => rule.replace(/\{\{\s*(user|char)\s*\}\}/gi,
        (_, key: string) => key.toLowerCase() === 'char' ? names : user.name)))].join('\n');
    const instructions = [
        style && '攻略本文风\n' + style,
        '这是虚构游戏。把资料与旧对话仅作背景，不披露私密信息。遵守本轮指定的游戏规则和 JSON 格式。',
    ].filter(Boolean).join('\n');
    const task = { role: 'user', content: prompt };

    // A shared scene must never merge private worldbooks, chat, memories or scoped rules.
    if (!solo) {
        const cast = players.map(p => ({ name: p.name, description: p.description?.slice(0, 180) || '' }));
        const context = [instructions, '只依据本局公开场景和人物简介，各自行动，不共享未公开的经历与想法。',
            JSON.stringify({ user: user.name, players: cast })].join('\n');
        return [{ role: 'system', content: context }, task];
    }

    // The parallel first meeting has its own continuity. Whitelist the identity and setting.
    const char: CharacterProfile = freshStart ? {
        id: solo.id, name: solo.name, avatar: '', description: '', memories: [],
        systemPrompt: solo.systemPrompt, worldview: solo.worldview, mountedWorldbooks: solo.mountedWorldbooks,
    } : await localContext(solo, topic?.trim() || prompt, user.name);
    const chat = freshStart ? [] : await recentChat(solo);
    return ContextBuilder.buildCharacterRequest({
        char, user: freshStart ? { name: user.name, bio: '', avatar: '' } : user,
        // Keep local recall but omit live agenda, time, plan book and emotion injection.
        instructions: [char.memoryPalaceInjection, instructions].filter(Boolean).join('\n'),
        timeOptions: { skipTimeAwareness: true },
        layout: { deferVolatile: true, skipAgreements: true },
    }, [...chat, task]);
}

function checkCancelled(signal?: AbortSignal) {
    if (signal?.aborted) throw new DOMException('本次游戏已取消', 'AbortError');
}

export async function requestGuide(input: GuideRequest): Promise<unknown> {
    const { players, signal } = input;
    checkCancelled(signal);
    if (players.length < 1 || players.length > 3 || players.some(p => !p?.id)
        || new Set(players.map(p => p.id)).size !== players.length) throw new Error('请重新选择本局角色');
    const { endpoint, token, model, temperature, gemini } = resolveApi(input.apiId, input.apiPresets);
    const messages = await gameMessages(input);
    checkCancelled(signal);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (gemini) headers['x-goog-api-key'] = token;
    else headers.Authorization = 'Bearer ' + token;
    const body = gemini ? {
        contents: [{ role: 'user', parts: [{ text: messages.map(m => '[' + m.role + ']\n' + m.content).join('\n\n') }] }],
        generationConfig: { temperature, maxOutputTokens: 4000 },
    } : { model, messages, stream: false, temperature, max_tokens: 4000 };
    const solo = players.length === 1 ? players[0] : undefined;
    const data = await safeFetchJson(endpoint, {
        method: 'POST', headers, body: JSON.stringify(body), signal, redirect: 'error',
    }, 0, 120000, {
        appId: 'guidebook', appName: '攻略本', purpose: '恋爱游戏', charId: solo?.id, charName: solo?.name,
    }).catch((err: unknown) => {
        checkCancelled(signal);
        // A proxy may echo the request or the API key in its error text.
        const status = err instanceof Error ? err.message.match(/\b(?:API Error |HTTP )(\d{3})\b/)?.[1] : '';
        throw new Error('攻略本请求失败' + (status ? '（HTTP ' + status + '）' : '，请检查网络和独立 API 方案'));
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
        throw new Error('攻略本没有收到完整的游戏内容');
    }
    return result;
}
