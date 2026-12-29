import { describe, expect, it } from 'vitest';
import type { CharacterProfile, Message } from '../types';
import { mealLookup, mealQuestion, mealRecallContext } from './mealRecall';
import { mealClock, type Meal } from './meals';
import { addLocalDays } from './localDate';

const now = new Date('2026-12-31T16:30:00Z');
const char = { id: 'a', customTimezoneEnabled: true, customTimezone: 'Asia/Tokyo' } as CharacterProfile;
const dinner: Meal = { charId: 'a', date: '2026-12-31', id: 'one', kind: '晚餐', time: '18:25', food: '鱼丸面' };
const rows: Meal[] = [
    { ...dinner, date: '2026-12-30', kind: '早餐', food: '煎蛋', time: '08:01' },
    dinner, { ...dinner, charId: 'b', food: '其他人的鱼' },
    { ...dinner, date: '2027-01-01', food: '未来的鱼' },
    { ...dinner, date: '2026-12-25', food: '八天前的面' },
    { ...dinner, kind: '夜宵', time: '23:20', food: '葱花饼' },
    { ...dinner, kind: '水果', food: '西瓜' },
    { ...dinner, kind: '零食', food: '草莓水果捞' },
];
const lookup = (text: string) => mealLookup(text, char, now)!;
const recall = (text: string) => mealRecallContext(rows, lookup(text), true);

describe('吃咩 · 按需查找私聊饮食', () => {
    it('只取待回复的本人私聊，不从续说、群聊、分享卡片或其他角色取旧问题', () => {
        const user = { role: 'user', type: 'text', content: '昨晚', charId: 'a' } as Message;
        const second = { ...user, content: '吃什么了？' };
        const reply = { ...user, role: 'assistant' } as Message;
        const scheduled = { ...reply, metadata: { activeMsg2: { taskId: 1 } } };
        expect(mealQuestion([user, second], 'a', false)).toBe('昨晚 吃什么了？');
        expect(mealQuestion([user, scheduled], 'a', true)).toBe('昨晚');
        expect(mealQuestion([user, reply], 'a', false)).toBe('');
        expect(mealQuestion([{ ...user, groupId: 'g' }], 'a', false)).toBe('');
        expect(mealQuestion([user], 'b', false)).toBe('');
        expect(mealQuestion([{ ...user, type: 'meal_card' }], 'a', false)).toBe('');
    });

    it.each(['晚饭吃了什么？', '明天想吃什么', '昨天去散步了吗？', '我昨晚吃了面。', '最近天气如何？', '2026-02-30吃了什么？'])(
        '日常聊天和无效日期不查历史 %s', text => expect(lookup(text)).toBeNull());

    it('昨天、前天、具体日期和最近七天均按角色当地日历判断，排除未来和其他餐桌', () => {
        for (const text of ['我想问你昨晚吃了什么？', '昨天晚饭吃了啥', '12月31日晚餐吃的什么？', '2026-12-31晚餐呢']) {
            expect(recall(text)).toContain('2026-12-31：18:25 晚餐 鱼丸面');
            expect(recall(text)).not.toMatch(/葱花饼|西瓜|其他人|未来/);
        }
        expect(recall('前天是不是没吃早饭？')).toContain('煎蛋');
        expect(recall('昨晚夜宵吃了什么')).toContain('葱花饼');
        expect(recall('昨天吃了什么水果')).toContain('西瓜');
        expect(recall('昨天吃的水果捞是哪种？')).toContain('草莓水果捞');
        expect(recall('你最近怎么总吃面？')).toContain('2026-12-26 至 2027-01-01');
        expect(recall('你最近怎么总吃面？')).toContain('鱼丸面');
        expect(recall('你最近怎么总吃面？')).not.toMatch(/八天前|未来|其他人|葱花饼|西瓜/);
        expect(recall('告诉我昨晚吃了什么')).toContain('鱼丸面');
        expect(recall('大前天午饭吃什么了')).toContain('没有对应记录');
    });

    it('“我”和“你”各用自己的当地日期，不能把隐藏的记录、备注或照片交给对方', () => {
        const query = lookup('你还记得我昨天喝了什么奶茶吗？');
        const date = addLocalDays(mealClock(undefined, now).date, -1);
        const tea: Meal = { ...dinner, charId: undefined, kind: '饮品', date, food: '芋泥', milkTea: true, cups: 2,
            photo: 'meal_photo:hidden', note: '秘密' };
        const list = [...rows, tea, { ...tea, food: '奶茶味咖啡', milkTea: false }];
        const snippet = mealRecallContext(list, query, true);
        expect(snippet).toContain('对方当地 ' + date);
        expect(snippet).toContain('芋泥 2杯');
        expect(snippet).not.toMatch(/奶茶味咖啡|鱼丸面|photo|秘密/);
        expect(mealRecallContext(list, query, false)).toBe('');
        const both = lookup('我们俩昨天分别吃了什么？');
        expect(mealRecallContext(list, both, true)).toContain('鱼丸面');
        expect(mealRecallContext(list, both, true)).toContain('芋泥');
        expect(mealRecallContext(list, both, false)).not.toContain('芋泥');
    });
});
