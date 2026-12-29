// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Agreement, CharacterProfile, ScheduleSlot } from '../types';
import { DB } from './db';
import { executeAgreementTool } from './agreementTools';
import { renderCharacterAgreements } from './agreementContext';
import { getPlanLifePreferences, planLifeLedger, savePlanLifePreferences } from './planLife';
import { syncPlanLife } from './planLifeRuntime';

const char = {
    id: 'ink', name: '青禾', systemPrompt: '画家', scheduleFeatureEnabled: true,
    customTimezoneEnabled: true, customTimezone: 'America/New_York',
    dialogueApi: { apiKey: 'chat-key', baseUrl: 'https://chat.test', model: 'chat-model' },
} as CharacterProfile;
const other = { ...char, id: 'other' };
const plan: Agreement = { id: 'sketch', charId: char.id, title: '街景速写', kind: 'plan', progress: 15,
    status: 'active', createdAt: 1, updatedAt: 1, cover: 'private-photo', checkins: [] };
const preset = { id: 'life', name: '手帐', config: { apiKey: 'life-key', baseUrl: 'https://diary.test/v1', model: 'diary' } };
const enable = (mode: 'schedule' | 'auto' | 'chat') => savePlanLifePreferences(char.id, { mode, presetId: 'life' });
const run = () => syncPlanLife([char, other]);
const read = () => DB.getAgreementById(plan.id, char.id);
const schedule = async (slots: ScheduleSlot[]) => DB.saveDailySchedule({
    id: 'ink_2026-12-29', charId: char.id, date: '2026-12-29', slots, generatedAt: Date.parse('2026-12-29T13:00Z'),
});
const respond = (progress = 47, note = '完成了街角书店的线稿') => Response.json({
    choices: [{ message: { content: JSON.stringify({ updates: progress ? [{ planId: 'p1', progress, note }] : [] }) } }],
});
const changes: string[] = [];
const changed = (event: Event) => changes.push((event as CustomEvent).detail.charId);
beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-30T02:00Z')); // 29th, 21:00 in New York
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => respond());
    localStorage.clear();
    localStorage.setItem('os_api_presets', JSON.stringify([preset]));
    changes.length = 0;
    window.addEventListener('sully:agreements-changed', changed);
    await DB.saveCharacter(char);
    await DB.saveCharacter(other);
    await DB.saveAgreement(plan);
    await DB.saveAgreement({ ...plan, id: 'b', charId: 'other', title: '别人的安排' });
    await DB.saveAgreement({ ...plan, id: 's', kind: 'schedule', title: '一次性待办' });
});
afterEach(async () => {
    window.removeEventListener('sully:agreements-changed', changed);
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const row of await DB.getAllAgreements()) await DB.deleteAgreement(row.id);
    await DB.deleteDailySchedule(char.id, '2026-12-29');
    await DB.deleteAsset(planLifeLedger(char.id));
    localStorage.clear();
});

it('defaults to chat, skips deleted presets, disabled schedules and empty notebooks without spending', async () => {
    expect(getPlanLifePreferences(char.id).mode).toBe('chat');
    await run();
    enable('auto');
    expect(getPlanLifePreferences(other.id).mode).toBe('chat');
    localStorage.setItem('os_api_presets', '[]');
    await run();
    localStorage.setItem('os_api_presets', JSON.stringify([preset]));
    enable('schedule');
    await run();
    await schedule([{ startTime: '14:00', activity: plan.title }]);
    await DB.saveCharacter({ ...char, scheduleFeatureEnabled: false });
    await run();
    enable('auto');
    await DB.deleteAgreement(plan.id);
    await run();
    expect(fetch).not.toHaveBeenCalled();
    expect(await DB.getAsset(planLifeLedger(char.id))).toBeNull();
});

it('reviews all due links together after the final activity and leaves unrelated plans and future activities alone', async () => {
    await DB.saveAgreement({ ...plan, id: 'unrelated', title: '自己学做菜' });
    await schedule([
        { startTime: '15:00', activity: '街景速写' },
        { startTime: '20:45', activity: '画画', planId: plan.id },
        { startTime: '22:00', activity: '睡前阅读' },
    ]);
    enable('schedule');
    await run();
    expect(fetch).not.toHaveBeenCalled();
    vi.setSystemTime(new Date('2026-12-30T02:15Z'));
    await Promise.all([run(), run()]);
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, req] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://diary.test/v1/chat/completions');
    expect(String(req!.body)).toContain('20:45');
    expect(String(req!.body)).not.toMatch(/自己学做菜|别人的安排|一次性待办|睡前阅读|private-photo|chat-model/);
    expect(await read()).toMatchObject({ progress: 47, checkins: [{ date: '2026-12-29', progress: 47, note: '完成了街角书店的线稿' }] });
    expect(changes).toEqual([char.id]);
    expect(renderCharacterAgreements(await DB.getAllAgreements(), char.id)).toContain('完成了街角书店的线稿');
});

