import { useEffect, useRef } from 'react';
import { useOS } from '../../context/OSContext';
import { getInstantChatPending } from '../../utils/amsgInstantChat';
import { CHAT_GEN_EVENTS } from '../../utils/chatGenEvents';
import { autoMomentCircles, MOMENTS_CHANGED, readMomentSettings } from '../../utils/moments';

// No timers or pushes outside an unlocked, visible phone. Local chat announces
// a committed reply directly. Instant chat shares its delivery event with
// proactive messages, so require a matching foreground conversation first.
export default function MomentsRuntime() {
    const os = useOS();
    const latest = useRef(os);
    latest.current = os;
    useEffect(() => {
        if (!os.isDataLoaded || os.isLocked) return;
        let disposed = false, polling = false;
        const active = new Map<string, AbortController>();
        const pending = new Set<string>();
        const ready = () => !disposed && !document.hidden && navigator.onLine !== false
            && latest.current.isDataLoaded && !latest.current.isLocked;
        const stop = () => {
            pending.clear();
            active.forEach(c => c.abort());
        };
        async function run(id: string, trigger: 'auto' | 'chat') {
            if (!ready() || active.has(id)) return;
            try {
                const settings = await readMomentSettings(id);
                if (settings.mode !== trigger || !settings.presetId || !ready() || active.has(id)) return;
            } catch { return; }
            const controller = new AbortController();
            active.set(id, controller);
            try {
                const { refreshMoments } = await import('../../utils/momentsEngine');
                const { characters, userProfile, apiPresets } = latest.current;
                const char = characters.find(c => c.id === id);
                if (!char || !ready() || controller.signal.aborted) return;
                await refreshMoments({char, user: userProfile, presets: apiPresets, trigger, signal: controller.signal});
            } catch {
                // No fallback to private chat's API. Failed calls consume the cooldown too.
            } finally {
                active.delete(id);
            }
        }
        async function tick() {
            if (!ready() || polling) return;
            polling = true;
            try {
                for (const id of await autoMomentCircles().catch(() => [])) {
                    if (!ready()) break;
                    if (!latest.current.characters.some(c => c.id === id)) continue;
                    await run(id, 'auto');
                }
            } finally { polling = false; }
        }
        const resume = () => { if (ready()) void tick(); else stop(); };
        const started = (e: Event) => {
            const id = (e as CustomEvent).detail?.charId;
            if (id && ready()) pending.add(id);
        };
        const finished = (e: Event) => {
            const id = (e as CustomEvent).detail?.charId;
            if (!getInstantChatPending(id)) pending.delete(id);
        };
        const arrived = (e: Event) => {
            const id = (e as CustomEvent).detail?.charId;
            if (!id || !pending.has(id)) return;
            if (e.type === 'active-msg-received') {
                // activeMsgRuntime clears the pending UUID immediately after
                // broadcasting the last committed segment of this exact reply.
                if (!getInstantChatPending(id)) return;
                queueMicrotask(() => {
                    if (!getInstantChatPending(id) && pending.delete(id)) void run(id, 'chat');
                });
            } else if (pending.delete(id)) void run(id, 'chat');
        };
        const changed = (e: Event) => {
            const id = (e as CustomEvent).detail?.charId;
            if (id) void run(id, 'auto');
        };
        const timer = window.setInterval(resume, 5 * 60_000);
        window.addEventListener('online', resume);
        window.addEventListener('offline', stop);
        window.addEventListener('pageshow', resume);
        document.addEventListener('visibilitychange', resume);
        window.addEventListener(CHAT_GEN_EVENTS.replyStart, started);
        window.addEventListener(CHAT_GEN_EVENTS.replyEnd, finished);
        window.addEventListener(CHAT_GEN_EVENTS.replyArrived, arrived);
        window.addEventListener('active-msg-received', arrived);
        window.addEventListener(MOMENTS_CHANGED, changed);
        resume();
        return () => {
            disposed = true;
            stop();
            window.clearInterval(timer);
            window.removeEventListener('online', resume);
            window.removeEventListener('offline', stop);
            window.removeEventListener('pageshow', resume);
            document.removeEventListener('visibilitychange', resume);
            window.removeEventListener(CHAT_GEN_EVENTS.replyStart, started);
            window.removeEventListener(CHAT_GEN_EVENTS.replyEnd, finished);
            window.removeEventListener(CHAT_GEN_EVENTS.replyArrived, arrived);
            window.removeEventListener('active-msg-received', arrived);
            window.removeEventListener(MOMENTS_CHANGED, changed);
        };
    }, [os.isDataLoaded, os.isLocked, os.apiPresets]);
    return null;
}
