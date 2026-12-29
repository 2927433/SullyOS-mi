import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import { DB } from './db';
import { defaultNaiState, NAI_ASSET_ID } from './nai';
import { captureMonitor, sendMonitorReaction, sendMonitorCard } from './monitorCapture';
import { frameInfo, groupFrames, roomPreview } from './monitorAlbum';
import { getMonitorRoomsForCharacter, LEGACY_MONITOR_ROOMS } from './monitorRooms';
import type { MonitorSnapshot } from './monitorReplay';

vi.mock(import('./blobRef'), async original => ({ ...await original(), putImageBlob: async () => 'blobref:photo' }));

const now = Date.parse('2026-01-02T04:59:59Z');
const character: CharacterProfile = {
  id: 'cat', name: '阿葵', avatar: '', description: '', systemPrompt: '警觉', memories: [],
  customTimezoneEnabled: true, customTimezone: 'America/New_York',
  monitorConfig: { awarenessAction: 'proactive' },
};
const options = () => ({
  character, rooms: LEGACY_MONITOR_ROOMS, userProfile: { name: '木木', avatar: '', bio: '' },
  api: { apiKey: 'test', baseUrl: 'https://monitor.invalid/v1', model: 'test' },
  onNewRoom: vi.fn(room => room), onFallback: vi.fn(),
});
function record(capturedAt: number, fields: Record<string, unknown> = {}): MonitorSnapshot {
  return { id: -capturedAt, timestamp: capturedAt, charId: 'cat', type: 'monitor_card', role: 'assistant', content: '抓拍',
    metadata: { monitor: { image: 'blobref:test', roomLabel: '厨房', capturedAt, status: 'replay', ...fields } } };
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(now);
  vi.spyOn(DB, 'saveMessage').mockResolvedValue(46);
  vi.spyOn(DB, 'getDailySchedule').mockResolvedValue(null);
  vi.spyOn(DB, 'getRecentMessagesByCharId').mockResolvedValue([]);
  vi.spyOn(DB, 'getAgreementsByCharId').mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe('监控从抓拍到私聊', () => {
  it.each(['nai', 'gpt'] as const)('%s 一次文字、一次单图，保留后的察觉消息和手动分享不再调模型', async provider => {
    const state = defaultNaiState();
    state.provider = provider;
    state.connection.apiKey = 'mock';
    state.gptImage = { mode: 'compatible', compatible: { model: 'gpt-image', apiKey: 'mock', baseUrl: 'https://image.invalid/v1' } } as typeof state.gptImage;
    state.characters.cat = { positive: 'short hair', negative: '', presetId: '', auto: false, includeUser: true };
    vi.spyOn(DB, 'getAssetRaw').mockImplementation(async k => k === NAI_ASSET_ID ? state : undefined);
    const calls = vi.spyOn(globalThis, 'fetch').mockImplementation(async url => {
      if (String(url).endsWith('/chat/completions')) {
        vi.mocked(Date.now).mockReturnValue(now + 5000);
        return Response.json({ choices: [{ message: { content: JSON.stringify({
          room: 'study', monitorDescription: '他抬了一下眉。', imagePrompt: 'at desk', awarenessDetected: true, awarenessReply: '还醒着？',
        }) } }] });
      }
      return provider === 'gpt' ? Response.json({ data: [{ b64_json: 'iVBORw==' }] })
        : new Response(new Blob(['mock'], { type: 'image/png' }));
    });
    const input = options();
    const pending = await captureMonitor(input);
    expect(input.onFallback).not.toHaveBeenCalled();
    expect(pending.metadata.monitor).toMatchObject({
      room: 'study', roomLabel: '书房', image: 'blobref:photo', status: 'pending', captureDate: '2026-01-01', captureTime: '23:59:59',
    });
    expect(calls.mock.calls.map(call => call[0])).toEqual(['https://monitor.invalid/v1/chat/completions',
      provider === 'gpt' ? 'https://image.invalid/v1/images/generations' : 'https://image.novelai.net/ai/generate-image']);
    const image = JSON.parse(String(calls.mock.calls[1][1]?.body));
    expect(image.n ?? image.parameters?.n_samples).toBe(1);
    expect(image.prompt ?? image.input).toContain('at desk');
    expect(await sendMonitorReaction(character, pending)).toBe(false);
    await expect(sendMonitorCard('cat', pending)).rejects.toThrow();
    expect(DB.saveMessage).not.toHaveBeenCalled();
    const saved = record(now, { ...pending.metadata.monitor, status: 'replay', favorite: true });
    expect(await sendMonitorReaction(character, saved)).toBe(true);
    expect(DB.saveMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'text', role: 'assistant', content: '还醒着？' }));
    const shared = await sendMonitorCard('cat', saved);
    expect(shared).toMatchObject({ type: 'monitor_card', role: 'user', timestamp: now + 5000, metadata: { monitor: {
      capturedAt: now, description: '他抬了一下眉。', image: 'blobref:photo', shared: true,
    } } });
    for (const k of ['favorite','imagePrompt','awarenessReply']) expect(shared.metadata.monitor).not.toHaveProperty(k);
    expect(calls).toHaveBeenCalledTimes(2);
  });

  it('不跨角色分享、主动通知须经允许', async () => {
    const saved = record(now, { awarenessDetected: true, awarenessReply: '晚安' });
    await expect(sendMonitorCard('other', saved)).rejects.toThrow();
    expect(await sendMonitorReaction({ ...character, monitorConfig: {} }, saved)).toBe(false);
    expect(await sendMonitorReaction({ ...character, id: 'other' }, saved)).toBe(false);
    expect(await sendMonitorReaction(character, record(now, { awarenessDetected: false, awarenessReply: '错误' }))).toBe(false);
    expect(DB.saveMessage).not.toHaveBeenCalled();
  });

  it('缺少外貌时提前停止，不消费文字请求', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected'));
    vi.spyOn(DB, 'getAssetRaw').mockResolvedValue(null);
    await expect(captureMonitor(options())).rejects.toThrow('外貌');
    expect(request).not.toHaveBeenCalled();
  });
});

describe('房间和相册', () => {
  it('缩略图只取最近的有图记录，日期、察觉、收藏和房间可以组合筛选', () => {
    const frames = [record(now, { image: '' }), record(now - 1, { roomLabel: '卧室' }),
      record(now - 2, { favorite: true }), record(now - 86400000, { awarenessDetected: true })].map(s => frameInfo(s, character));
    expect(roomPreview(frames, LEGACY_MONITOR_ROOMS[3])).toBe(frames[2]);
    expect(roomPreview(frames, LEGACY_MONITOR_ROOMS[0])).toBeUndefined();
    expect(groupFrames(frames, 'all', '', '').map(([day]) => day)).toEqual(['2026-01-01','2025-12-31']);
    expect(groupFrames(frames, 'favorites', '厨房', '2026-01-01')[0][1]).toEqual([frames[2]]);
    expect(groupFrames(frames, 'detected', '', '')[0][1]).toEqual([frames[3]]);
    expect(groupFrames(frames, 'detected', '卧室', '')).toEqual([]);
  });
  it('从房间册移除家园镜头后不重复添加，不改家园', () => {
    const owner = { id: 'cat', home3D: { rooms: [{ id: 'a', name: '厨房' }, { id: 'b', name: '书房' }] },
      monitorConfig: { rooms: [{ id: 'a', name: '厨房', enabled: false }] } };
    expect(getMonitorRoomsForCharacter(owner).map(r => r.name)).toEqual(['书房']);
    expect(owner.home3D.rooms).toHaveLength(2);
  });
});
