import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiPreset, CharacterProfile, UserProfile } from '../types';
import { DB } from './db';
import {
    deleteMeal, getMealPreferences, loadMeals, mealClock, mealSlotKey, removeCharacterMeals, saveMyMeal, setMealPreferences,
    MEAL_BOOK_KEY, MEAL_EVENT, MEAL_LIBRARY_EVENT, readMealBook, setMealFavorite, setMealPresetId, teaStats, updateMealBook, type MealPreferences,
} from './meals';
import { mealsForChat, receiveCloudMeal, requestMeals, shareMyMeal, syncMeals } from './mealRuntime';
import { generateMeals, generateMealImage } from './mealGeneration';
import { mealCloudAvailable, syncMealCloud, trackedMealCloudIds } from './mealCloud';

vi.mock('./mealGeneration', () => ({
    buildMealBackground: vi.fn(async () => 'background'),
    resolveMealApi: (list: ApiPreset[], id: string) => {
        const selected = list.find(x => x.id === id);
        if (!selected) throw new Error('找不到独立方案');
        return selected.config;
    },
    generateMeals: vi.fn(),
    generateMealImage: vi.fn(),
}));
vi.mock('./mealCloud', () => ({
    mealCloudAvailable: vi.fn(async () => true),
    trackedMealCloudIds: vi.fn(() => []),
    syncMealCloud: vi.fn(async () => []),
}));

const presets = [{id:'food',config:{model:'meal-model'}}] as ApiPreset[];
const user = { name:'小满' } as UserProfile;
const lunch = {kind:'午餐' as const, food:'番茄面', time:'12:00'};
const first = () => ({ name: '小米', id: 'role-' + Math.random() } as CharacterProfile);
let char: CharacterProfile;
let other: CharacterProfile;
const prefs = (value: Partial<MealPreferences>, who = char) =>
    setMealPreferences(who.id, {...getMealPreferences(who.id), ...value});
const ask = () => requestMeals(char, user, presets, 'manual');
const messages = (who = char) => DB.getRecentMessagesByCharId(who.id, 20);
const propose = vi.mocked(generateMeals);
beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal('window', new EventTarget());
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 29, 12, 25));
    char = first();
    other = first();
    localStorage.clear();
    setMealPresetId('food');
    await updateMealBook((book, store) => {
        for (const month of Object.keys(book.archives || {})) store.delete('meal_archive:' + month);
        book.archives = {};
        book.favoriteMonths = [];
        book.entries = []; book.slots = {}; book.contacts = [];
    });
    propose.mockResolvedValue({ meals: [lunch] });
    vi.mocked(syncMealCloud).mockResolvedValue([]);
    vi.mocked(trackedMealCloudIds).mockReturnValue([]);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('吃咩 · 记录与私聊隔离', () => {
    it('只展示我的当日记录和该角色自己的饮食，照片按需读取，修改与删除同步', async () => {
        await saveMyMeal({ ...lunch, date:'2026-12-29', food:'芋泥奶茶', kind:'饮品', milkTea:true, cups:2, photo:'data:image/png;base64,123' });
        const [saved] = await loadMeals(false);
        expect(saved.photo).not.toContain('data:');
        await saveMyMeal({...saved, note:'三分糖'});
        const [full] = await loadMeals();
        expect(full.photo).toBe('data:image/png;base64,123');
        await ask();
        const ctx = await mealsForChat(char, user, presets, true);
        expect(ctx).toContain('12:00 饮品 芋泥奶茶');
        expect(ctx).toContain('三分糖');
        expect(ctx).toContain('本周奶茶 2 杯');
        expect(ctx).toContain('本月奶茶 2 杯、1 次；');
        expect(ctx).toContain('番茄面');
        expect(ctx).not.toContain('data:');
        const otherCtx = await mealsForChat(other, user, presets, true);
        expect(otherCtx).not.toContain('番茄面');
        expect(otherCtx).toContain('奶茶');
        prefs({ visible:false }, other);
        expect(await mealsForChat(other,user,presets,true)).toBe('');
        await shareMyMeal(full, char);
        expect((await messages())[0]).toMatchObject({role:'user',type:'meal_card',metadata:{meal:full}});
        await deleteMeal(saved.id);
        expect(await mealsForChat(char,user,presets,true)).not.toContain('奶茶');
    });
    it('周一重新统计，跨月奶茶不丢，拒绝未来记录', async () => {
        const rows = ['2026-11-29','2026-11-30','2026-12-01','2026-12-02'].map(date => ({...lunch,date,id:date,milkTea:true}));
        expect(teaStats(rows,'2026-12-01')).toEqual({week:2,month:1,favorite:'番茄面'});
        await expect(saveMyMeal({...lunch,date:'2026-12-29',time:'17:00'})).rejects.toThrow();
    });
    it('删除角色只清掉该角色的餐桌和习惯，保留我的记录和其他角色', async () => {
        await saveMyMeal({...lunch,date:'2026-12-29'});
        prefs({care:true});
        await ask();
        await requestMeals(other,user,presets,'manual');
        await removeCharacterMeals(char.id);
        expect((await loadMeals()).map(m => m.charId)).toEqual([other.id,undefined]);
        expect(getMealPreferences(char.id).care).toBe(false);
    });
    it('按角色时区取日期和时段', () => {
        const utc = new Date('2026-12-29T16:28:00Z');
        const local = {...char,customTimezoneEnabled:true,customTimezone:'Asia/Shanghai'};
        expect(mealClock(local,utc)).toEqual({date:'2026-12-30',time:'00:28'});
        expect(mealSlotKey(local,utc)).toBe('2026-12-30@00');
        expect(mealSlotKey({...local,customTimezone:'America/New_York'},utc)).toBe('2026-12-29@11');
    });
});

