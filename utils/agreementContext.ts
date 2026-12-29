import type { Agreement } from '../types';
import { getLocalDateKey } from './localDate';

const active = (agreement: Agreement) => agreement.status === 'active' && agreement.progress < 100;

/**
 * 计划 App 的轻量常驻规则。
 *
 * 这段规则即使角色还没有计划也要注入。否则模型只在请求体里看到工具签名，
 * 不知道这是角色自己的生活账本，也就很难在合适的聊天里自然使用它。
 */
export const CHARACTER_PLAN_GUIDE = `\n### 生活与计划\n计划本属于你自己，记录你的生活安排、个人目标和进度。\n你可以在确实有动机时，为自己创建日程或长期计划。计划可以涉及用户，例如准备生日惊喜、纪念日安排或见面准备，但它仍然是你的行动计划，不是用户的任务本。\n- 聊到工作、兴趣、创作、习惯、目标或近期安排时，判断是否值得记录。\n- 用户明确交代的任务、日程和愿望，不要直接当成你的计划。只有当事情成为你自己的行动、目标或安排时，才写入计划本。\n- 已有计划发生真实进展、变更、暂停、恢复或完成时，再更新它。长期计划达到 100% 后归档。\n- 计划必须符合你的角色设定、身份、能力、环境和当前时间。\n- 不要为了展示功能、填满计划本或制造剧情而创建计划。不要每轮复述计划，也不要解释计划工具或系统机制。\n- 没有明确进展时，不要虚构完成情况。\n`;

export interface AgreementContextOptions {
    /** Core chat already has the dedicated daily-schedule block. Keep schedule agreements there to avoid duplicates. */
    includeSchedules?: boolean;
}

const ownActive = (agreements: Agreement[], charId: string, now: Date, options: AgreementContextOptions = {}) => {
    const today = getLocalDateKey(now);
    return agreements
        .filter(agreement => agreement.charId === charId && active(agreement)
            && (options.includeSchedules === false && agreement.kind === 'schedule'
                ? false
                : agreement.kind === 'plan' || !agreement.date || agreement.date === today))
        .sort((a, b) => (a.date || '9999-12-31').localeCompare(b.date || '9999-12-31') || b.updatedAt - a.updatedAt)
        .slice(0, 30);
};

const formatAgreement = (item: Agreement) => {
    const date = item.date ? `；日期：${item.date}${item.plannedTime ? ` ${item.plannedTime}` : ''}` : '';
    const kind = item.kind === 'plan' ? '长期计划' : '日程';
    const latest = item.checkins?.[item.checkins.length - 1];
    // A silent check-in has no matching chat message. Share only its most recent result.
    const activity = latest?.id?.startsWith('checkin-life-') && latest.note
        ? '；' + latest.date + ' 记下：' + latest.note.slice(0, 70) : '';
    return `- ${kind}：${item.title}；进度：${Math.max(0, Math.min(100, item.progress))}%${date}${item.description ? `；说明：${item.description}` : ''}${activity}`;
};

export function renderCharacterAgreements(agreements: Agreement[], charId: string, now = new Date(), options?: AgreementContextOptions): string {
    const today = getLocalDateKey(now);
    const own = ownActive(agreements, charId, now, options);
    if (!own.length) return CHARACTER_PLAN_GUIDE;
    const lines = own.map(formatAgreement);
    return `${CHARACTER_PLAN_GUIDE}\n[你的个人约定本]\n今天是 ${today}。以下是你自己安排的日程与长期计划。你可以在合适时自然推进、打卡、修改或结束，不要每轮复述。\n${lines.join('\n')}\n`;
}

/**
 * 日程块的轻量补充。它复用计划本的同一批数据，不复制或改写 DailySchedule。
 * 只带今天的角色日程，避免把未来安排塞进每一轮聊天。
 */
export function renderCharacterScheduleAgreements(agreements: Agreement[], charId: string, now = new Date()): string {
    const today = getLocalDateKey(now);
    const own = agreements
        .filter(agreement => agreement.charId === charId && active(agreement) && agreement.kind === 'schedule'
            && (!agreement.date || agreement.date === today))
        .sort((a, b) => (a.date || '9999-12-31').localeCompare(b.date || '9999-12-31') || b.updatedAt - a.updatedAt)
        .slice(0, 12);
    if (!own.length) return '';
    const lines = own.map(item => `- ${item.title}${item.plannedTime ? `（${item.plannedTime}）` : ''}${item.description ? `：${item.description}` : ''}`);
    return `\n计划本中的今日安排（与角色日程共享）：\n今天是 ${today}。以下是你为自己安排的事项，按实际情况自然执行或调整，不要把它们当成用户的待办。\n${lines.join('\n')}\n`;
}

export const agreementIsActive = active;