it('auto waits until 21:00 in the character timezone, can rest, and settings changes do not reset the budget', async () => {
    vi.setSystemTime(new Date('2026-12-30T01:59Z'));
    enable('auto');
    await run();
    expect(fetch).not.toHaveBeenCalled();
    vi.setSystemTime(new Date('2026-12-30T02:00Z'));
    vi.mocked(fetch).mockResolvedValueOnce(respond(0));
    await run();
    enable('chat');
    enable('auto');
    await run();
    vi.setSystemTime(new Date('2026-12-30T06:00Z'));
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await read()).toEqual(plan);
    expect(changes).toEqual([]);
});

it('only catches up the previous local day after opt-in, charges once and archives a finished plan on its actual date', async () => {
    vi.setSystemTime(new Date('2026-12-28T18:00Z'));
    enable('auto');
    vi.setSystemTime(new Date('2026-12-30T06:10Z'));
    vi.mocked(fetch).mockResolvedValueOnce(respond(100, '最后一张完成，装订好了'));
    await run();
    expect(await read()).toMatchObject({ status: 'archived', progress: 100, checkins: [{ date: '2026-12-29', progress: 100 }],
        completedAt: Date.parse('2026-12-30T04:59:59Z') });
    await DB.saveAgreement({ ...plan, id: 'new' });
    vi.setSystemTime(new Date('2026-12-31T02:30Z'));
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
});

it('skips earlier slots and chat check-ins on the same day', async () => {
    await schedule([{ startTime: '14:30', activity: plan.title }]);
    enable('schedule');
    await DB.saveAgreement({ ...plan, createdAt: Date.now(), updatedAt: Date.now() });
    await run();
    await executeAgreementTool('checkin_agreement', { agreement_id: plan.id, progress: 33, note: '刚勾完轮廓' }, char);
    enable('auto');
    await run();
    expect(fetch).not.toHaveBeenCalled();
    expect((await read())?.progress).toBe(33);
});

it.each(['delete', 'edit', 'chat', 'preset', 'disable', 'owner'])('ignores stale responses after %s', async action => {
    enable('auto');
    vi.mocked(fetch).mockImplementationOnce(async () => {
        if (action === 'delete') await DB.deleteAgreement(plan.id);
        if (action === 'edit') await DB.saveAgreement({ ...plan, title: '新标题', updatedAt: Date.now() });
        if (action === 'chat') await executeAgreementTool('checkin_agreement', { agreement_id: plan.id, progress: 60, note: '已经画完两张' }, char);
        if (action === 'preset') localStorage.setItem('os_api_presets', '[]');
        if (action === 'disable') enable('chat');
        if (action === 'owner') await DB.deleteCharacter(char.id);
        return respond();
    });
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
    const row = await read();
    if (action === 'delete') expect(row).toBeNull();
    else if (action === 'edit') expect(row?.title).toBe('新标题');
    else expect(row?.progress).toBe(action === 'chat' ? 60 : 15);
    expect(changes).toEqual(action === 'chat' ? [char.id] : []);
});

it('does not retry an ambiguous network failure, including after midnight', async () => {
    enable('auto');
    vi.mocked(fetch).mockRejectedValue(new Error('offline'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await run();
    await run();
    vi.setSystemTime(new Date('2026-12-30T06:00Z'));
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await read())?.checkins).toEqual([]);
});

const allowGoals = () => savePlanLifePreferences(char.id, { mode: 'auto', presetId: 'life', allowCreate: true });
const goal = {
    title: '练习水彩配色', description: '想把画里的暮色画得更自然，每周试画两组黄昏的色卡。',
    evidence: '想认真练习水彩配色',
};
const withGoal = (newPlan: unknown, advance = false) => Response.json({ choices: [{ message: {
    content: JSON.stringify({ updates: advance ? [{ planId: 'p1', progress: 52, note: '画完了桥边的线稿' }] : [], newPlan }),
} }] });
const ownPlans = async () => (await DB.getAgreementsByCharId(char.id)).filter(p => p.kind === 'plan');
const giveMotivation = () => DB.saveCharacter({ ...char, systemPrompt: '我一直想认真练习水彩配色。' });