describe('吃咩 · 私聊里的饮食习惯', () => {
    const chat = (text = '在吗', who = char) => mealsForChat(who, user, presets, true, text);
    const tea = { kind: '饮品' as const, milkTea: true, food: '芋泥奶茶', time: '10:30' };
    const fruit = { kind: '水果' as const, food: '西瓜', time: '16:30' };

    it('31 号仍包含已归档的 1 号，杯数与次数分开，按用户当地日期记，历史问题也只加一行', async () => {
        vi.setSystemTime(new Date(2026, 11, 31, 0, 15));
        char = { ...char, customTimezoneEnabled: true, customTimezone: 'America/Los_Angeles' };
        await saveMyMeal({ ...tea, date: '2026-12-01', cups: 3, note: '不带旧备注', photo: 'data:image/png;base64,123' });
        await saveMyMeal({ ...fruit, date: '2026-12-01' });
        await saveMyMeal({ ...tea, date: '2026-12-30', food: '抹茶', cups: 2 });
        await saveMyMeal({ ...fruit, date: '2026-12-30' });
        await saveMyMeal({ ...fruit, kind: '甜品', date: '2026-12-30', food: '水果捞' });
        await saveMyMeal({ ...fruit, date: '2026-11-01', food: '旧苹果' });
        await saveMyMeal({ ...tea, date: '2026-12-28', milkTea: false, food: '奶茶味苏打' });
        expect((await readMealBook()).archives?.['2026-12']).toHaveLength(2);
        for (const q of ['在吗', '我这个月喝了几杯奶茶？', '我昨天吃了什么水果？', '我11月1日吃了什么？']) {
            const text = await chat(q);
            expect(text.match(/对方饮食习惯/g)).toHaveLength(1);
            expect(text).toContain('本月奶茶 5 杯、2 次；');
            expect(text).toContain('本周奶茶 2 杯');
            expect(text).toContain('本月水果 2 次（其中西瓜2次）');
            expect(text).not.toMatch(/不带旧备注|data:|meal_photo|水果捞|奶茶味苏打/);
            expect(text.includes('旧苹果')).toBe(q.includes('11月1日'));
        }
        expect(propose).not.toHaveBeenCalled();
    });

    it('跨年周一重置杯数，午餐看近七个当地日，只计晚于15:00的记录，不臆测漏餐', async () => {
        vi.setSystemTime(new Date(2027, 0, 1, 16, 10));
        await saveMyMeal({ ...tea, date: '2026-12-31', cups: 2 });
        await saveMyMeal({ ...lunch, date: '2026-12-25', time: '15:30' });
        await saveMyMeal({ ...lunch, date: '2026-12-26', time: '15:01' });
        await saveMyMeal({ ...lunch, date: '2026-12-29', time: '15:00' });
        await saveMyMeal({ ...lunch, date: '2027-01-01', time: '15:02' });
        const text = await chat();
        expect(text).toContain('本周奶茶 2 杯');
        expect(text).not.toContain('本月奶茶');
        expect(text).toContain('近7天午餐3次，2次晚于15:00');
        expect(text).toContain('15:02 午餐 番茄面');
        expect(text).toContain('没记录不代表没吃');
        vi.setSystemTime(new Date(2027, 0, 4, 10, 0));
        expect(await chat()).not.toContain('本周奶茶');
    });

    it('B 模式问习惯即使无记录或禁止查看也不调用独立 API，不写计划槽或私聊', async () => {
        prefs({ mode: 'B', care: true });
        prefs({ mode: 'B', visible: false }, other);
        const empty = await chat('这个月我吃了几次水果？');
        expect(empty).toContain('本月水果 0 次');
        expect(empty).toContain('没记录不代表没吃');
        await saveMyMeal({ ...fruit, date: '2026-12-27' });
        const before = await readMealBook();
        for (const q of ['我的饮食习惯怎么样？', '我本月最爱什么水果？', '一个月喝了几次奶茶', '最近一个月吃了多少次水果？', '我有没有按时吃饭？', '我最近的饮食习惯怎么样？', '我平时爱吃什么水果？']) {
            const text = await chat(q);
            expect(text).toContain('本月水果 1 次');
            expect(text).not.toContain('西瓜');
            expect(text).not.toContain('【饮食回忆】');
            expect(await chat(q, other)).toBe('');
        }
        expect(await readMealBook()).toEqual(before);
        expect(await messages()).toHaveLength(0);
        expect(propose).not.toHaveBeenCalled();
        expect(generateMealImage).not.toHaveBeenCalled();
        expect(syncMealCloud).not.toHaveBeenCalled();
        expect(await chat('今天过得怎么样？')).toContain('对方饮食习惯');
        expect(propose).toHaveBeenCalledTimes(1);
        expect(propose.mock.calls[0][0].userSummary).not.toContain('西瓜');
    });

    it('提问不会把整月明细加进私聊，统计不受回忆条数上限影响', async () => {
        await updateMealBook(book => {
            book.entries = Array.from({ length: 25 }, (_, i) => ({
                ...tea, id: String(i), date: '2026-12-' + String(i + 1).padStart(2, '0'),
                food: i % 2 ? '乌龙奶茶' : '芋泥奶茶', note: '自己的笔记',
            }));
        });
        const summary = await chat('我这个月喝了多少杯奶茶？');
        expect(summary).toContain('本月奶茶 25 杯、25 次（其中芋泥奶茶13次）');
        expect(summary).not.toMatch(/自己的笔记|乌龙奶茶|饮食回忆/);
        expect(summary.split('\n')).toHaveLength(2);
        const one = await chat('我12月2日喝了几杯奶茶？');
        expect(one).toContain('2026-12-02：10:30 饮品 乌龙奶茶');
    });

    it('自然聊天只在原来的一行带上最常吃的一种，按次数比较、不同口味的水果捞合计', async () => {
        await updateMealBook(book => {
            book.entries = Array.from({ length: 24 }, (_, i) => ({
                ...(i < 17 ? fruit : tea), id: String(i), date: '2026-12-' + String(i + 1).padStart(2, '0'),
                food: i < 12 ? (i % 2 ? '芒果水果捞' : '酸奶水果 捞') : i < 17 ? '西瓜' : '芋泥奶茶',
            }));
        });
        const text = await chat('下午吃点什么好呢？');
        expect(text.split('\n')).toHaveLength(2);
        expect(text).toContain('本月奶茶 7 杯');
        expect(text).toContain('本月水果 17 次（其中水果捞12次）');
        expect(text).not.toMatch(/芋泥|芒果|酸奶|西瓜|饮食回忆/);
        expect(propose).not.toHaveBeenCalled();
    });

    it('水果与饮品同名也分开计次，一次多杯不打破并列', async () => {
        for (const date of ['2026-12-27', '2026-12-28']) {
            await saveMyMeal({ ...fruit, date, food: '杨枝甘露' });
            await saveMyMeal({ ...tea, date, food: '杨枝甘露', cups: 2 });
        }
        const text = await chat();
        expect(text).toContain('本月奶茶 4 杯、2 次');
        expect(text).toContain('本月水果 2 次');
        expect(text).not.toContain('杨枝甘露');
    });

    it('不把旧零食和甜品算进水果篮，跨分类单独标明，只有一次或并列时不写偏好', async () => {
        const bowl = { ...fruit, date: '2026-12-28', food: '草莓水果捞' };
        await saveMyMeal({ ...bowl, kind: '零食' });
        expect(await chat()).not.toContain('水果捞');
        await saveMyMeal({ ...bowl, kind: '甜品', food: '酸奶果捞' });
        await saveMyMeal({ ...tea, date: '2026-12-27', cups: 3 });
        expect(await chat()).toContain('本月水果捞共2次（含其他分类）');
        await saveMyMeal({ ...fruit, date: '2026-12-27' });
        await saveMyMeal({ ...fruit, date: '2026-12-28' });
        const tie = await chat();
        expect(tie).toContain('本月水果 2 次');
        expect(tie).not.toMatch(/水果捞|西瓜|芋泥/);
        await saveMyMeal(bowl);
        const text = await chat();
        expect(text).toContain('本月水果 3 次；本月水果捞共3次（含其他分类）');
        expect(text).not.toMatch(/其中|西瓜|芋泥/);
        prefs({ visible: false }, other);
        expect(await chat('我这个月吃了几次水果捞？', other)).toBe('');
        expect(propose).not.toHaveBeenCalled();
    });

    it('只跟随当前可见记录，跨角色、未来、删除、改名和超长食物不会污染摘要', async () => {
        await updateMealBook(book => {
            book.entries = [
                { ...fruit, id: 'other', date: '2026-12-28', charId: other.id, food: '别人的苹果' },
                { ...fruit, id: 'char', date: '2026-12-28', charId: char.id, food: '角色的桃' },
                { ...fruit, id: 'future', date: '2026-12-29', food: '未来的梨' },
                { ...fruit, id: 'later', date: '2026-12-30', food: '明天的桃' },
                { ...fruit, id: 'me', date: '2026-12-28', food: '草莓\n' + '大'.repeat(100) },
                { ...fruit, id: 'earlier', date: '2026-12-27', food: '草莓\n' + '大'.repeat(100) },
            ];
        });
        const text = await chat();
        expect(text).not.toMatch(/别人的苹果|角色的桃|未来的梨|明天的桃/);
        const line = text.split('\n').find(s => s.startsWith('对方饮食习惯'))!;
        expect(line).toContain('本月水果 2 次（其中草莓 大');
        expect(line).toContain('…2次）');
        expect(line.length).toBeLessThan(120);
        await saveMyMeal({ ...fruit, id: 'me', date: '2026-12-28', food: '杨梅' });
        expect(await chat()).not.toMatch(/草莓|杨梅/);
        await saveMyMeal({ ...fruit, id: 'earlier', date: '2026-12-27', food: '杨梅' });
        expect(await chat()).toContain('其中杨梅2次');
        prefs({ visible: false });
        expect(await chat()).toBe('');
        prefs({ visible: true });
        await deleteMeal('me');
        expect(await chat()).not.toContain('杨梅');
        await deleteMeal('earlier');
        expect(await chat()).toBe('');
    });
});

