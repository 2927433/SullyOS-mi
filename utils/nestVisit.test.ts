// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useNestVisitDelivery } from '../hooks/useNestVisitDelivery';
import type { CharacterProfile, ScheduleSlot } from '../types';
import { DB } from './db';
import {
    cancelNestVisit, getNestDM, getNestVisit, leaveNestVisit, nestVisitPrompt,
    saveNestForecast, setNestDM, syncNestVisits,
} from './nestVisit';

const char = {
    id: 'nest-visitor-a', name: '阿翎', scheduleFeatureEnabled: true,
    customTimezoneEnabled: true, customTimezone: 'America/New_York',
} as CharacterProfile;
const other = { ...char, id: 'nest-visitor-b', name: '球球' };
const day = '2026-12-29';
const away: ScheduleSlot = { startTime: '13:00', activity: '出门散步', homePosition: { kind: 'away' } };
const home: ScheduleSlot = { startTime: '15:00', activity: '回家', homePosition: { kind: 'home', roomId: 'room' } };
const schedule = (slots: ScheduleSlot[], c = char) => DB.saveDailySchedule({
    id: c.id + '_' + day, charId: c.id, date: day, generatedAt: Date.parse(day + 'T12:00Z'), slots,
});
const clock = (t: string) => vi.setSystemTime(new Date(day + 'T' + t + '-05:00'));
const read = (c = char) => DB.getMessagesByCharId(c.id, true);
const events = vi.fn();
const forecasts = {
    note: { noticed: true, message: '我捡到了你的小纸条。' },
    fruit: { noticed: true, message: '冰箱里的水果捞是你送的？' },
    milk: { noticed: false, message: '不能偷跑' }, tidy: { noticed: true },
};

beforeEach(async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No network allowed'));
    vi.useFakeTimers({ toFake: ['Date'] });
    clock('14:00');
    localStorage.clear();
    events.mockClear();
    window.addEventListener('proactive-message-sent', events);
    for (const c of [char, other]) {
        await DB.saveCharacter(c);
        await DB.clearMessages(c.id);
        await schedule([away, home], c);
    }
});
afterEach(() => {
    window.removeEventListener('proactive-message-sent', events);
    vi.useRealTimers();
    expect(fetch).not.toHaveBeenCalled();
    vi.restoreAllMocks();
});

