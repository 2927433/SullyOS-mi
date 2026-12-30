import type { ApiPreset, CharacterProfile, UserProfile } from '../types';
import { requestIndependentJson, resolveIndependentApi } from './independentJson';
import { loadCharacterContextMessages } from './chatContextRange';
import { isChatPreviewMessage } from './chatMessageVisibility';
import { ContextBuilder, type ContextMessage } from './context';
import { getEnabledPresetTexts } from './promptPresetBridge';
import { bm25Search } from './memoryPalace/bm25';
import { MemoryNodeDB } from './memoryPalace/db';
import { getGuideAddress } from './guideAddress';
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

export function guideApiIssue(id: string, presets: ApiPreset[]): string {
    try { resolveIndependentApi(id, presets, '攻略本'); return ''; }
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
    const address = solo && !freshStart ? getGuideAddress(solo.id) : '';
    const instructions = [
        style && '攻略本文风\n' + style,
        '整局固定视角。文中“用户”就是档案中的对方，叙事或台词里不用“用户”、user、char 或 TA 代称。GM 在旁白、题面和行动描述中用“你”指用户，用角色名或第三人称指角色，绝不用“我”代替角色。角色在台词、内心独白、感言和便签中自称“我”，对用户说“你”。不替用户说话或决定心意。',
        address ? '本局角色直接喊用户时只用这个称呼（原样保留，不翻译，不另起昵称）：' + JSON.stringify(address) + '。不必句句点名。'
            : freshStart || !solo ? '按本局公开关系称呼，未相识时只称“你”，不用私下的爱称。'
            : '沿用设定或对话中角色平时对用户的称呼，缺少依据时用“你”。一旦选定就沿用，不在姓名、译名、昵称间切换。',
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
    const api = resolveIndependentApi(input.apiId, input.apiPresets, '攻略本');
    const messages = await gameMessages(input);
    const solo = players.length === 1 ? players[0] : undefined;
    return requestIndependentJson(api, messages, {
        appId: 'guidebook', appName: '攻略本', purpose: '恋爱游戏', charId: solo?.id, charName: solo?.name,
    }, signal);
}
