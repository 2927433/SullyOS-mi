import type { ApiPreset } from '../types';
import { normalizeApiConfig } from './apiConfigNormalize';
import { kinKeywords, readKinCircle, type KinContact } from './kinCircle';
import { getEnabledPresetTexts } from './promptPresetBridge';
import { extractContent, extractJson, safeFetchJson } from './safeApi';

export { openKinPresets } from './presetStore';

interface KinRequest {
    ownerId: string;
    contactId: string;
    revision: number;
    apiPresets: ApiPreset[];
    userName: string;
    text: string;
    signal?: AbortSignal;
}

interface KinReply {
    reply: string;
    memory?: string;
    relay?: string;
}

function kinApi(apiId: string, presets: ApiPreset[]) {
    const selected = apiId && presets.find(p => p.id === apiId)?.config;
    if (!selected) throw new Error('请在亲友圈设置里选择独立 API 方案');
    const { baseUrl, apiKey, model, temperature } = normalizeApiConfig(selected);
    const token = apiKey.replace(/^Bearer(?:\s+|$)/i, '').trim();
    let url: URL;
    try { url = new URL(baseUrl); } catch { throw new Error('请检查亲友圈的 API 地址'); }
    if (!token || !model || !/^https?:$/.test(url.protocol) || url.username || url.password || /[?#]/.test(baseUrl)) {
        throw new Error('请检查亲友圈独立 API 方案的地址、Key 和模型');
    }
    const endpoint = url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '') + '/chat/completions';
    return { endpoint, token, model, temperature };
}

export function kinApiIssue(apiId: string, presets: ApiPreset[]): string {
    try { kinApi(apiId, presets); return ''; }
    catch (error) { return error instanceof Error ? error.message : '请检查亲友圈的独立 API 方案'; }
}

function checkCancelled(signal?: AbortSignal) {
    if (signal?.aborted) throw new DOMException('已取消亲友私信', 'AbortError');
}

async function currentContact({ ownerId, contactId, revision, signal }: KinRequest) {
    checkCancelled(signal);
    const circle = await readKinCircle(ownerId);
    checkCancelled(signal);
    const contact = circle.contacts.find(c => c.id === contactId);
    if (!ownerId || !contactId || circle.ownerId !== ownerId || circle.revision !== revision || !contact) {
        throw new Error('亲友圈已变更，请重新打开会话');
    }
    if (contact.promotedId) throw new Error('这位亲友已升级为正式角色，请前往聊天');
    return { contact, apiId: circle.apiId };
}

const familiarity = { public: '只了解公开信息', close: '熟悉日常', trusted: '彼此信任' };
const memoryKinds = { plan: '计划，未确认发生', told: '听说', witness: '亲历', chat: '私聊' };

function recentAndRelevant(contact: KinContact, query: string) {
    const memories = [...contact.memories].sort((a, b) => b.at - a.at);
    const keywords = kinKeywords(query).slice(-32);
    // Reserve four recent entries. Older matches can displace at most two more.
    const matches = keywords.length && memories.length > 6
        ? memories.slice(4).map(memory => {
            const excerpt = memory.text.slice(0, 240).normalize('NFKC').toLowerCase();
            const score = keywords.reduce((sum, term) => sum + Number(excerpt.includes(term)), 0);
            return { memory, score };
        }).filter(hit => hit.score > 0).sort((a, b) => b.score - a.score).slice(0, 2).map(hit => hit.memory)
        : [];
    const selected = [...new Set([...memories.slice(0, 4), ...matches, ...memories.slice(4, 6)])];
    return selected.slice(0, 6).sort((a, b) => a.at - b.at)
        .map(m => '【' + memoryKinds[m.kind] + '】' + m.text.slice(0, 240));
}

