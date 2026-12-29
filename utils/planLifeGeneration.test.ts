import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Agreement, ApiPreset } from '../types';
import { isPlanLifePresetValid, requestPlanLifeReview, type PlanLifeInput } from './planLifeGeneration';
import { parsePlanLifeReview, planLifeTask } from './planLifePrompt';

const preset: ApiPreset = {
    id: 'diary', name: '手帐', config: {
        apiKey: ' Bearer diary-key ', baseUrl: ' https://diary.example/v1/chat/completions/ ', model: ' small ',
        temperature: 0, fishAudioApiKey: 'unrelated-key',
    },
};
const plan: Agreement = {
    id: 'plan-secret', title: '给生日画册上色', charId: 'a', kind: 'plan', status: 'active', progress: 68,
    cover: 'private-photo', createdAt: 1, updatedAt: 2, date: '2027-01-11',
    checkins: [{ id: 'ink', date: '2027-01-02', note: '全部线稿勾完', progress: 68 }],
};
function sample(): PlanLifeInput {
    return {
        char: {
            id: 'a', name: '小满', description: '', avatar: 'avatar-photo', systemPrompt: '业余画手', memories: [],
            dialogueApi: { baseUrl: 'https://chat.example', model: 'expensive', apiKey: 'chat-key' },
            mountedWorldbooks: [{ id: 'book', category: '兴趣', title: '画册', content: '喜欢水彩',
                key: ['画册'], constant: false, position: 4, depth: 1, role: 1 }],
        },
        date: '2027-01-03', time: '21:10', mode: 'schedule', plans: [plan],
        slots: [{ planId: plan.id, startTime: '20:30', activity: '画室作画' }],
    };
}
const update = { planId: 'p1', progress: 81, note: '给封面和扉页上好色了' };

afterEach(() => vi.restoreAllMocks());

