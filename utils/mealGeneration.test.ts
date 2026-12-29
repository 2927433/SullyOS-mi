import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiPreset, CharacterProfile, UserProfile } from '../types';
import { DB } from './db';
import { buildMealBackground, generateMealImage, generateMeals, resolveMealApi } from './mealGeneration';
import { isMealTimeValid, mealMessages, parseMealProposal } from './mealPrompt';
import { getMealPreferences, mealClock, type MealInput } from './meals';
import { defaultNaiState } from './nai';
import * as nai from './naiService';
import * as api from './safeApi';

const preset: ApiPreset = {
    id: 'food', name: '吃咩专用', config: {
        baseUrl: ' https://meals.example/v1/chat/completions/ ', apiKey: ' Bearer meal-key ', model: ' food-model ',
        temperature: 0, fishAudioApiKey: 'unrelated-key',
    },
};

function sample(id: string): MealInput {
    const char: CharacterProfile = {
        id, name: '小安', avatar: '', description: '', systemPrompt: '平日爱做饭，花生过敏', memories: [],
        customTimezoneEnabled: true, customTimezone: 'Asia/Tokyo',
        dialogueApi: { baseUrl: 'https://chat.example', model: 'expensive', apiKey: 'chat-key' },
    };
    return {
        char, user: { name: '小满', bio: '不太能吃辣' } as UserProfile,
        ...mealClock(char), previous: [], userSummary: '对方当地 2026-11-28 12:03 饮食记录：09:00 早餐 油条',
        prefs: { ...getMealPreferences(id), visible: true, share: true, care: true, images: true },
    };
}

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('吃咩的独立调用', () => {
    it('只读取明确选择的方案，不混入其他凭据，失效时直接停止', () => {
        expect(resolveMealApi([preset], 'food')).toEqual({
            baseUrl: 'https://meals.example/v1', apiKey: 'meal-key', model: 'food-model', stream: false, temperature: 0,
        });
        expect(() => resolveMealApi([preset], '')).toThrow('独立');
        expect(() => resolveMealApi([preset], 'deleted')).toThrow('独立');
        for (const field of ['baseUrl', 'model', 'apiKey']) {
            expect(() => resolveMealApi([{ ...preset, config: { ...preset.config, [field]: ' ' } }], 'food')).toThrow();
        }
    });

    it('按角色当地时间读取私聊、世界书、记忆、日程、计划，只用一次独立请求', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-28T03:03:00Z'));
        const input = sample('meal-full');
        const { char, date, time } = input;
        expect(time).toBe('12:03');
        char.scheduleFeatureEnabled = true;
        char.memoryPalaceEnabled = true;
        char.memoryPalaceInjection = '宫殿里的蛋挞';
        char.mountedWorldbooks = [{ id: 'tea', category: '偏好', title: '茶', content: '只喝冷泡茶',
            key: ['乌龙'], constant: false, position: 4, depth: 1, role: 1 }];
        char.activeMemoryMonths = ['2026-11'];
        char.memories = [
            { id: 'm1', date: '2026-11-20', summary: '喜欢米粉' },
            { id: 'm2', date: '2026-10-01', summary: '未激活的月份' },
        ];
        const charId = char.id;
        const timestamp = Date.now() - 30000;
        await DB.saveMessage({ charId, timestamp, role: 'assistant', type: 'text', content: '泡了乌龙' });
        await DB.saveMessage({ charId, timestamp, role: 'assistant', type: 'text', content: '别人群里吃的', groupId: 'unrelated' });
        await DB.saveDailySchedule({ id: charId + '_' + date, charId, date, generatedAt: timestamp,
            slots: [{ startTime: '12:00', activity: '在食堂排队' }] });
        await DB.saveAgreement({ id: 'learn', charId, title: '学做面包', kind: 'plan', progress: 40, status: 'active', createdAt: timestamp, updatedAt: timestamp });
        input.previous = [
            { id: '1', date, time: '08:25', kind: '早餐', food: '牛角包', charId },
            { id: '2', date, time: '09:00', kind: '早餐', food: '隔壁早餐', charId: 'other' },
            { id: '3', date, time: '17:00', kind: '晚餐', food: '未来菜单', charId },
        ];
        const raw = { meals: [
            { time: '12:00', kind: '午餐', food: '番茄面', shareText: '终于排到了', imagePrompt: 'bowl of noodles' },
            { time: '18:00', kind: '晚餐', food: '烤肉' },
            { date: '2026-11-29', time: '09:00', kind: '早餐', food: '明天早饭' },
        ] };
        const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({
            choices: [{ message: { content: JSON.stringify(raw) } }],
        }));
        const result = await generateMeals(input, resolveMealApi([preset], 'food'));
        expect(fetch).toHaveBeenCalledTimes(1);
        const [url, request = {}] = fetch.mock.calls[0];
        expect(url).toBe('https://meals.example/v1/chat/completions');
        expect(request.headers).toMatchObject({ Authorization: 'Bearer meal-key' });
        const body = JSON.parse(String(request.body));
        expect(body.model).toBe('food-model');
        expect(body.messages).toEqual(expect.arrayContaining([
            expect.objectContaining({ role: 'assistant', content: expect.stringContaining('泡了乌龙') }),
            expect.objectContaining({ role: 'user', content: expect.stringContaining('只喝冷泡茶') }),
        ]));
        for (const item of ['花生过敏', '宫殿里的蛋挞', '喜欢米粉', '食堂排队', '学做面包', '牛角包', '油条', 'careText', 'shareText', 'imagePrompt']) {
            expect(request.body).toContain(item);
        }
        expect(String(request.body)).not.toMatch(/未激活的月份|隔壁早餐|别人群里吃的|未来菜单|chat-key/);
        expect(result.meals).toEqual([raw.meals[0]]);
        const oneMinuteLater = { ...input, userSummary: input.userSummary.replace('12:03', '12:04'), time: '12:04' };
        expect(await buildMealBackground(input)).toEqual(await buildMealBackground(oneMinuteLater));
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('凌晨补记上一个角色当地日，只读当天可见对话和日程，隔离今日背景与互动', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-31T15:02:00Z'));
        const date = '2026-12-31';
        const input: MealInput = { ...sample('meal-history'), date, time: '23:59', historical: true };
        const { char } = input;
        const charId = char.id;
        const yesterday = Date.parse('2026-12-31T14:59:59.900Z');
        expect(mealClock(char)).toEqual({ date: '2027-01-01', time: '00:02' });
        char.scheduleFeatureEnabled = true;
        char.memoryPalaceEnabled = true;
        char.roomPlatesInjection = '今天变化的门牌';
        char.memoryPalaceInjection = '今天的记忆宫殿';
        char.mountedWorldbooks = [{ id: 'tea', category: '偏好', title: '茶', content: '只喝冷泡茶',
            key: ['乌龙'], constant: false, position: 4, depth: 1, role: 1 }];
        char.activeMemoryMonths = ['2026-12', '2027-01'];
        char.memories = [
            { id: 'one', date, summary: '喜欢米粉' },
            { id: 'two', date: '2027-01-01', summary: '将来的早餐' },
        ];
        char.refinedMemories = { '2026-11': '不吃葱', '2027-01': '将来的月度小结' };
        await DB.saveMessage({ charId, timestamp: yesterday, role: 'assistant', type: 'text', content: '喝了乌龙' });
        await DB.saveMessage({ charId, timestamp: yesterday, role: 'user', type: 'meal_card', content: '分享的鸡蛋' });
        await DB.saveMessage({ charId, timestamp: yesterday - 86400000, role: 'assistant', type: 'text', content: '前天吃面' });
        for (let i = 0; i < 62; i++) {
            await DB.saveMessage({ charId, timestamp: yesterday + 100 + i, role: 'assistant', type: 'text', content: '跨年后喝茶' });
        }
        await DB.saveDailySchedule({ id: charId + '_' + date, charId, date, generatedAt: yesterday,
            slots: [{ startTime: '12:00', activity: '在食堂排队' }] });
        await DB.saveDailySchedule({ id: charId + '_2027-01-01', charId, date: '2027-01-01', generatedAt: Date.now(),
            slots: [{ startTime: '12:00', activity: '新年宴会' }] });
        await DB.saveAgreement({ id: 'new-plan', charId, title: '新年计划', kind: 'plan', progress: 40, status: 'active',
            createdAt: Date.now(), updatedAt: Date.now() });
        input.previous = [
            { id: '1', date, time: '08:30', kind: '早餐', food: '牛角包', charId },
            { id: '2', date, time: '09:00', kind: '早餐', food: '隔壁早餐', charId: 'other' },
            { id: '3', date: '2027-01-01', time: '00:00', kind: '夜宵', food: '跨年夜宵', charId },
        ];
        const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({
            choices: [{ message: { content: JSON.stringify({
                careText: '怎么还不睡？',
                meals: [
                    { date, time: '12:00', kind: '午餐', food: '番茄面', shareText: '排到了', imagePrompt: 'noodles' },
                    { date: '2027-01-01', time: '08:00', kind: '早餐', food: '明天的面' },
                ],
            }) } }],
        }));
        const proposal = await generateMeals(input, resolveMealApi([preset], 'food'));
        expect(fetch).toHaveBeenCalledTimes(1);
        const [url, request] = fetch.mock.calls[0];
        expect(url).toBe('https://meals.example/v1/chat/completions');
        const body = String(request?.body);
        expect(JSON.parse(body).messages.at(-1).content).toContain(date + ' 00:00 至 23:59');
        for (const item of ['花生过敏', '喜欢米粉', '不吃葱', '喝了乌龙', '只喝冷泡茶', '食堂排队', '牛角包']) {
            expect(body).toContain(item);
        }
        expect(body).not.toMatch(/新年|跨年|门牌|宫殿|将来|分享的鸡蛋|前天吃面|油条|隔壁早餐|careText|shareText|imagePrompt/);
        expect(proposal).toStrictEqual({ meals: [{ time: '12:00', kind: '午餐', food: '番茄面', note: undefined }] });

        char.contextLimit = 10;
        expect(await buildMealBackground(input)).not.toMatch(/喝了乌龙|只喝冷泡茶/);
    });

    it('独立服务失败后不重试，也不转到聊天模型', async () => {
        const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(
            { error: { message: 'unavailable' } }, { status: 503 },
        ));
        await expect(generateMeals(sample('meal-failed'), resolveMealApi([preset], 'food'))).rejects.toThrow();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch.mock.calls[0][0]).toBe('https://meals.example/v1/chat/completions');
    });

    it('不暴露未授权记录和关闭的宫殿，云端复用背景时取真正执行时的时刻', async () => {
        const input = sample('meal-closed');
        input.char.memoryPalaceInjection = '已经关闭的宫殿';
        input.char.mountedWorldbooks = [{ id: 'large', category: '世界', title: '城市', content: '街巷'.repeat(9000) }];
        Object.assign(input.prefs, { visible: false, share: false });
        const background = await buildMealBackground(input);
        expect(background.length).toBeLessThanOrEqual(12000);
        expect(background).not.toMatch(/油条|已经关闭的宫殿|careText|shareText|imagePrompt/);
        const messages = mealMessages(background + '\n已吃饺子', '2026-11-29', '06:15');
        expect(messages.at(-1)?.content).toContain('2026-11-29 06:15');
        expect(messages.at(-2)?.content).toContain('已吃饺子');
    });

    it('角色可选择水果、甜品、轻食，仍然不能提前记录', () => {
        const meals = [
            { kind: '水果', food: '西瓜', time: '09:20' }, { kind: '甜品', food: '水果捞', time: '10:02' },
            { kind: '轻食', food: '鸡蛋沙拉', time: '11:30' },
        ];
        expect(mealMessages('', '2026-11-29', '11:30').at(-2)?.content).toContain('水果|甜品|轻食');
        expect(parseMealProposal(JSON.stringify({ meals }), '11:30').meals).toMatchObject(meals);
        expect(parseMealProposal(JSON.stringify({ meals }), '09:10').meals).toEqual([]);
        expect(isMealTimeValid('未知' as never, '09:00', '09:01')).toBe(false);
    });

    it('只接收合法的已发生餐次，允许什么都没吃，也允许仅发一句关心', () => {
        expect(isMealTimeValid('夜宵', '05:59', '05:59')).toBe(true);
        expect(isMealTimeValid('早餐', '05:59', '05:59')).toBe(false);
        expect(isMealTimeValid('午餐', '10:30', '12:00')).toBe(false);
        expect(isMealTimeValid('晚餐', '12:00', '12:00')).toBe(false);
        expect(isMealTimeValid('饮品', '14:00', '12:00')).toBe(false);
        expect(isMealTimeValid('零食', '12:61', '15:00')).toBe(false);
        expect(parseMealProposal('{"meals":[]}')).toEqual({ meals: [] });
        expect(parseMealProposal('{"meals":[],"careText":"胃还疼吗？"}')).toMatchObject({ careText: '胃还疼吗？' });
        expect(parseMealProposal('~~~json\n{"meals":[{"time":"8:10","kind":"早餐","food":"包子"}]}\n~~~').meals[0].time).toBe('08:10');
        expect(() => parseMealProposal('服务器错误')).toThrow();
        expect(() => parseMealProposal('{"meals":[{"time":"昨天"}]}')).toThrow();
    });

    it.each(['nai', 'gpt'] as const)('复用 %s 画食物，仅一张，不携带肖像或二次调用提示词 API', async provider => {
        const { char } = sample('meal-photo');
        const saved = defaultNaiState();
        saved.provider = provider === 'nai' ? 'gpt' : 'nai';
        saved.gptImage = { mode: 'official', official: { apiKey: 'gpt-key', model: 'gpt-image' },
            compatible: { baseUrl: '', apiKey: '', model: '' }, size: 'auto', quality: 'auto' };
        saved.parameters.n_samples = 4;
        saved.parameters.reference_image = 'previous-image';
        saved.characters[char.id] = { positive: 'fixed-character', negative: '', presetId: '', includeUser: true, auto: true };
        saved.characters.__user__ = { ...saved.characters[char.id], positive: 'fixed-user' };
        vi.spyOn(nai, 'loadNaiState').mockResolvedValue(saved);
        const images = vi.spyOn(nai, 'generateNaiImages').mockResolvedValue([{ token: 'blobref:food' } as nai.NaiGeneratedImage]);
        const llm = vi.spyOn(api, 'safeFetchJson');
        expect(await generateMealImage(char, 'plate of noodles', provider)).toBe('blobref:food');
        expect(images).toHaveBeenCalledTimes(1);
        const [state, request, , options] = images.mock.calls[0];
        expect(state.provider).toBe(provider);
        expect(state.parameters.n_samples).toBe(1);
        expect(request.input).toContain('plate of noodles');
        expect(JSON.stringify(request)).not.toMatch(/fixed-character|fixed-user|previous-image/);
        expect(options?.omitPeople).toBe(true);
        expect(saved.parameters.n_samples).toBe(4);
        expect(llm).not.toHaveBeenCalled();
    });
});