describe('吃咩 · 三种模式', () => {
    it('纯本地 C 模式检查已完成的餐次时每轮只读一次账本，夜间无需读取', async () => {
        const people = [char, other];
        for (const who of people) prefs({ mode: 'C' }, who);
        await updateMealBook(book => {
            for (const who of people) book.slots[who.id + '/' + mealSlotKey(who)] = { at: Date.now(), state: 'done' };
        });
        const read = vi.spyOn(DB, 'getAssetRaw');
        const checks = () => read.mock.calls.filter(([key]) => key === MEAL_BOOK_KEY).length;
        const run = () => {
            vi.mocked(mealCloudAvailable).mockResolvedValueOnce(false);
            return syncMeals(people, user, presets);
        };
        try {
            await run();
            expect(checks()).toBe(1);
            await run();
            expect(checks()).toBe(2);
            vi.setSystemTime(new Date(2026, 11, 30, 5, 30));
            await run();
            expect(checks()).toBe(2);
            expect(propose).not.toHaveBeenCalled();
            expect(syncMealCloud).not.toHaveBeenCalled();
        } finally {
            read.mockRestore();
        }
    });
    it('本地生成结束后重新检查下一位角色的餐次，已跟踪的云端任务夜间仍同步', async () => {
        const done = first();
        const people = [done, char, other];
        for (const who of people) prefs({ mode: 'C' }, who);
        const otherKey = other.id + '/' + mealSlotKey(other);
        await updateMealBook(book => {
            book.slots[done.id + '/' + mealSlotKey(done)] = { at: Date.now(), state: 'done' };
            book.slots[otherKey] = { at: Date.now(), state: 'done' };
        });
        propose.mockImplementationOnce(async () => {
            await updateMealBook(book => { delete book.slots[otherKey]; });
            return { meals: [lunch] };
        });
        vi.mocked(mealCloudAvailable).mockResolvedValueOnce(false);
        await syncMeals(people, user, presets);
        expect(propose.mock.calls.map(([input]) => input.char.id)).toEqual([char.id, other.id]);
        expect(propose.mock.calls[1][0].previous).toEqual([]);
        vi.setSystemTime(new Date(2026, 11, 30, 5, 30));
        vi.mocked(trackedMealCloudIds).mockReturnValue([other.id]);
        vi.mocked(mealCloudAvailable).mockResolvedValueOnce(false);
        await syncMeals([char, other], user, presets);
        expect(syncMealCloud).toHaveBeenCalledTimes(1);
        expect(syncMealCloud).toHaveBeenCalledWith(other, presets[0].config, 'background');
        expect(propose).toHaveBeenCalledTimes(2);
    });
    it('默认只手动，独立 API 同时拦截提前的晚饭和重复的主餐', async () => {
        await mealsForChat(char,user,presets,true);
        await syncMeals([char],user,presets);
        expect(propose).not.toHaveBeenCalled();
        propose.mockResolvedValue({meals:[lunch,{...lunch, time:'12:20'}, {...lunch,kind:'晚餐'}, {...lunch,kind:'饮品',time:'13:20'}]});
        expect(await ask()).toBe(1);
        expect(await ask()).toBe(0);
        expect(propose.mock.calls[0][1]).toEqual({model:'meal-model'});
        expect(await loadMeals()).toHaveLength(1);
        expect(await messages()).toHaveLength(0);
    });
    it('模式 B 同时触发只调用一次，返回空也不反复调用，下时段可再记', async () => {
        prefs({mode:'B'});
        propose.mockResolvedValueOnce({meals:[]});
        await mealsForChat(char,user,presets,false);
        expect(propose).not.toHaveBeenCalled();
        await Promise.all([true,true,true].map(flag=>mealsForChat(char,user,presets,flag)));
        await mealsForChat(char,user,presets,true);
        expect(propose).toHaveBeenCalledTimes(1);
        vi.setSystemTime(new Date(2026,11,29,15,10));
        expect(await mealsForChat(char,user,presets,true)).toContain('番茄面');
        expect(propose).toHaveBeenCalledTimes(2);
    });
    it('方案失效绝不回退到聊天 API，保留私聊可见记录，撤销云端任务', async () => {
        prefs({mode:'B'});
        setMealPresetId('missing');
        await saveMyMeal({...lunch,date:'2026-12-29'});
        expect(await mealsForChat(char,user,presets,true)).toContain('番茄面');
        await expect(ask()).rejects.toThrow();
        vi.mocked(trackedMealCloudIds).mockReturnValue([char.id]);
        prefs({mode:'C'});
        await syncMeals([char],user,presets);
        expect(syncMealCloud).toHaveBeenCalledWith(char,null,'');
        expect(propose).not.toHaveBeenCalled();
    });
    it('C 有云端任务时不重复调用，回传去重并拒收未来、关闭后的任务', async () => {
        prefs({mode:'C'});
        await DB.saveCharacter(char);
        const key = mealSlotKey(char);
        vi.mocked(syncMealCloud).mockResolvedValue([key]);
        await syncMeals([char,other],user,presets);
        expect(propose).not.toHaveBeenCalled();
        const receive = (k: string) => receiveCloudMeal(char.id,k,'11:30',JSON.stringify({meals:[{...lunch,time:'11:20'},lunch]}));
        await receive('2026-12-30@11');
        expect(await loadMeals()).toHaveLength(0);
        await Promise.all([receive(key),receive(key)]);
        expect(await loadMeals()).toHaveLength(1);
        prefs({mode:'A'});
        await receive('2026-12-28@11');
        expect(await loadMeals()).toHaveLength(1);
    });
    it('C 未连接云端会在本机运行，睡眠时段不唤醒，关闭后不再调用', async () => {
        prefs({mode:'C'});
        vi.setSystemTime(new Date(2026,11,29,5,30));
        await syncMeals([char],user,presets);
        expect(propose).not.toHaveBeenCalled();
        vi.setSystemTime(new Date(2026,11,29,12,30));
        await syncMeals([char],user,presets);
        await syncMeals([char],user,presets);
        expect(propose).toHaveBeenCalledTimes(1);
        prefs({mode:'A'});
        vi.setSystemTime(new Date(2026,11,29,18,30));
        await syncMeals([char],user,presets);
        expect(propose).toHaveBeenCalledTimes(1);
    });
});

