import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canDelete, changeMonitorReplay, isFavorite, isShared, mergeMonitorReplay, readMonitorReplay,
  replayKey, writeMonitorReplay, type MonitorSnapshot,
} from './monitorReplay';

const key = 'sully:monitor-replay:cat';
const stored = new Map<string, string>();
const photo = (at: number, extra = {}, charId = 'cat'): MonitorSnapshot => ({
  id: -at, charId, type: 'monitor_card', role: 'assistant', content: '监控抓拍', timestamp: at,
  metadata: { monitor: { room: 'study', capturedAt: at, status: 'replay', shared: false, ...extra } },
});

beforeEach(() => {
  stored.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => stored.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('monitor replay archive', () => {
  it('reads the existing album, repairs escaped text and supports legacy card names', () => {
    stored.set(key, JSON.stringify([photo(1, {
      description: '卧室\\n\\\\n小猫在睡觉。', roomName: '卧室\\r', imageToken: 'asset:img',
      reason: '线索\\n', imagePrompt: 'cat\\n', awarenessReply: '醒了\\r\\n',
    })]));
    expect(readMonitorReplay('cat')[0].metadata.monitor).toMatchObject({
      description: '卧室 小猫在睡觉。', roomLabel: '卧室', image: 'asset:img',
      reason: '线索', imagePrompt: 'cat', awarenessReply: '醒了',
    });
  });

  it('keeps all existing records beyond the old 60-photo cap', () => {
    const rows = Array.from({ length: 100 }, (_, i) => photo(100 - i));
    writeMonitorReplay('cat', rows);
    changeMonitorReplay('cat', [rows[99]], 'favorite');
    writeMonitorReplay('cat', [photo(101), ...readMonitorReplay('cat')]);
    const reloaded = readMonitorReplay('cat');
    expect(reloaded).toHaveLength(101);
    expect(reloaded.filter(isFavorite).map(replayKey)).toEqual(['1']);
  });

  it('merges by capture rather than share time, preserving a local favorite and ignoring stale chat flags', () => {
    const local = photo(5, { favorite: true });
    const card = { ...photo(5), id: 12, timestamp: 80 };
    const older = { ...photo(1, { favorite: true }), id: 18, timestamp: 90 };
    const album = mergeMonitorReplay('cat', [card, older, card], [local, photo(10)]);
    expect(album.map(replayKey)).toEqual(['10', '5', '1']);
    expect(album.map(isFavorite)).toEqual([false, true, false]);
    expect(album.map(isShared)).toEqual([false, true, true]);
    expect(isShared(local)).toBe(false);
  });

  it('limits chat imports, selections and writes to the active character’s private monitor cards', () => {
    const other = photo(1, {}, 'bear');
    const local = photo(1);
    writeMonitorReplay('cat', [local]);
    writeMonitorReplay('bear', [other]);
    const album = mergeMonitorReplay('cat', [
      other, { ...photo(3), groupId: 'friends' }, { ...photo(2), type: 'text' },
    ], [local, other]);
    expect(album).toEqual([local]);
    expect(() => writeMonitorReplay('cat', [other])).toThrow();
    expect(changeMonitorReplay('cat', [other], 'delete')).toHaveLength(1);
    changeMonitorReplay('cat', [local], 'favorite');
    expect(isFavorite(readMonitorReplay('bear')[0])).toBe(false);
    expect(isFavorite(readMonitorReplay('cat')[0])).toBe(true);
  });

  it('supports batch favorite and unfavorite, including photos only in older chat history', () => {
    const local = photo(1);
    const card = { ...photo(2), id: 77 };
    writeMonitorReplay('cat', [local]);
    const selected = mergeMonitorReplay('cat', [card], [local]);
    const saved = changeMonitorReplay('cat', [...selected, card], 'favorite');
    expect(saved.map(isFavorite)).toEqual([true, true]);
    const updated = changeMonitorReplay('cat', saved, 'unfavorite');
    expect(updated.map(isFavorite)).toEqual([false, false]);
    expect(updated.map(canDelete)).toEqual([true, false]);
    expect(changeMonitorReplay('cat', updated, 'delete').map(replayKey)).toEqual(['2']);
    expect(card.metadata.monitor.favorite).toBeUndefined();
  });

  it('protects both persisted favorites and shares discovered after the selection was made', () => {
    const selected = [photo(1), photo(2), photo(3), photo(4), photo(5, { shared: true })];
    writeMonitorReplay('cat', [photo(1, { favorite: true }), photo(2, { status: 'live' }), photo(3), photo(4), photo(5)]);
    const result = changeMonitorReplay('cat', selected, 'delete');
    expect(result.map(replayKey)).toEqual(['1', '2', '5']);
    expect(readMonitorReplay('cat').map(replayKey)).toEqual(['1', '2', '5']);
  });

  it('does not resurrect a local photo deleted in another tab', () => {
    expect(changeMonitorReplay('cat', [photo(4)], 'favorite')).toEqual([]);
  });

  it('keeps unknown records intact when editing recognized captures', () => {
    const unknown = { otherFormat: true };
    stored.set(key, JSON.stringify([unknown, photo(1)]));
    changeMonitorReplay('cat', [photo(1)], 'delete');
    expect(JSON.parse(stored.get(key)!)).toEqual([unknown]);
  });

  it.each(['{', '{}'])('refuses to overwrite an unreadable archive %j', raw => {
    stored.set(key, raw);
    expect(() => readMonitorReplay('cat')).toThrow();
    expect(() => writeMonitorReplay('cat', [photo(9)])).toThrow();
    expect(stored.get(key)).toBe(raw);
  });

  it('surfaces quota failures without pretending to save or altering the selection', () => {
    const original = photo(5);
    writeMonitorReplay('cat', [original]);
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(() => changeMonitorReplay('cat', [original], 'favorite')).toThrow('quota');
    expect(isFavorite(original)).toBe(false);
    expect(isFavorite(readMonitorReplay('cat')[0])).toBe(false);
  });
});
