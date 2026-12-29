export type PlanLifePreferences = { mode: 'chat' | 'schedule' | 'auto'; presetId: string };
export const PLAN_LIFE_SETTINGS = 'sully:plan-life-settings';
const key = (id: string) => 'sully:plan-life:' + id;
export const planLifeLedger = (id: string) => 'plan-life-review:' + id;

export function readPlanLifeSettings(id: string): PlanLifePreferences & { since: number; revision: string } {
    try {
        const p = JSON.parse(localStorage.getItem(key(id)) || 'null');
        if ((p?.mode === 'schedule' || p?.mode === 'auto') && typeof p.presetId === 'string'
            && p.presetId && Number.isFinite(p.since) && typeof p.revision === 'string') {
            return { mode: p.mode, presetId: p.presetId, since: p.since, revision: p.revision };
        }
    } catch { /* Missing or invalid settings never enable paid calls. */ }
    return { mode: 'chat', presetId: '', since: 0, revision: '' };
}

export function getPlanLifePreferences(id: string): PlanLifePreferences {
    const { mode, presetId } = readPlanLifeSettings(id);
    return { mode, presetId };
}

export function savePlanLifePreferences(id: string, prefs: PlanLifePreferences): void {
    if (!id) throw new Error('请选择角色');
    if (prefs.mode === 'chat') {
        localStorage.removeItem(key(id));
    } else {
        if (!prefs.presetId?.trim() || !['auto', 'schedule'].includes(prefs.mode)) throw new Error('请选择独立 API 方案');
        const previous = readPlanLifeSettings(id);
        if (prefs.mode === previous.mode && prefs.presetId === previous.presetId) return;
        // Only the preset ID is stored here. Changing mode never resets the daily budget.
        localStorage.setItem(key(id), JSON.stringify({
            mode: prefs.mode, presetId: prefs.presetId, since: Date.now(), revision: crypto.randomUUID(),
        }));
    }
    window.dispatchEvent(new Event(PLAN_LIFE_SETTINGS));
}