describe('吃咩 · 惦记与分享', () => {
    it('须模型主动提出，角色独立开关，限制集中打扰及每日次数', async () => {
        prefs({care:true});
        await ask();
        expect(await messages()).toHaveLength(0);
        propose.mockResolvedValue({meals:[],careText:'小满，昨天那家小店今天还开着呢。'});
        await requestMeals(other,user,presets,'manual');
        await ask();
        expect((await messages())[0]).toMatchObject({role:'assistant',type:'text'});
        prefs({care:true},other);
        await requestMeals(other,user,presets,'manual');
        expect(await messages(other)).toHaveLength(0);
        vi.setSystemTime(new Date(2026,11,29,16,30));
        await ask();
        expect(await messages()).toHaveLength(1);
        await requestMeals(other,user,presets,'manual');
        expect(await messages(other)).toHaveLength(1);
    });
    it('夜间、关闭可见时，即使模型给出了内容也不发', async () => {
        prefs({care:true,visible:false});
        propose.mockResolvedValue({meals:[],careText:'在吗'});
        await ask();
        prefs({visible:true});
        vi.setSystemTime(new Date(2026,11,29,23,30));
        await ask();
        expect(await messages()).toHaveLength(0);
    });
    it('配图失败时保留角色饭卡和饮食记录，手动分享无法冒用角色', async () => {
        prefs({share:true, images:true});
        propose.mockResolvedValue({meals:[{...lunch,shareText:'酸酸甜甜的！',imagePrompt:'noodles'}]});
        vi.mocked(generateMealImage).mockRejectedValueOnce(new Error('不可用'));
        await ask();
        expect(generateMealImage).toHaveBeenCalledTimes(1);
        expect((await messages())[0]).toMatchObject({role:'assistant',type:'meal_card',metadata:{shareText:'酸酸甜甜的！'}});
        const [saved] = await loadMeals();
        await expect(shareMyMeal(saved,other)).rejects.toThrow();
    });
});

