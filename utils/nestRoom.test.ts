import { describe, expect, it } from 'vitest';
import type { RoomItem } from '../types';
import type { NestLife } from './nestLife';
import { nestGiftIcon, nestGiftId, nestRoomPrompt, readNestRoom } from './nestRoom';

const items = [
    { id: 'desk', name: '书桌', isInteractive: true, descriptionPrompt: '有张明信片', image: 'private-url' },
    { id: 'wall', name: '背景墙', isInteractive: false },
] as RoomItem[];
const snapshot: NestLife = {
    charId: 'first', gifts: [],
    presence: { status: 'away', label: '外出中', activity: '散步', location: '', canSneak: true, isHome: false },
    traces: [
        { kind: 'diary', id: 'hidden', title: '秘密标题', date: '2026-12-30', detail: '未读' },
        { kind: 'plan', id: 'p', title: '学日语', date: '2026-12-30', detail: '长期计划', progress: 25 },
    ],
};

describe('小小窝房间', () => {
    it('只附带已筛选的生活片段和可交互物品', () => {
        const prompt = nestRoomPrompt(snapshot, items, '你好', '12:15', '来访判断', true);
        expect(prompt).toMatch(/外出中 散步/);
        expect(prompt).toContain('学日语 25%');
        expect(prompt).toContain('有张明信片');
        expect(prompt).not.toMatch(/秘密标题|背景墙|private-url/);
    });

    it('未见面时隐藏问候与反应，独立处理来访，不能修改计划', () => {
        const result = readNestRoom(JSON.stringify({
            actorStatus: '散步', welcomeMessage: '你来啦', todoList: ['打卡'],
            items: { desk: {description: '信封', reaction: '给你'}, wall: {description: '你好'} },
            traces: [null, '  雨\\n停了 ', '', '云', '阳光', '第四条'],
            notebookEntry: { content: ' 随笔 ' }, visit: {tidy: { noticed: true }},
        }), items, true);
        expect(result.state.welcomeMessage).toBe('');
        expect(result.state.items).toEqual({ desk: {description: '信封', reaction: ''} });
        expect(result.state).not.toHaveProperty('visit');
        expect(result.state).not.toHaveProperty('todoList');
        expect(result.state.traces).toEqual(['雨\n停了', '云', '阳光']);
        expect(result.visit.tidy.noticed).toBe(true);
        expect(result.note).toBe('随笔');
    });

    it('在家时可正常问候和按物品名读取反应', () => {
        const {state} = readNestRoom('{"result":{"welcomeMessage":"等你好久了","items":{"书桌":{"description":"小花","reaction":"送你的"}}}}', items, false);
        expect(state.welcomeMessage).toBe('等你好久了');
        expect(state.items.desk.reaction).toBe('送你的');
    });

    it('残缺回应不覆盖房间', () => {
        expect(() => readNestRoom('{"actorStatus":"散步"', items, false)).toThrow();
        expect(() => readNestRoom('{"visit":{}}', items, true)).toThrow();
    });

    it('同件礼物的摆件 id 固定，不嵌入非图案文字', () => {
        expect(nestGiftId('order-1')).toBe('nest-gift-order-1');
        expect(decodeURIComponent(nestGiftIcon('<script>🧸</script>'))).toContain('>🧸</text>');
        expect(decodeURIComponent(nestGiftIcon('abc'))).toContain('🎁');
    });
});