describe('小熊手帐 · 自主生活独立请求', () => {
    it('拒绝无效或不完整的方案，不借用角色的正文接口', async () => {
        const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('禁止外部访问'));
        expect(isPlanLifePresetValid(undefined)).toBe(false);
        expect(isPlanLifePresetValid(preset)).toBe(true);
        for (const invalid of [
            { apiKey: ' Bearer ' }, { model: '\u200b ' }, { baseUrl: 'ftp://test.example' },
            { baseUrl: 'https://example.test/?key=x' }, { baseUrl: 'https://name:pass@example.test' },
        ]) {
            const broken = { ...preset, config: { ...preset.config, ...invalid } };
            expect(isPlanLifePresetValid(broken)).toBe(false);
            await expect(requestPlanLifeReview(sample(), broken)).rejects.toThrow('独立');
        }
        expect(fetch).not.toHaveBeenCalled();
    });

    it('只送当前角色的资料和对应已过时段，以一次请求取得绝对进度，不上传照片和其他凭据', async () => {
        const input = sample();
        input.plans.push({ ...plan, id: 'other', charId: 'b', title: '他人计划' },
            { ...plan, id: 'archive', status: 'archived', title: '往事' },
            { ...plan, id: 'future', title: '晚一点的活动' });
        input.slots.push({ planId: 'other', startTime: '15:00', activity: '他人日程' },
            { planId: 'future', startTime: '21:30', activity: '尚未开始' });
        const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
            choices: [{ message: { content: JSON.stringify({ updates: [update] }) } }],
        }));
        const result = await requestPlanLifeReview(input, preset);
        expect(fetch).toHaveBeenCalledTimes(1);
        const [url, opts] = fetch.mock.calls[0];
        expect(url).toBe('https://diary.example/v1/chat/completions');
        expect(opts?.headers).toMatchObject({ Authorization: 'Bearer diary-key' });
        const raw = String(opts?.body);
        const body = JSON.parse(raw);
        expect(body).toMatchObject({ model: 'small', temperature: 0, stream: false });
        expect(body.messages).toContainEqual(expect.objectContaining({ role: 'user', content: expect.stringContaining('喜欢水彩') }));
        for (const detail of ['2027-01-03 21:10', '业余画手', '画室作画', '给生日画册上色', '全部线稿勾完', '68', '2027-01-11']) {
            expect(raw).toContain(detail);
        }
        expect(raw).not.toMatch(/chat-key|diary-key|unrelated-key|photo|plan-secret|他人|往事|晚一点|尚未开始/);
        expect(result).toEqual({ updates: [{ ...update, planId: plan.id }] });
    });

    it('无需日程也能自主生活，流式返回空进展不会打卡', async () => {
        const data = JSON.stringify({ choices: [{ delta: { content: '{"updates":[]}' } }] });
        const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('data: ' + data + '\n\ndata: [DONE]\n\n',
            { headers: { 'Content-Type': 'text/event-stream' } }));
        await expect(requestPlanLifeReview({ ...sample(), mode: 'auto', slots: [] },
            { ...preset, config: { ...preset.config, stream: true } })).resolves.toEqual({ updates: [] });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(JSON.parse(String(fetch.mock.calls[0][1]?.body)).stream).toBe(true);
    });

    it('多项长期计划只请求一次，临时编号按本批次映射，长篇世界书不挤掉计划资料', async () => {
        const input = sample();
        input.char.mountedWorldbooks![0].content = '水彩'.repeat(5000);
        input.plans.push({ ...plan, id: 'second', title: '整理色卡', progress: 10 });
        input.slots.push({ planId: 'second', startTime: '18:15', activity: '整理颜色' });
        const second = { planId: 'p2', progress: 13, note: '分好了红色系' };
        const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
            choices: [{ message: { content: JSON.stringify({ updates: [second, update] }) } }],
        }));
        expect(await requestPlanLifeReview(input, preset)).toEqual({ updates: [
            { ...second, planId: 'second' }, { ...update, planId: plan.id },
        ] });
        expect(fetch).toHaveBeenCalledTimes(1);
        const raw = String(fetch.mock.calls[0][1]?.body);
        expect(raw.length).toBeLessThan(4000);
        expect(raw).toContain('整理色卡');
        expect(raw).toContain('给生日画册上色');
    });

    it('已打卡、已完成、未来时段、单次日程或缺少匹配均不调用', async () => {
        const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('禁止外部访问'));
        const input = sample();
        for (const patch of [
            { plans: [{ ...plan, checkins: [{ id: 'today', date: input.date }] }] },
            { plans: [{ ...plan, progress: 100 }] }, { plans: [{ ...plan, kind: 'schedule' as const }] },
            { slots: [] }, { time: '19:00' }, { time: '25:00' }, { date: '2027-02-31' },
        ]) expect(await requestPlanLifeReview({ ...input, ...patch }, preset)).toEqual({ updates: [] });
        expect(fetch).not.toHaveBeenCalled();
    });

    it('拒绝推理内容和网络失败，不重试、不切换方案', async () => {
        const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({
            choices: [{ message: { reasoning_content: JSON.stringify({ updates: [update] }) } }],
        })).mockRejectedValue(new TypeError('offline'));
        await expect(requestPlanLifeReview(sample(), preset)).rejects.toThrow('完整');
        await expect(requestPlanLifeReview(sample(), preset)).rejects.toThrow('offline');
        expect(fetch).toHaveBeenCalledTimes(2);
    });
});

