import type { Agreement, CharacterProfile } from '../types';
import { DB } from './db';
import { getLocalDateKey } from './localDate';
import { nowInTimeZone, resolveCharTimeZone } from './timezone';

export interface AgreementToolResult {
    ok: boolean;
    message: string;
    agreement?: Agreement;
    agreements?: Agreement[];
}

export const buildAgreementTools = () => [{
    type: 'function' as const,
    function: {
        name: 'create_agreement',
        description: '创建你自己的日程或长期个人计划。它与用户的个人日程分开，保存到你的约定本。只有在确实想安排自己的事情时调用。',
        parameters: { type: 'object', properties: {
            title: { type: 'string', description: '安排标题' },
            description: { type: 'string', description: '可选的计划说明' },
            kind: { type: 'string', enum: ['schedule', 'plan'], description: 'schedule=日程，plan=长期计划' },
            date: { type: 'string', description: '可选日期 YYYY-MM-DD' },
            planned_time: { type: 'string', description: '可选时间 HH:mm' },
        }, required: ['title', 'kind'] },
    },
}, {
    type: 'function' as const,
    function: {
        name: 'update_agreement',
        description: '修改你自己的约定本条目。用 list_agreements 先找到 agreement_id。',
        parameters: { type: 'object', properties: {
            agreement_id: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' },
            date: { type: 'string' }, planned_time: { type: 'string' }, progress: { type: 'number', description: '0 到 100 的整数' },
            status: { type: 'string', enum: ['active', 'completed', 'archived'] },
        }, required: ['agreement_id'] },
    },
}, {
    type: 'function' as const,
    function: {
        name: 'checkin_agreement',
        description: '给自己的长期计划打卡并推进进度。进度达到 100 时自动完结归档。',
        parameters: { type: 'object', properties: {
            agreement_id: { type: 'string' }, progress: { type: 'number', description: '新的总进度，0 到 100' }, note: { type: 'string' },
        }, required: ['agreement_id', 'progress'] },
    },
}, {
    type: 'function' as const,
    function: {
        name: 'delete_agreement',
        description: '删除自己的约定本条目。只有用户明确要求删除，或你确认这条安排不再需要时调用。',
        parameters: { type: 'object', properties: { agreement_id: { type: 'string' } }, required: ['agreement_id'] },
    },
}, {
    type: 'function' as const,
    function: {
        name: 'list_agreements',
        description: '查看你自己的约定本，包含进行中的日程和长期计划。',
        parameters: { type: 'object', properties: { include_archived: { type: 'boolean' } } },
    },
}];

const clampProgress = (value: unknown) => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

const findOwn = async (charId: string, id: string) => (await DB.getAgreementsByCharId(charId)).find(item => item.id === id);

export async function executeAgreementTool(name: string, args: Record<string, unknown>, char: CharacterProfile): Promise<AgreementToolResult> {
    const now = Date.now();
    if (name === 'create_agreement') {
        const title = String(args.title || '').trim();
        if (!title) return { ok: false, message: '标题不能为空。' };
        const progress = 0;
        const agreement: Agreement = {
            id: `agreement-${crypto.randomUUID()}`, charId: char.id, title,
            description: String(args.description || '').trim() || undefined,
            kind: args.kind === 'plan' ? 'plan' : 'schedule', date: String(args.date || '').trim() || undefined,
            plannedTime: String(args.planned_time || '').trim() || undefined, progress,
            status: 'active', checkins: [], createdAt: now, updatedAt: now,
        };
        await DB.saveAgreement(agreement);
        window.dispatchEvent(new CustomEvent('sully:agreements-changed', { detail: { charId: char.id } }));
        return { ok: true, message: `已创建「${title}」。`, agreement };
    }
    if (name === 'list_agreements') {
        const all = (await DB.getAgreementsByCharId(char.id)).filter(item => args.include_archived || item.status !== 'archived');
        return { ok: true, message: all.length ? all.map(item => `${item.id}｜${item.title}｜${item.kind === 'plan' ? '长期计划' : '日程'}｜${item.progress}%｜${item.status}`).join('\n') : '你的约定本目前是空的。', agreements: all };
    }
    const id = String(args.agreement_id || '').trim();
    const current = await findOwn(char.id, id);
    if (!current) return { ok: false, message: '没有找到这条属于你的约定。请先用 list_agreements 查看当前条目。' };
    if (name === 'delete_agreement') {
        await DB.deleteAgreement(current.id);
        window.dispatchEvent(new CustomEvent('sully:agreements-changed', { detail: { charId: char.id } }));
        return { ok: true, message: `已删除「${current.title}」。` };
    }
    let next: Agreement = { ...current, updatedAt: now };
    if (name === 'checkin_agreement') {
        next.progress = clampProgress(args.progress);
        const date = getLocalDateKey(nowInTimeZone(resolveCharTimeZone(char), new Date(now)));
        next.checkins = [...(current.checkins || []), { id: `checkin-${crypto.randomUUID()}`, date, note: String(args.note || '').trim() || undefined, progress: next.progress }];
        if (next.progress >= 100) { next.progress = 100; next.status = 'archived'; next.completedAt = now; }
    } else if (name === 'update_agreement') {
        if (typeof args.title === 'string' && args.title.trim()) next.title = args.title.trim();
        if (typeof args.description === 'string') next.description = args.description.trim() || undefined;
        if (typeof args.date === 'string') next.date = args.date.trim() || undefined;
        if (typeof args.planned_time === 'string') next.plannedTime = args.planned_time.trim() || undefined;
        if (args.progress !== undefined) next.progress = clampProgress(args.progress);
        if (args.status === 'active' || args.status === 'completed' || args.status === 'archived') next.status = args.status;
        // Resuming a plan that was auto-archived at 100% makes room for new progress.
        if (next.status === 'active' && next.progress >= 100) next.progress = 99;
        if (next.progress >= 100) { next.progress = 100; next.status = 'archived'; next.completedAt = now; }
        if (next.status === 'completed' && !next.completedAt) next.completedAt = now;
        if (next.status === 'active') next.completedAt = undefined;
    } else return { ok: false, message: `未知约定工具 ${name}。` };
    await DB.saveAgreement(next);
    window.dispatchEvent(new CustomEvent('sully:agreements-changed', { detail: { charId: char.id } }));
    return { ok: true, message: `已更新「${next.title}」，当前进度 ${next.progress}%。`, agreement: next };
}
