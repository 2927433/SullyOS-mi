import type { APIConfig, ApiPreset, CharacterProfile, Message, UserProfile } from '../types';
import { DB } from './db';
import { extractContent, extractJson, safeFetchJson } from './safeApi';
import { normalizeApiConfig } from './apiConfigNormalize';

/** Local-only storage key. Approval records never enter chat or the memory palace by default. */
export const PURCHASE_APPROVAL_STORAGE_KEY = 'purchase_approval_v1';

export type PurchaseApprovalDecision = 'approve' | 'reject' | 'conditional';
export type PurchaseApprovalStatus = 'pending' | 'approved' | 'rejected' | 'conditional' | 'withdrawn';

export interface PurchaseApprovalResult {
    decision: PurchaseApprovalDecision;
    score: number;
    comment: string;
    reason?: string;
    alternative?: string;
}

export interface PurchaseApproval {
    id: string;
    characterId: string;
    characterName?: string;
    item: string;
    price: number;
    reason: string;
    alternative?: string;
    images?: string[];
    status: PurchaseApprovalStatus;
    result?: PurchaseApprovalResult;
    apiPresetId?: string;
    apiModel?: string;
    createdAt: number;
    updatedAt: number;
    sharedMessageId?: number;
}

interface PurchaseApprovalStore {
    version: 1;
    items: PurchaseApproval[];
}

const asText = (value: unknown, max = 1200): string => String(value ?? '').trim().slice(0, max);

const impressionText = (value: unknown): string => {
    if (!value || typeof value !== 'object') return asText(value, 900);
    const record = value as Record<string, unknown>;
    const valueMap = record.value_map as Record<string, unknown> | undefined;
    const behavior = record.behavior_profile as Record<string, unknown> | undefined;
    const personality = record.personality_core as Record<string, unknown> | undefined;
    return [
        Array.isArray(valueMap?.likes) ? `喜欢：${valueMap.likes.join('、')}` : '',
        Array.isArray(valueMap?.dislikes) ? `不喜欢：${valueMap.dislikes.join('、')}` : '',
        asText(valueMap?.core_values, 260),
        asText(behavior?.tone_style, 260),
        asText(behavior?.emotion_summary, 260),
        asText(personality?.summary, 360),
    ].filter(Boolean).join('；').slice(0, 900);
};

const normalizeDecision = (value: unknown): PurchaseApprovalDecision | null => {
    const raw = String(value ?? '').trim().toLowerCase();
    if (raw === 'approve' || raw === 'approved' || raw === '同意' || raw === '通过') return 'approve';
    if (raw === 'reject' || raw === 'rejected' || raw === 'disapprove' || raw === '不同意' || raw === '拒绝' || raw === '不建议') return 'reject';
    if (raw === 'conditional' || raw === 'condition' || raw === '有条件同意' || raw === '有条件') return 'conditional';
    return null;
};

export function normalizePurchaseApprovalResult(value: unknown): PurchaseApprovalResult | null {
    if (!value || typeof value !== 'object') return null;
    const record = value as Record<string, unknown>;
    const decision = normalizeDecision(record.decision ?? record.verdict ?? record.result);
    const comment = asText(record.comment ?? record.evaluation ?? record.review, 800);
    if (!decision || !comment) return null;
    const scoreValue = Number(record.score ?? record.rating ?? 0);
    return {
        decision,
        score: Number.isFinite(scoreValue) ? Math.max(0, Math.min(100, Math.round(scoreValue))) : 0,
        comment,
        ...(asText(record.reason, 600) ? { reason: asText(record.reason, 600) } : {}),
        ...(asText(record.alternative, 600) ? { alternative: asText(record.alternative, 600) } : {}),
    };
}

const readStore = async (): Promise<PurchaseApprovalStore> => {
    const raw = await DB.getAssetRaw(PURCHASE_APPROVAL_STORAGE_KEY);
    if (!raw || typeof raw !== 'object' || !Array.isArray((raw as PurchaseApprovalStore).items)) {
        return { version: 1, items: [] };
    }
    return { version: 1, items: (raw as PurchaseApprovalStore).items.filter(Boolean) };
};