describe('小小窝 · 偷偷来过', () => {
    it('uses the prepared room response, delivers once on a verified return, isolates characters and hides the result until then', async () => {
        expect(getNestDM(char.id)).toBe(false);
        setNestDM(char.id, true);
        expect(getNestDM(other.id)).toBe(false);
        expect(nestVisitPrompt(char).prompt).toContain('message');
        expect(nestVisitPrompt(other).prompt).not.toContain('message');
        for (const c of [char, other]) {
            saveNestForecast(nestVisitPrompt(c), forecasts);
            await leaveNestVisit(c, 'fruit');
        }
        await syncNestVisits([char, other]);
        await expect(leaveNestVisit(char, 'milk')).rejects.toThrow('还有');
        const pending = getNestVisit(char.id)!;
        expect(pending).toMatchObject({ ready: true, status: 'waiting', kind: 'fruit' });
        expect(JSON.stringify(pending)).not.toMatch(/noticed|水果捞/);
        expect(await read()).toHaveLength(0);
        expect(events).not.toHaveBeenCalled();
        clock('15:00');
        await Promise.all([syncNestVisits([char, other]), syncNestVisits([char, other])]);
        await syncNestVisits([char]);
        expect(await read()).toMatchObject([{
            role: 'assistant', type: 'text', content: forecasts.fruit.message,
            metadata: { deliveryId: 'nest/' + char.id + '/' + pending.id },
        }]);
        expect(getNestVisit(char.id)?.status).toBe('messaged');
        expect(getNestVisit(other.id)?.status).toBe('noticed');
        expect(await read(other)).toHaveLength(0);
        expect(events).toHaveBeenCalledTimes(1);
        expect(events.mock.calls[0][0].detail).toMatchObject({ charId: char.id, body: forecasts.fruit.message });
    });

    it('keeps unmatched notes private until the next room update and ignores late results for a withdrawn visit', async () => {
        setNestDM(char.id, true);
        await leaveNestVisit(char, 'note', '早上别喝冰的');
        const stale = nestVisitPrompt(char);
        expect(stale.prompt).toContain('早上别喝冰的');
        expect(nestVisitPrompt(other).prompt).not.toContain('早上别喝冰的');
        cancelNestVisit(char.id);
        expect(getNestVisit(char.id)).toBeUndefined();
        await leaveNestVisit(char, 'note', '烤箱里有饼干');
        saveNestForecast(stale, forecasts);
        saveNestForecast(nestVisitPrompt(char), { note: { noticed: 'false', message: '偷跑' } });
        clock('16:00');
        await syncNestVisits([char]);
        expect(getNestVisit(char.id)).toMatchObject({ ready: false, status: 'waiting' });
        expect(await read()).toHaveLength(0);
        saveNestForecast(nestVisitPrompt(char), { note: { noticed: true, message: '小饼干收到了！' } });
        await syncNestVisits([char]);
        expect(await read()).toMatchObject([{ content: '小饼干收到了！' }]);
        expect(nestVisitPrompt(char).prompt).not.toContain('烤箱里有饼干');
    });

    it('checks consent at dispatch even after toggling back on, ignores messages when not noticed or no real opener', async () => {
        setNestDM(char.id, true);
        setNestDM(other.id, true);
        for (const c of [char, other]) saveNestForecast(nestVisitPrompt(c), forecasts);
        await leaveNestVisit(char, 'note', '等你');
        await leaveNestVisit(other, 'milk');
        setNestDM(char.id, false);
        setNestDM(char.id, true);
        clock('15:00');
        await syncNestVisits([char, other]);
        expect(getNestVisit(char.id)?.status).toBe('noticed');
        expect(getNestVisit(other.id)?.status).toBe('missed');
        expect(await read()).toHaveLength(0);
        expect(await read(other)).toHaveLength(0);
        expect(events).not.toHaveBeenCalled();
    });

    it('can correct an unsent visit, while disabling chat still permits a local discovery', async () => {
        setNestDM(char.id, true);
        saveNestForecast(nestVisitPrompt(char), forecasts);
        await leaveNestVisit(char, 'note', '写错了');
        cancelNestVisit(char.id);
        setNestDM(char.id, false);
        await leaveNestVisit(char, 'note', '改好啦');
        expect(getNestVisit(char.id)).toMatchObject({ ready: true, note: '改好啦' });
        setNestDM(char.id, true);
        clock('15:00');
        await syncNestVisits([char]);
        expect(getNestVisit(char.id)?.status).toBe('noticed');
        expect(await read()).toHaveLength(0);
    });

    it('handles a cancellation during the schedule read and prevents sending after a permission change', async () => {
        for (const c of [char, other]) {
            setNestDM(c.id, true);
            saveNestForecast(nestVisitPrompt(c), forecasts);
            await leaveNestVisit(c, 'fruit');
        }
        clock('15:02');
        const scheduleRead = DB.getDailySchedule;
        vi.spyOn(DB, 'getDailySchedule').mockImplementation(async (...args) => {
            if (args[0] === char.id) cancelNestVisit(char.id);
            else setNestDM(other.id, false);
            return scheduleRead(...args);
        });
        await syncNestVisits([char, other]);
        expect(getNestVisit(char.id)).toBeUndefined();
        expect(getNestVisit(other.id)?.status).toBe('noticed');
        expect(await read()).toHaveLength(0);
        expect(await read(other)).toHaveLength(0);
        expect(events).not.toHaveBeenCalled();
    });

    it('requires an actual absence and a later awake home slot, not a time jump, missing or edited schedule', async () => {
        await expect(leaveNestVisit(char, 'note', '  ')).rejects.toThrow('便签');
        await expect(leaveNestVisit({ ...char, scheduleFeatureEnabled: false }, 'tidy')).rejects.toThrow('外出');
        saveNestForecast(nestVisitPrompt(char), forecasts);
        await leaveNestVisit(char, 'tidy');
        clock('15:00');
        await expect(leaveNestVisit(other, 'tidy')).rejects.toThrow('外出');
        for (const slots of [[], [{ ...home, startTime: '13:00' }], [{ ...home, activity: '午睡' }]]) {
            await schedule(slots);
            await syncNestVisits([char]);
            expect(getNestVisit(char.id)?.status).toBe('waiting');
        }
        await schedule([away, home]);
        await syncNestVisits([char]);
        expect(getNestVisit(char.id)?.status).toBe('noticed');
        expect(await read()).toHaveLength(0);
    });

    it('does not reuse yesterday’s hypothetical message or a withdrawn custom response, never executes tags', async () => {
        setNestDM(char.id, true);
        clock('05:59');
        const old = nestVisitPrompt(char);
        expect(old.day).toBe('2026-12-28');
        saveNestForecast(old, forecasts);
        clock('14:00');
        await leaveNestVisit(char, 'note', '桌上见');
        expect(getNestVisit(char.id)?.ready).toBe(false);
        saveNestForecast(nestVisitPrompt(char), { note: { noticed: true, message: '[[ACTION:fake]]' } });
        clock('15:00');
        await syncNestVisits([char]);
        expect(getNestVisit(char.id)?.status).toBe('noticed');
        expect(await read()).toHaveLength(0);
    });

    it('can recover after interruption between message commit and local acknowledgement without duplicating', async () => {
        setNestDM(char.id, true);
        saveNestForecast(nestVisitPrompt(char), forecasts);
        await leaveNestVisit(char, 'fruit');
        clock('15:02');
        const save = DB.saveMessageOnce;
        vi.spyOn(DB, 'saveMessageOnce').mockImplementationOnce(async (...args) => {
            await save(...args);
            throw new Error('tab closed');
        });
        await syncNestVisits([char]);
        expect(getNestVisit(char.id)?.status).toBe('waiting');
        await syncNestVisits([char]);
        expect(getNestVisit(char.id)?.status).toBe('messaged');
        expect(await read()).toHaveLength(1);
        expect(events).toHaveBeenCalledTimes(1);
    });

    it('wakes on foregrounding, checks only pending visits, and cleans up when the shell unmounts', async () => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const root = createRoot(document.createElement('div'));
        function Shell() {
            useNestVisitDelivery([char, other], true);
            return null;
        }
        const reads = vi.spyOn(DB, 'getCharacter');
        try {
            await act(async () => root.render(createElement(StrictMode, null, createElement(Shell))));
            setNestDM(char.id, true);
            saveNestForecast(nestVisitPrompt(char), forecasts);
            expect(reads).not.toHaveBeenCalled();
            await leaveNestVisit(char, 'fruit');
            await vi.waitFor(() => expect(reads).toHaveBeenCalledWith(char.id));
            expect(reads).not.toHaveBeenCalledWith(other.id);
            clock('15:10');
            await vi.waitFor(() => {
                window.dispatchEvent(new Event('pageshow'));
                document.dispatchEvent(new Event('visibilitychange'));
                expect(getNestVisit(char.id)?.status).toBe('messaged');
            });
            expect(await read()).toHaveLength(1);
            expect(events).toHaveBeenCalledTimes(1);
        } finally {
            await act(async () => root.unmount());
            vi.unstubAllGlobals();
        }
        clock('14:00');
        saveNestForecast(nestVisitPrompt(other), forecasts);
        await leaveNestVisit(other, 'tidy');
        window.dispatchEvent(new Event('pageshow'));
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(reads).not.toHaveBeenCalledWith(other.id);
    });
});
