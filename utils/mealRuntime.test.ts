import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiPreset, CharacterProfile, UserProfile } from '../types';
import { DB } from './db';
import {
    deleteMeal, getMealPreferences, loadMeals, mealClock, mealSlotKey, removeCharacterMeals, saveMyMeal, setMealPreferences,
    setMealPresetId, teaStats, updateMealBook, type MealPreferences,
} from './meals';
import { mealsForChat, receiveCloudMeal, requestMeals, shareMyMeal, syncMeals } from './mealRuntime';
import { generateMeals, generateMealImage } from './mealGeneration';
import { syncMealCloud, trackedMealCloudIds } from './mealCloud';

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
    await updateMealBook(book => { book.entries = []; book.slots = {}; book.contacts = []; });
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

describe('吃咩 · 三种模式', () => {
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