describe('小熊手帐 · 进展校验', () => {
    const task = planLifeTask(sample())!;
    it('允许提前完成，一批对同项最多记一次，拒绝跨日、未经请求的 ID 及重复成果', () => {
        const done = { ...update, progress: 100 };
        const updates = [
            { ...update, planId: 'p2' }, { ...update, planId: plan.id }, { ...update, date: '2027-01-04' },
            { ...update, charId: 'b' }, { ...update, time: '21:11' },
            { ...update, note: '全部线稿勾完' }, done, update,
        ];
        const reply = JSON.stringify({ updates });
        expect(parsePlanLifeReview('```json\n' + reply + '\n```', task))
            .toEqual({ updates: [{ ...done, planId: plan.id }] });
    });

    it('非法进度、空洞打卡及错误结构不会变成进展', () => {
        const updates = [
            ...[null, '99', 81.5, 67, 68, 101].map(progress => ({ ...update, progress })),
            ...[null, ' ', '\\n\\n', '已完成', '打卡 +10%', '无进展', '今天休息', '明天再画', 'a'.repeat(181)].map(note => ({ ...update, note })),
        ];
        expect(parsePlanLifeReview(JSON.stringify({ updates }), task)).toEqual({ updates: [] });
        expect(parsePlanLifeReview(JSON.stringify({ updates: [update], date: '2027-01-02' }), task)).toEqual({ updates: [] });
        expect(parsePlanLifeReview(JSON.stringify({ updates: [update], charId: 'b' }), task)).toEqual({ updates: [] });
        for (const message of ['{}', '抱歉', '{"updates":123}']) {
            expect(() => parsePlanLifeReview(message, task)).toThrow('有效记录');
        }
    });
});

describe('自主制定计划', () => {
    const goal = {
        title: '练习中文口语', description: '想和朋友自在聊天，每周找两天跟读练习。',
        evidence: '想坚持练习中文口语',
    };
    const proposalInput: PlanLifeInput = {
        ...sample(), mode: 'auto', plans: [],
        creation: { existing: [], recent: [
            '2027-01-03 13:04 对方：TA：帮我减肥吧',
            '2027-01-03 13:08 TA：想坚持练习中文口语。',
            '2027-01-02 记忆：我在准备钢琴考级。',
        ] },
        slots: [{ startTime: '20:10', activity: '在图书馆学中文' }, { startTime: '23:10', activity: '睡前听广播' }],
    };
    const parse = (newPlan: unknown, input: PlanLifeInput = proposalInput) =>
        parsePlanLifeReview(JSON.stringify({ updates: [], newPlan }), planLifeTask(input)!);
    it('允许整本留白，只接受有具体依据的一项，依据本身不落库', () => {
        const task = planLifeTask(proposalInput)!;
        expect(task.rules).toContain('默认不新建');
        expect(task.content).not.toContain('睡前听广播');
        expect(parse(null)).toEqual({ updates: [] });
        expect(parse(goal)).toEqual({ updates: [], newPlan: { title: goal.title, description: goal.description } });
        for (const evidence of ['在图书馆学中文', '业余画手', '我在准备钢琴考级']) {
            expect(parse({ ...goal, evidence }).newPlan).toBeDefined();
        }
    });
    it('拒绝伪造依据、仅对方愿望、未来日程、批量目标、无内容和试图预填进度的提案', () => {
        for (const evidence of ['', '睡前听广播', '虚构的一句话', '帮我减肥吧']) {
            expect(parse({ ...goal, evidence }).newPlan).toBeUndefined();
        }
        for (const patch of [{ progress: 10 }, { charId: 'b' }, { title: '新计划' }, { title: ' ' },
            { title: '字'.repeat(61) }, { description: '' }, { description: '明天再说' }]) {
            expect(parse({ ...goal, ...patch }).newPlan).toBeUndefined();
        }
        expect(parse([goal, goal]).newPlan).toBeUndefined();
    });
    it('仅后台自主推进开启时可新建，未授权时不带额外背景', () => {
        const schedule = { ...sample(), creation: proposalInput.creation };
        const task = planLifeTask(schedule)!;
        expect(task.rules).not.toContain('newPlan');
        expect(task.content).not.toContain('想坚持练习中文口语');
        expect(parse({ ...goal, evidence: '业余画手' }, schedule).newPlan).toBeUndefined();
        expect(parse({ ...goal, evidence: '业余画手' }, { ...sample(), mode: 'auto' }).newPlan).toBeUndefined();
    });
});