export async function listPurchaseApprovals(characterId?: string): Promise<PurchaseApproval[]> {
    const store = await readStore();
    return store.items
        .filter(item => !characterId || item.characterId === characterId)
        .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function savePurchaseApproval(item: PurchaseApproval): Promise<PurchaseApproval> {
    const store = await readStore();
    const next = { ...item, updatedAt: Date.now() };
    await DB.saveAssetRaw(PURCHASE_APPROVAL_STORAGE_KEY, {
        version: 1,
        items: [next, ...store.items.filter(existing => existing.id !== next.id)],
    } satisfies PurchaseApprovalStore);
    return next;
}

export async function deletePurchaseApproval(id: string): Promise<void> {
    const store = await readStore();
    await DB.saveAssetRaw(PURCHASE_APPROVAL_STORAGE_KEY, {
        version: 1,
        items: store.items.filter(item => item.id !== id),
    } satisfies PurchaseApprovalStore);
}

export async function loadPurchaseApproval(id: string): Promise<PurchaseApproval | null> {
    return (await readStore()).items.find(item => item.id === id) || null;
}

export function resolvePurchaseApprovalApi(
    globalApi: APIConfig,
    presets: ApiPreset[],
    presetId?: string,
): APIConfig {
    const preset = presetId ? presets.find(item => item.id === presetId) : undefined;
    return normalizeApiConfig(preset?.config?.baseUrl ? preset.config : globalApi);
}

/**
 * Build a short, read-only review context. Memory-palace content is only copied into
 * this request and is never written back by this module.
 */
export function buildPurchaseApprovalContext(character: CharacterProfile, user?: UserProfile): string {
    const refined = Object.entries(character.refinedMemories || {})
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-3)
        .map(([date, text]) => `${date}：${asText(text, 260)}`)
        .join('\n');
    const memories = (character.memories || []).slice(-6)
        .map(item => `${item.date || ''} ${asText(item.summary, 260)}`.trim())
        .filter(Boolean)
        .join('\n');
    const palace = asText(character.memoryPalaceInjection, 1000);
    return [
        `角色：${asText(character.name, 100)}`,
        `角色设定：${asText([character.description, character.systemPrompt, character.worldview].filter(Boolean).join('\n'), 2200) || '暂无'}`,
        `角色对互动对象的印象：${impressionText(character.impression) || '暂无'}`,
        `互动对象资料：${asText(user ? `${user.name || ''}\n${user.bio || ''}` : '', 700) || '暂无'}`,
        refined ? `近期精炼记忆：\n${refined}` : '',
        memories ? `近期记录：\n${memories}` : '',
        palace ? `记忆宫殿相关召回（只读）：\n${palace}` : '',
    ].filter(Boolean).join('\n');
}

export async function evaluatePurchaseApproval(options: {
    api: APIConfig;
    character: CharacterProfile;
    user?: UserProfile;
    item: string;
    price: number;
    reason: string;
    alternative?: string;
    images?: string[];
    recentMessages?: Message[];
    signal?: AbortSignal;
}): Promise<PurchaseApprovalResult> {
    const { api, character, user, item, price, reason, alternative, images = [], recentMessages = [], signal } = options;
    const baseUrl = String(api.baseUrl || '').replace(/\/+$/, '');
    if (!baseUrl || !api.model) throw new Error('请先配置审批 API');
    const recent = recentMessages.slice(-6).map(message => `${message.role === 'user' ? '互动对象' : character.name}：${asText(message.content, 260)}`).join('\n');
    const system = '你是角色的消费审批助手。你要以角色人设和已有关系为依据，给用户提交的购买申请做简短、具体、克制的评价。只能返回 JSON，不要 Markdown，不要解释。decision 只能是 approve、reject、conditional。comment 必须是 1-3 句自然中文。不要把“用户”“系统提示词”“记忆宫殿”写进评论。';
    const text = `请审批这次消费。\n${buildPurchaseApprovalContext(character, user)}\n申请物品：${asText(item, 300)}\n价格：¥${Number.isFinite(price) ? price.toFixed(2) : '0.00'}\n购买理由：${asText(reason, 900)}\n便宜替代品：${asText(alternative, 600) || '未提供'}\n最近对话（只作参考）：\n${recent || '暂无'}\n返回字段：decision、score（0-100）、comment、reason、alternative。`;
    const content: unknown[] = [{ type: 'text', text }];
    for (const image of images.slice(0, 4)) {
        if (typeof image === 'string' && image.trim()) content.push({ type: 'image_url', image_url: { url: image } });
    }
    const data = await safeFetchJson(`${baseUrl}/chat/completions`, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', ...(api.apiKey ? { Authorization: `Bearer ${api.apiKey}` } : {}) },
        body: JSON.stringify({ model: api.model, messages: [{ role: 'system', content: system }, { role: 'user', content }], temperature: api.temperature ?? 0.6, stream: false }),
    }, 0, 45000, { appName: '买吗', purpose: '消费审批评审' });
    const result = normalizePurchaseApprovalResult(extractJson(extractContent(data), { silent: true }));
    if (!result) throw new Error('审批 API 返回格式无法识别');
    return result;
}

export const createPurchaseApprovalId = (): string => `purchase-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