describe('吃咩 · TA 的往日餐桌', () => {
    const recall = (date: string) => requestMeals(char, user, presets, 'manual', date);
    const dinner = { kind: '晚餐' as const, food: '红烧鱼', time: '19:18' };

    it('跨年刚过零点，按当地昨天补一整天，不能把晚餐放到今天，补记不发卡、不惦记、不唤醒后台', async () => {
        vi.setSystemTime(new Date('2026-12-31T16:01:00Z'));
        char = { ...char, customTimezoneEnabled: true, customTimezone: 'Asia/Shanghai' };
        prefs({ mode: 'C', share: true, images: true, care: true, quietStart: '01:00', quietEnd: '02:00' });
        const wake = vi.fn(), refresh = vi.fn();
        window.addEventListener(MEAL_EVENT, wake);
        window.addEventListener(MEAL_LIBRARY_EVENT, refresh);
        propose.mockResolvedValue({ meals: [lunch, { ...dinner, shareText: '尝尝鱼', imagePrompt: 'fish' }], careText: '想你' });
        expect(await recall('2026-12-31')).toBe(2);
        expect(propose).toHaveBeenCalledTimes(1);
        expect(propose).toHaveBeenCalledWith(expect.objectContaining({
            date: '2026-12-31', time: '23:59', historical: true, userSummary: '',
            prefs: expect.objectContaining({ visible: false, care: false, share: false, images: false }),
        }), { model: 'meal-model' });
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(wake).not.toHaveBeenCalled();
        expect(await messages()).toHaveLength(0);
        expect(await mealsForChat(char, user, presets, false)).toBe('');
        expect(generateMealImage).not.toHaveBeenCalled();
        expect((await readMealBook()).contacts).toHaveLength(0);
        expect(await ask()).toBe(0);
        expect(await loadMeals(false, '2027-01')).toHaveLength(0);
        expect(await loadMeals(false, '2026-12')).toHaveLength(2);
    });

    it('聊天问补记的晚饭只查本地，B 模式不生成、不占用当前餐次，下次正常聊天仍可生成', async () => {
        prefs({ mode: 'B', share: true, care: true });
        propose.mockResolvedValueOnce({ meals: [lunch, dinner] });
        expect(await recall('2026-12-28')).toBe(2);
        propose.mockClear();
        const old = await readMealBook();
        const answer = await mealsForChat(char, user, presets, true, '昨晚吃什么了？');
        expect(answer).toContain('2026-12-28：19:18 晚餐 红烧鱼');
        expect(answer).not.toContain('番茄面');
        expect(await mealsForChat(char, user, presets, true, '前天午饭吃的什么？')).toContain('没有对应记录');
        prefs({ mode: 'B', visible: false });
        expect(await mealsForChat(char, user, presets, true, '我昨晚吃什么了？')).toBe('');
        expect(await readMealBook()).toEqual(old);
        expect(propose).not.toHaveBeenCalled();
        expect(generateMealImage).not.toHaveBeenCalled();
        expect(await messages()).toHaveLength(0);
        const ordinary = await mealsForChat(char, user, presets, true, '今天忙吗？');
        expect(ordinary).not.toContain('红烧鱼');
        expect(propose).toHaveBeenCalledTimes(1);
    });

    it('归档记录按明确日期查，未选独立 API 也能回忆，查找不依赖模型', async () => {
        const date = '2025-11-19';
        propose.mockResolvedValueOnce({ meals: [dinner] });
        expect(await recall(date)).toBe(1);
        setMealPresetId('');
        expect((await readMealBook()).entries).toHaveLength(0);
        expect(await mealsForChat(char, user, [], true, '2025年11月19日你晚餐吃了什么？')).toContain('红烧鱼');
        expect(await mealsForChat(other, user, [], true, '2025年11月19日你晚餐吃了什么？')).not.toContain('红烧鱼');
        expect(propose).toHaveBeenCalledTimes(1);
    });

    it('目标日期按角色时区校验，拒绝今天、未来、无效日期及非主动请求，未配置不回退', async () => {
        vi.setSystemTime(new Date('2026-12-31T16:01:00Z'));
        char = { ...char, customTimezoneEnabled: true, customTimezone: 'America/New_York' };
        for (const date of ['2026-12-31', '2027-01-01', '2026-02-29', '', '2026-11-31']) {
            await expect(recall(date)).rejects.toThrow('当地');
        }
        await expect(requestMeals(char, user, presets, 'auto', '2026-12-30')).rejects.toThrow('手动');
        setMealPresetId('');
        await expect(recall('2026-12-30')).rejects.toThrow('独立');
        expect(propose).not.toHaveBeenCalled();
    });

    it('补记已归档的旧日只填空缺，保留原记录与收藏，排除本人和其他角色的记录', async () => {
        const date = '2025-11-19';
        await saveMyMeal({ ...lunch, date, food: '我的面' });
        await requestMeals(other, user, presets, 'manual', date);
        expect(await recall(date)).toBe(1);
        const original = (await loadMeals(false, '2025-11')).find(m => m.charId === char.id)!;
        await setMealFavorite(original.id, true);
        propose.mockResolvedValue({ meals: [{ ...lunch, time: '12:30', food: '换掉午餐' }, dinner, dinner] });
        expect(await recall(date)).toBe(1);
        expect(propose.mock.calls.at(-1)?.[0].previous.map(m => m.food)).toEqual(['番茄面']);
        expect((await readMealBook()).entries).toHaveLength(0);
        const records = await loadMeals(false, '2025-11');
        expect(records).toHaveLength(4);
        expect(records.find(m => m.id === original.id)).toMatchObject({ favorite: true, food: '番茄面' });
        expect(records.filter(m => m.kind === '晚餐')).toHaveLength(1);
    });

    it('同一角色同一天的请求合并拦截，独立方案变化会丢弃迟到的响应，失败可重试', async () => {
        const date = '2026-12-28';
        prefs({ mode: 'B' });
        let release!: (proposal: { meals: (typeof lunch)[] }) => void;
        propose.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
        const firstRequest = recall(date);
        await vi.waitFor(() => expect(propose).toHaveBeenCalledTimes(1));
        expect(await recall(date)).toBe(0);
        expect(propose).toHaveBeenCalledTimes(1);
        setMealPresetId('changed');
        release({ meals: [lunch] });
        expect(await firstRequest).toBe(0);
        expect(await loadMeals(false)).toHaveLength(0);
        setMealPresetId('food');
        propose.mockRejectedValueOnce(new Error('超时'));
        await expect(recall(date)).rejects.toThrow('超时');
        expect(await recall(date)).toBe(1);
    });
});
