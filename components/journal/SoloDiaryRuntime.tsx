import { useEffect, useRef } from 'react';
import { useOS } from '../../context/OSContext';
import {
    diaryDateAt, generateSoloDiary, readSoloDiaries, readSoloDiarySettings,
    resolveDiaryApi, SOLO_DIARY_EVENT,
} from '../../utils/soloDiary';
import {
    diaryAutomationState, isAutomaticDiaryRule, writeDiaryRuntimeStatus, SOLO_DIARY_CHECK,
} from '../../utils/soloDiaryAutomation';

/** Runs while the phone is unlocked, whether or not the journal is open. */
export default function SoloDiaryRuntime() {
    const os = useOS();
    const latest = useRef(os);
    latest.current = os;

    useEffect(() => {
        let busy = false, pending = false, disposed = false;
        const ready = () => !disposed && !document.hidden && navigator.onLine !== false
            && latest.current.isDataLoaded && !latest.current.isLocked;
        // Cache local decisions, not diary contents. Avoid rereading history on each
        // focus, timer and diary event. The persisted ledger owns paid-request claims.
        const checked = new Map<string, string>();

        async function tick() {
            if (!ready()) return;
            if (busy) { pending = true; return; }
            busy = true;
            try {
                const settings = readSoloDiarySettings();
                const configured = resolveDiaryApi(settings, latest.current.apiPresets);
                for (const char of latest.current.characters) {
                    if (!ready()) break;
                    const { id } = char;
                    const rule = settings.rules[id];
                    if (!isAutomaticDiaryRule(rule)) { checked.delete(id); continue; }
                    if (!configured) {
                        if (checked.get(id) !== 'no-api') {
                            checked.set(id, 'no-api');
                            writeDiaryRuntimeStatus(id, '请在日记设置里选择可用的独立 API 方案');
                        }
                        continue;
                    }

                    const now = new Date();
                    const date = diaryDateAt(char, rule.endTime, now);
                    const key = [rule.mode, rule.endTime, rule.enabledAt, date].join('/');
                    if (checked.get(id) === key) continue;
                    try {
                        let state = diaryAutomationState(char, rule, {}, now);
                        if (state.due) state = diaryAutomationState(char, rule, await readSoloDiaries(id), now);
                        if (!ready()) break;
                        if (!state.due) {
                            checked.set(id, key);
                            writeDiaryRuntimeStatus(id, state.message);
                            continue;
                        }
                        const material = rule.mode === 'inspired'
                            ? await (await import('../../utils/soloDiaryMaterial')).collectDiaryMaterial(char, latest.current.userProfile, date, now)
                            : undefined;
                        // A reader may lock the phone, change settings or remove a
                        // character while the local history is being collected.
                        if (!ready()) break;
                        const current = latest.current.characters.find(c => c.id === id);
                        const fresh = readSoloDiarySettings();
                        const active = fresh.rules[id];
                        if (!current || !isAutomaticDiaryRule(active) || active.mode !== rule.mode
                            || active.enabledAt !== rule.enabledAt || active.endTime !== rule.endTime
                            || date !== diaryDateAt(current, active.endTime)) continue;
                        const api = resolveDiaryApi(fresh, latest.current.apiPresets);
                        if (!api) continue;
                        checked.set(id, key);
                        if (material && !material.inspired) {
                            writeDiaryRuntimeStatus(id, `${date} 是平常的一天，这页留白`);
                            continue;
                        }
                        writeDiaryRuntimeStatus(id, state.message);
                        await generateSoloDiary(current, latest.current.userProfile, api, date, false, material);
                        if (!disposed) {
                            const result = diaryAutomationState(current, active, await readSoloDiaries(id), now);
                            writeDiaryRuntimeStatus(id, result.message);
                        }
                    } catch {
                        checked.set(id, key);
                        writeDiaryRuntimeStatus(id, `${date} 这页没能写完，请打开日记查看，未自动重试`);
                    }
                }
            } finally {
                busy = false;
                if (pending) { pending = false; void tick(); }
            }
        }

        const wake = () => void tick();
        const check = (event: Event) => {
            const id = (event as CustomEvent<{ characterId?: string }>).detail?.characterId;
            if (id) checked.delete(id);
            else checked.clear();
            wake();
        };
        const events = [SOLO_DIARY_EVENT, 'focus', 'pageshow', 'online'];
        for (const name of events) window.addEventListener(name, wake);
        window.addEventListener(SOLO_DIARY_CHECK, check);
        document.addEventListener('visibilitychange', wake);
        const interval = setInterval(wake, 60_000);
        wake();
        return () => {
            disposed = true;
            clearInterval(interval);
            for (const name of events) window.removeEventListener(name, wake);
            window.removeEventListener(SOLO_DIARY_CHECK, check);
            document.removeEventListener('visibilitychange', wake);
        };
    }, []);
    return null;
}
