import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Agreement, CharacterProfile, DailySchedule, Message } from '../types';
import { DB } from './db';
import type { Meal } from './meals';
import { generateMonitorText } from './monitorApi';
import { getMonitorScheduleContext, inferMonitorRoom, LEGACY_MONITOR_ROOMS } from './monitorRooms';

const day = '2026-12-29';
const now = Date.parse('2026-12-30T01:55:00Z'); // 20:55 in New York
const char: CharacterProfile = {
  id: 'a', name: '柚子', avatar: '', description: '', systemPrompt: '善于分辨视线的方向',
  customTimezoneEnabled: true, customTimezone: 'America/New_York', scheduleFeatureEnabled: true,
  memories: [
    { id: 'm1', date: '2026-12-28', summary: '刚学了画夜景' },
    { id: 'm2', date: '2026-11-28', summary: '已关月份' },
    { id: 'm3', date: '2026-12-30', summary: '未来记忆' },
  ],
  activeMemoryMonths: ['2026-12'], memoryPalaceInjection: '旧召回', memoryPalaceEnabled: false,
};
const schedule: DailySchedule = {
  id: 'a_' + day, date: day, charId: char.id, generatedAt: Date.parse('2026-12-29T09:00:00Z'),
  slots: [
    { startTime: '08:00', activity: '在厨房做烤饼' },
    { startTime: '20:45', activity: '整理画具', planId: 'sketch', homePosition: { kind: 'home', roomId: 'study' } },
    { startTime: '21:00', activity: '洗浴换衣' },
  ],
};
const goal: Agreement = {
  id: 'sketch', title: '速写练习', charId: 'a', progress: 15, status: 'active', kind: 'plan',
  createdAt: now - 1000, updatedAt: now - 100, cover: '手帐封面',
};
const meal: Meal = {
  id: 'meal', date: day, time: '20:48', charId: 'a', kind: '水果', food: '西瓜', photo: '水果照片',
};
const msg = (id: number, content: string, fields: Partial<Message> = {}): Message => ({
  id, charId: char.id, timestamp: now - 60_000, role: 'assistant', type: 'text', content, ...fields,
});
const opts = {
  api: { model: 'camera', baseUrl: 'https://monitor.invalid/v1/', apiKey: 'camera-key' },
  userProfile: { name: '阿圆', bio: '青梅竹马', avatar: '' },
  character: char, rooms: LEGACY_MONITOR_ROOMS, schedule, messages: [msg(1, '等我画完这朵小花。')],
  currentRoom: 'living_room', now,
};
function model(result: Record<string, unknown>) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    choices: [{ message: { content: JSON.stringify(result) } }],
  }));
}
beforeEach(() => {
  vi.spyOn(DB, 'getAgreementsByCharId').mockResolvedValue([]);
  vi.spyOn(DB, 'getAssetRaw').mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('监控抓拍 · 一次文字请求', () => {
  it('只读同角色已发生的餐点、当下日程和活跃目标，统一图文、房间和察觉反应', async () => {
    vi.mocked(DB.getAgreementsByCharId).mockResolvedValue([
      goal, { ...goal, charId: 'b', title: '其他角色目标' },
      { ...goal, title: '收拾颜料', kind: 'schedule', date: day, plannedTime: '20:45' },
      { ...goal, title: '明早出发', kind: 'schedule', date: '2026-12-30', plannedTime: '06:00' },
      { ...goal, title: '夜跑', kind: 'schedule', date: day, plannedTime: '21:15' },
      { ...goal, title: '下周新建', createdAt: now + 1000 },
      { ...goal, title: '以前画完了', status: 'archived' },
    ]);
    vi.mocked(DB.getAssetRaw).mockResolvedValue({ entries: [
      meal, { ...meal, food: '晚间甜品', time: '20:56' }, { ...meal, charId: 'b', food: '他人午餐' },
      { ...meal, charId: undefined, food: '我的奶茶', time: '20:50' },
      { ...meal, date: '2026-12-30', food: '明天早餐' },
    ] });
    const request = model({
      room: '书房', monitorDescription: '他夹着画笔，嘴角轻轻抬起。', imagePrompt: 'holding brush',
      awarenessDetected: true, awarenessReply: '阿圆，想看看这幅画吗？',
    });
    const result = await generateMonitorText(opts);
    expect(request).toHaveBeenCalledTimes(1);
    const [url, init] = request.mock.calls[0];
    expect(url).toBe('https://monitor.invalid/v1/chat/completions');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer camera-key' });
    const content = String(init?.body);
    for (const word of ['当地 2026-12-29 20:55', '整理画具', '本时段关联目标「速写练习」15%', '收拾颜料',
      '20:48 西瓜', '善于分辨视线', '第三视角', '察觉', '青梅竹马', '画完这朵小花', '刚学了画夜景']) {
      expect(content).toContain(word);
    }
    for (const word of ['洗浴换衣', '烤饼', '其他角色目标', '明早出发', '夜跑', '下周新建', '以前画完了',
      '晚间甜品', '他人午餐', '我的奶茶', '明天早餐', '旧召回', '已关月份', '未来记忆', '手帐封面', '水果照片']) {
      expect(content).not.toContain(word);
    }
    expect(result).toMatchObject({ room: 'study', awarenessDetected: true, imagePrompt: 'holding brush',
      monitorDescription: '他夹着画笔，嘴角轻轻抬起。', awarenessReply: '阿圆，想看看这幅画吗？' });
    expect(DB.getAgreementsByCharId).toHaveBeenCalledWith('a');
    expect(DB.getAssetRaw).toHaveBeenCalledWith('meal_book_v1');
  });

  it('未开启日程、未授权的聊天与未来消息不进入请求，自动选房可识别新房间', async () => {
    const request = model({ room: '暖房', roomAliases: ['花房'], keepRoom: false });
    vi.mocked(DB.getAssetRaw).mockImplementation(async key => key === 'mp_hwm_v1_a' ? { msgId: 1 } : undefined);
    const result = await generateMonitorText({
      ...opts, character: { ...char, scheduleFeatureEnabled: false, contextRangeMode: 'adaptive', autoArchiveEnabled: true },
      messages: [
        msg(1, '归档记录'), msg(2, '过界记录', { charId: 'b' }), msg(3, '群聊记录', { groupId: 'g' }),
        msg(4, '尚未发生', { timestamp: now + 1 }), msg(5, '隐藏记录', { metadata: { hidden: true } }),
        msg(6, '旧卡片', { type: 'monitor_card' }), msg(7, '今晚泡茶吧'),
      ],
    });
    const content = String(request.mock.calls[0][1]?.body);
    expect(content).toContain('今晚泡茶吧');
    expect(content).not.toMatch(/归档记录|过界记录|群聊记录|尚未发生|隐藏记录|旧卡片|整理画具/);
    expect(result).toMatchObject({ room: '暖房', roomAliases: ['花房'], keepRoom: false });
  });

  it.each([
    ['never', true, false], ['auto', 'false', false], ['auto', true, true], ['always', false, true],
  ] as const)('察觉开关 %s，模型返回 %s 时实际为 %s', async (awarenessMode, raw, expected) => {
    const request = model({ room: 'study', awarenessDetected: raw, awarenessReply: '小花画好啦！' });
    const result = await generateMonitorText({ ...opts, awarenessMode });
    expect(result.awarenessDetected).toBe(expected);
    expect(result.awarenessReply).toBe(expected ? '小花画好啦！' : '');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('手选固定镜头，即便接口返回其他房间也不重试、不错配', async () => {
    const request = model({ room: '厨房', monitorDescription: '他在厨房。', imagePrompt: 'kitchen' });
    const result = await generateMonitorText({ ...opts, currentRoom: 'study', autoInfer: false });
    expect(request).toHaveBeenCalledTimes(1);
    expect(String(request.mock.calls[0][1]?.body)).toContain('指定房间 study');
    expect(result.room).toBe('书房');
    expect(result.imagePrompt).toContain('书房');
    expect(result.monitorDescription).not.toContain('厨房');
  });

  it('长人设末尾的特殊感知与能力限制能进入同一次请求', async () => {
    const request = model({ room: 'study' });
    const character = { ...char, systemPrompt: '旧事。'.repeat(1100) + '熟睡时感知能力会暂时消失。' };
    await generateMonitorText({ ...opts, character });
    expect(request).toHaveBeenCalledTimes(1);
    expect(String(request.mock.calls[0][1]?.body)).toContain('熟睡时感知能力会暂时消失');
  });

  it('没有文字模型时沿用本地描述，不额外读取食记和计划或调用其他模型', async () => {
    const request = model({});
    const result = await generateMonitorText({ ...opts, api: { ...opts.api, model: '' } });
    expect(request).not.toHaveBeenCalled();
    expect(DB.getAssetRaw).not.toHaveBeenCalled();
    expect(DB.getAgreementsByCharId).not.toHaveBeenCalled();
    expect(result.monitorDescription).toContain('客厅');
  });

  it('本机资料不可用时可以照常抓拍，文字请求失败也只发一次', async () => {
    vi.mocked(DB.getAgreementsByCharId).mockRejectedValue(new Error('缺少计划本'));
    vi.mocked(DB.getAssetRaw).mockRejectedValue(new Error('缺少食记'));
    const request = model({ room: '卧室' });
    expect((await generateMonitorText(opts)).room).toBe('bedroom');
    expect(request).toHaveBeenCalledTimes(1);
    request.mockClear().mockRejectedValue(new Error('断网'));
    await expect(generateMonitorText(opts)).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('角色当地日程', () => {
  const dawn = Date.parse('2026-12-29T10:00Z');
  it('凌晨五点不能用首条日程或因客厅关键词「休息」挤占卧室', async () => {
    const request = model({ room: 'bedroom' });
    await generateMonitorText({ ...opts, now: dawn });
    const body = String(request.mock.calls[0][1]?.body);
    expect(body).toContain('当地 2026-12-29 05:00');
    expect(body).toContain('候选房间 bedroom');
    expect(body).not.toMatch(/烤饼|整理画具|洗浴换衣/);
    const preview = inferMonitorRoom(schedule, opts.messages, opts.rooms, { character: char, now: dawn });
    expect(preview.room.id).toBe('bedroom');
  });

  it('凌晨有明确活动时仍按日程，排除角色或日期错误的日程', () => {
    const sample = { ...schedule, slots: [{ startTime: '04:55', activity: '调色', location: '书房' }] };
    expect(inferMonitorRoom(sample, [], opts.rooms, { character: char, now: dawn }).room.id).toBe('study');
    for (const invalid of [{ charId: 'b' }, { generatedAt: now }, { date: '2026-12-30' }]) {
      expect(getMonitorScheduleContext({ ...sample, ...invalid }, new Date(dawn), char).currentSlot).toBeUndefined();
    }
  });
});