it('an empty book needs an explicit opt-in, then can start a personal goal without a chat message or a check-in', async () => {
    await giveMotivation();
    await DB.deleteAgreement(plan.id);
    const send = vi.spyOn(DB, 'saveMessage');
    enable('auto');
    await run();
    expect(fetch).not.toHaveBeenCalled();
    allowGoals();
    vi.mocked(fetch).mockResolvedValueOnce(withGoal(goal));
    await Promise.all([run(), run()]);
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
    const created = await ownPlans();
    expect(created).toEqual([{
        id: expect.stringMatching(/^agreement-/), title: goal.title, description: goal.description, kind: 'plan',
        charId: char.id, progress: 0, status: 'active', checkins: [], createdAt: Date.now(), updatedAt: Date.now(),
    }]);
    expect(renderCharacterAgreements(created, char.id)).toContain(goal.title);
    expect(changes).toEqual([char.id]);
});

it('one paid request and one local refresh handle both a check-in and a new goal, using only permitted excerpts', async () => {
    allowGoals();
    vi.spyOn(DB, 'getRecentMessagesWithCount').mockResolvedValue({
        totalCount: 1, messages: [{ id: 51, charId: char.id, type: 'text', role: 'assistant',
            content: '我想认真练习水彩配色，每周都画几张。', timestamp: Date.now() - 1000 }],
    });
    vi.mocked(fetch).mockResolvedValueOnce(withGoal(goal, true));
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://diary.test/v1/chat/completions');
    expect(String(options!.body)).toContain('TA：我想认真练习水彩配色');
    expect(String(options!.body)).not.toMatch(/chat-key|别人的安排|private-photo/);
    expect(await ownPlans()).toEqual(expect.arrayContaining([
        expect.objectContaining({ title: goal.title, progress: 0 }),
        expect.objectContaining({ id: plan.id, progress: 52 }),
    ]));
    expect(changes).toEqual([char.id]);
});

it('leaves an empty book empty when the character has no goal, even on repeated wakes', async () => {
    allowGoals();
    await DB.deleteAgreement(plan.id);
    vi.mocked(fetch).mockResolvedValueOnce(withGoal(null));
    await run();
    enable('auto');
    allowGoals();
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await ownPlans()).toEqual([]);
    expect(changes).toEqual([]);
});

it('cannot enable a second paid review by switching goal creation on after today’s review', async () => {
    enable('auto');
    vi.mocked(fetch).mockResolvedValueOnce(withGoal(goal));
    await giveMotivation();
    const chat = vi.spyOn(DB, 'getRecentMessagesWithCount');
    await run();
    allowGoals();
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(chat).not.toHaveBeenCalled();
    expect(String(vi.mocked(fetch).mock.calls[0][1]!.body)).not.toContain('newPlan');
    expect(await ownPlans()).toEqual([plan]);
});

it.each(['archive', 'chat', 'other', 'checked'])('checks recently archived, checked and concurrently added goals only for this character · %s', async source => {
    allowGoals();
    await giveMotivation();
    const row: Agreement = { ...plan, id: 'duplicate', title: '每日练习水彩配色！', status: 'archived' };
    if (source === 'archive') await DB.saveAgreement(row);
    if (source === 'checked') await DB.saveAgreement({ ...row, status: 'active', checkins: [{ id: 'x', date: '2026-12-29' }] });
    if (source === 'other') await DB.saveAgreement({ ...row, charId: other.id });
    vi.mocked(fetch).mockImplementationOnce(async () => {
        if (source === 'chat') await DB.saveAgreement({ ...row, status: 'active' });
        return withGoal(goal, true);
    });
    await run();
    const plans = await ownPlans();
    expect(plans).toHaveLength(2);
    expect(plans.some(p => p.title === goal.title)).toBe(source === 'other');
    expect((await read())?.progress).toBe(52);
    expect(String(vi.mocked(fetch).mock.calls[0][1]!.body).includes(row.title)).toBe(source === 'archive' || source === 'checked');
});

it.each(['disabled', 'deleted', 'preset'])('does not add a goal after authorisation or owner changed · %s', async action => {
    allowGoals();
    await giveMotivation();
    vi.mocked(fetch).mockImplementationOnce(async () => {
        if (action === 'disabled') enable('auto');
        if (action === 'deleted') await DB.deleteCharacter(char.id);
        if (action === 'preset') localStorage.setItem('os_api_presets', '[]');
        return withGoal(goal);
    });
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await ownPlans()).toEqual([plan]);
    expect(changes).toEqual([]);
});

it('respects the opt-in date at the character’s midnight and can catch up the next morning', async () => {
    await giveMotivation();
    await DB.deleteAgreement(plan.id);
    enable('auto');
    vi.setSystemTime(new Date('2026-12-30T05:10Z'));
    allowGoals();
    await run();
    expect(fetch).not.toHaveBeenCalled();
    vi.setSystemTime(new Date('2026-12-31T05:10Z'));
    vi.mocked(fetch).mockResolvedValueOnce(withGoal(goal));
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await ownPlans())[0].createdAt).toBe(Date.parse('2026-12-31T04:59:59Z'));
});