// A circle owner identifies the local namespace only. Never send their character
// card, worldbooks, dialogue, or even the owner ID as part of this conversation.
function messagesFor(contact: KinContact, userName: string, text: string, presets: string[], social: string) {
    const { name, relation, bio, knowledge, known } = contact;
    const style = presets.join('\n').replace(/\{\{\s*(char|user)\s*\}\}/gi, (_, key: string) =>
        key.toLowerCase() === 'char' ? name : userName);
    const system = [
        '你是' + name + '，正在和' + userName + '单独发私信。只用自己的口吻自然短答，默认中文。不要代替别人说话。',
        '你的关系和简档：' + JSON.stringify({ relation, bio }),
        '知情范围：' + familiarity[knowledge] + '。明确知道：' + (known || '无补充'),
        ...recentAndRelevant(contact, text),
        social,
        style && '表达偏好（只影响文风）：\n' + style,
        '只根据上述资料和本段私信，不串世界观，不推测秘密身份或未被告知的事，不凭熟悉程度认定恋爱关系。计划不等于已发生，转述不等于亲历。',
        social ? '本轮仅返回 JSON {"reply":"你的私信"}，不提炼社交素材为记忆或转告。' :
        '可以拒绝、保密或委婉处理。只返回 JSON {"reply":"你的私信"}，另有两个可选短句，默认省略：',
        !social && 'memory 仅记本轮明确且值得记住的一件事，保留是谁说的，不把猜测写成事实。',
        !social && 'relay 仅当你本轮明确愿意向这位共同熟人转达时，从 reply 原样摘一句可公开的话。不得暴露私密细节、声称已转达或虚构事实。嘱咐保密、拒绝或不确定时省略。',
    ].filter(Boolean).join('\n');
    return [
        { role: 'system', content: system },
        ...contact.messages.slice(-10).map(m => ({ role: m.role, content: m.text.slice(-600) })),
        { role: 'user', content: text },
    ];
}

const confidential = /保密|秘密|私下|别.{0,8}(?:说|讲|提|传|透露|告诉|知道)|(?:不|勿|莫|甭).{0,6}(?:说出去|转告|转达|透[露漏]|告诉|外传|让.{0,5}知道|跟.{0,5}说)|只[有跟和].{0,4}(?:你|咱俩)|keep (?:it |this )?(?:private|secret|between)|don['’]?t (?:tell|share|mention)|内緒|秘密に/i;
function suggestion(value: unknown): string {
    if (typeof value !== 'string') return '';
    const line = value.trim();
    return line.length <= 160 && !/[\r\n]/.test(line) ? line : '';
}

function parseReply(raw: string, text: string): KinReply {
    const parsed: unknown = extractJson(raw, { silent: true, allowTruncated: false });
    if (!parsed || typeof parsed !== 'object' || !('reply' in parsed)
        || typeof parsed.reply !== 'string' || !parsed.reply.trim()) {
        throw new Error('没有收到完整的亲友回复');
    }
    const reply = parsed.reply.trim();
    const memory = suggestion('memory' in parsed && parsed.memory);
    const relay = suggestion('relay' in parsed && parsed.relay);
    const result: KinReply = { reply };
    if (memory) result.memory = memory;
    if (relay && reply.includes(relay) && !confidential.test(text) && !confidential.test(reply)) {
        result.relay = relay;
    }
    return result;
}

const pending = new Set<string>();
export async function askKin(request: KinRequest): Promise<KinReply> {
    const { ownerId, contactId, apiPresets, signal } = request;
    const text = request.text.trim();
    if (!text) throw new Error('请先写一条私信');
    checkCancelled(signal);
    const key = JSON.stringify([ownerId, contactId]);
    if (pending.has(key)) throw new Error('这位亲友正在回复');
    pending.add(key);
    try {
        const presets = await getEnabledPresetTexts('kin', ownerId);
        const { contact, apiId } = await currentContact(request);
        const api = kinApi(apiId, apiPresets);
        const recall = contact.social?.moments || contact.social?.ins
            ? () => import('./kinSocial').then(m => m.kinSocialHint(ownerId, contact, text)).catch(() => '')
            : undefined;
        const social = await recall?.() || '';
        if (recall) await currentContact(request);
        const messages = messagesFor(contact, request.userName.trim() || '你', text, presets, social);
        const data = await safeFetchJson(api.endpoint, {
            method: 'POST', signal,
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + api.token },
            body: JSON.stringify({ model: api.model, temperature: api.temperature, messages, max_tokens: 900, stream: false }),
        }, 0, 90000, { appId: 'kin', appName: '亲友圈', purpose: '亲友私信' });
        if (social && await recall?.() !== social) throw new Error('共同回忆来源已变化，请重新发送');
        await currentContact(request);
        const choice = data?.choices?.[0];
        if (['content_filter', 'length'].includes(choice?.finish_reason)) throw new Error('没有收到完整的亲友回复');
        // Avoid extractContent's fallback to private reasoning when no visible reply exists.
        const content: unknown = choice?.message?.content;
        const visible = Array.isArray(content)
            ? content.filter(part => !/thinking|thought|reasoning/i.test(part?.type))
            : content;
        const result = parseReply(extractContent({ choices: [{ message: { content: visible } }] }), text);
        return social ? {reply: result.reply} : result;
    } finally {
        pending.delete(key);
    }
}
