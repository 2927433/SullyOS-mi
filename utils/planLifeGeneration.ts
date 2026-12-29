import type { ApiPreset } from '../types';
import { ContextBuilder } from './context';
import { safeFetchJson, extractContent } from './safeApi';
import { planLifeApi } from './planLifePreset';
import { parseLocalDateKey } from './localDate';
import { planLifeTask, parsePlanLifeProgress, type PlanLifeDecision, type PlanLifeInput } from './planLifePrompt';

export type { PlanLifeInput, PlanLifeDecision } from './planLifePrompt';

export { isPlanLifePresetValid } from './planLifePreset';

export async function requestPlanLifeProgress(input: PlanLifeInput, preset: ApiPreset): Promise<PlanLifeDecision[]> {
    const api = planLifeApi(preset);
    if (!api) throw new Error('请在计划中选择有效的独立 API 方案');
    if (!parseLocalDateKey(input.date)) return [];
    const task = planLifeTask(input);
    if (!task) return [];

    // The dated task is the sole history. Never re-inject live or future agenda items.
    const { char } = input;
    const entry = { role: 'user', content: task.content };
    const profile = {
        role: 'system',
        content: ['你是' + char.name, char.systemPrompt?.slice(0, 2000), char.worldview?.slice(0, 500)].filter(Boolean).join('\n'),
    };
    const assembled = ContextBuilder.buildWorldbookRequest({
        books: char.mountedWorldbooks || [], charName: char.name, userName: '对方',
        history: [entry],
        render: ({ before, after }, history) => {
            profile.content = [before.slice(0, 700), profile.content, after.slice(0, 700), task.rules].filter(Boolean).join('\n');
            return [profile, ...history];
        },
    });
    // Bound depth-injected worldbook messages too, without truncating the task JSON.
    let remaining = 1200;
    const messages = assembled.flatMap(m => {
        if (m === profile || m === entry) return [m];
        const content = m.content.slice(0, remaining);
        remaining -= content.length;
        return content ? [{ role: m.role, content }] : [];
    });
    const data = await safeFetchJson(api.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + api.apiKey },
        body: JSON.stringify({ model: api.model, messages, temperature: api.temperature, stream: api.stream }),
    }, 0, 60000, { appName: '计划', charId: char.id, charName: char.name, purpose: '自主生活' });
    const result = data?.choices?.[0];
    // A reasoning-only or interrupted response isn't a final decision.
    if (!result?.message?.content || result.finish_reason === 'length') throw new Error('没有收到完整的计划记录');
    return parsePlanLifeProgress(extractContent({ choices: [{ message: { content: result.message.content } }] }), task);
}
