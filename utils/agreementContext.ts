import type { Agreement } from '../types';
import { getLocalDateKey } from './localDate';

const active = (agreement: Agreement) => agreement.status === 'active' && agreement.progress < 100;

export function renderCharacterAgreements(agreements: Agreement[], charId: string, now = new Date()): string {
    const today = getLocalDateKey(now);
    const own = agreements
        .filter(agreement => agreement.charId === charId && active(agreement)
            // 当前私聊只带今天的角色日程，避免把几个月后的安排塞进每一轮。
            // 长期计划始终保留，直到完成或归档。
            && (agreement.kind === 'plan' || !agreement.date || agreement.date === today))
        .sort((a, b) => (a.date || '9999-12-31').localeCompare(b.date || '9999-12-31') || b.updatedAt - a.updatedAt)
        .slice(0, 30);
    if (!own.length) return '';
    const lines = own.map(item => {
        const date = item.date ? `；日期：${item.date}${item.plannedTime ? ` ${item.plannedTime}` : ''}` : '';
        const kind = item.kind === 'plan' ? '长期计划' : '日程';
        return `- ${kind}：${item.title}；进度：${Math.max(0, Math.min(100, item.progress))}%${date}${item.description ? `；说明：${item.description}` : ''}`;
    });
    return `\n[你的个人约定本]\n今天是 ${today}。以下是你自己安排的日程与长期计划，它们属于你的生活，不是用户的任务。你可以在合适时自然推进、打卡、修改或结束，不要每轮复述，也不要虚构完成情况。\n${lines.join('\n')}\n`;
}

export const agreementIsActive = active;
