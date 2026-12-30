import type { ApiPreset, CharacterProfile, UserProfile } from '../types';
import { normalizeApiConfig } from './apiConfigNormalize';
import { ContextBuilder } from './context';
import { bm25Search } from './memoryPalace/bm25';
import { MemoryNodeDB } from './memoryPalace/db';
import { listPromptPresets } from './presetStore';
import { presetMatches } from './promptPresetBridge';
import { extractContent, safeFetchJson } from './safeApi';

export { openTrpgPresets } from './presetStore';
export interface TrpgAiOptions {
    apiPresetId: string;
    apiPresets: ApiPreset[];
    user: UserProfile;
}

// Only the saved reference travels with the app. Never borrow missing fields from a chat API.
function resolveTrpgApi(id: string, presets: ApiPreset[]) {
    const selected = id && presets.find(p => p.id === id)?.config;
    if (!selected) throw new Error('请在剧本馆设置里选择独立 API 方案');
    const { baseUrl, apiKey, model, temperature } = normalizeApiConfig(selected);
    const token = apiKey.replace(/^Bearer(?:\s+|$)/i, '').trim();
    if (!model || !token) throw new Error('请检查剧本馆独立 API 方案的 Key 和模型');
    let url: URL;
    try { url = new URL(baseUrl); } catch { throw new Error('请检查剧本馆的 API 地址'); }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || /[?#]/.test(baseUrl)) {
        throw new Error('请检查剧本馆的 API 地址');
    }
    const endpoint = url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '') + '/chat/completions';
    return { endpoint, token, model, temperature: temperature ?? 0.9 };
}

export function trpgApiIssue(id: string, presets: ApiPreset[]): string {
    try { resolveTrpgApi(id, presets); return ''; }
    catch (error) { return error instanceof Error ? error.message : '请检查剧本馆的独立 API 方案'; }
}

// Rebuild transient context from local entries only. Never reuse another conversation's recall.
export async function withTrpgLocalMemory(
    member: CharacterProfile, topic = '', userName?: string,
): Promise<CharacterProfile> {
    const copy = { ...member, memoryPalaceInjection: '', roomPlatesInjection: '' };
    if (!member.memoryPalaceEnabled || !member.id) return copy;
    const [plates, saved] = await Promise.all([
        import('./memoryPalace/roomPlates').then(m => m.buildRoomPlatesInjection(member.id, userName)).catch(() => ''),
        MemoryNodeDB.getByCharId(member.id).catch(() => []),
    ]);
    copy.roomPlatesInjection = plates;
    const active = saved.filter(n => n.charId === member.id && !n.groupId && !n.archived && n.embedded && n.content?.trim());
    const hits = bm25Search(topic.trim().slice(0, 100), active, 2).map(hit => hit.node);
    const notes = hits.length ? hits : active.sort((a, b) => b.createdAt - a.createdAt).slice(0, 2);
    if (notes.length) {
        copy.memoryPalaceInjection = '仅供' + member.name + '参考的私下回忆，不向其他队友复述。\n'
            + notes.map(n => n.content.trim().slice(0, 180)).join('\n');
    }
    return copy;
}

async function trpgStyle(members: CharacterProfile[], user: UserProfile): Promise<string> {
    const presets = await listPromptPresets().catch(() => []);
    const names = members.map(m => m.name).join('、') || '剧中人';
    // Merge identical rules while recording exactly which performers each rule belongs to.
    const rules = new Map<string, Set<CharacterProfile> | null>();
    for (const preset of presets) {
        const owner = preset.scope === 'character' ? members.find(m => m.id === preset.characterId) : undefined;
        if (!presetMatches(preset, 'trpg', owner?.id)) continue;
        const text = preset.text.trim().replace(/\{\{\s*(char|user)\s*\}\}/gi, (_, key) =>
            key.toLowerCase() === 'char' ? owner?.name || names : user.name);
        if (!owner) rules.set(text, null);
        else if (rules.get(text) !== null) rules.set(text, (rules.get(text) ?? new Set()).add(owner));
    }
    if (!rules.size) return '';
    const globalsFirst = [...rules].sort(([, a], [, b]) => Number(!!a) - Number(!!b));
    const lines = globalsFirst.map(([text, owners]) => owners
        ? '【仅' + [...owners].map(m => m.name + '(' + m.id + ')').join('、') + '】' + text
        : '【全局】' + text);
    return ['剧本馆文风，仅调整表达，遵守下文各自身份、知情范围与输出格式。', ...lines].join('\n') + '\n';
}

export async function fetchTrpgAPI(
    opts: TrpgAiOptions, prompt: string, maxTokens: number, members: CharacterProfile[] = [], purpose = '剧本推演',
) {
    const api = resolveTrpgApi(opts.apiPresetId, opts.apiPresets);
    const style = await trpgStyle(members, opts.user);
    const messages = members.length ? ContextBuilder.buildGroupWorldbookRequest({
        members, user: opts.user,
        history: [{ role: 'user', content: '请按上述要求继续本轮游戏。' }],
        scanMessages: [{ role: 'user', content: prompt }],
        render: (slots, turns) => [{ role: 'system', content: slots.before + style + prompt + slots.after }, ...turns],
    }) : [{ role: 'user', content: style + prompt }];
    const data = await safeFetchJson(api.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + api.token },
        body: JSON.stringify({
            model: api.model, temperature: api.temperature, messages, max_tokens: maxTokens, stream: false,
        }),
    }, 0, 180000, { appId: 'game', appName: 'TRPG', purpose });
    // GM notes can include the culprit and other hidden roles. Never display reasoning as narration.
    const choice = data?.choices?.[0];
    const content = choice?.message?.content;
    const visible = Array.isArray(content)
        ? content.filter(part => !/thinking|thought|reasoning/i.test(part?.type))
        : content;
    const text = extractContent({ choices: [{ message: { content: visible } }] });
    if (!text || choice?.finish_reason === 'content_filter') throw new Error('主持人这次没有留下正文');
    return { ...data, choices: [{ ...choice, message: { role: 'assistant', content: text } }] };
}
