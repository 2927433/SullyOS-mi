export type PlanLifePreferences = { mode: 'chat' | 'schedule' | 'auto'; presetId: string; allowCreate?: boolean };
export const PLAN_LIFE_SETTINGS = 'sully:plan-life-settings';
const key = (id: string) => 'sully:plan-life:' + id;
export const planLifeLedger = (id: string) => 'plan-life-review:' + id;

export function readPlanLifeSettings(id: string): Required<PlanLifePreferences> & { since: number; createSince: number; revision: string } {
    try {
        const p = JSON.parse(localStorage.getItem(key(id)) || 'null');
        if ((p?.mode === 'schedule' || p?.mode === 'auto') && typeof p.presetId === 'string'
            && p.presetId && Number.isFinite(p.since) && typeof p.revision === 'string') {
            const allowCreate = p.mode === 'auto' && p.allowCreate === true && Number.isFinite(p.createSince);
            return { mode: p.mode, presetId: p.presetId, since: p.since, revision: p.revision,
                allowCreate, createSince: allowCreate ? p.createSince : 0 };
        }
    } catch { /* Missing or invalid settings never enable paid calls. */ }
    return { mode: 'chat', presetId: '', since: 0, revision: '', allowCreate: false, createSince: 0 };
}

export function getPlanLifePreferences(id: string): PlanLifePreferences {
    const { mode, presetId, allowCreate } = readPlanLifeSettings(id);
    return { mode, presetId, allowCreate };
}

export function savePlanLifePreferences(id: string, prefs: PlanLifePreferences): void {
    if (!id) throw new Error('请选择角色');
    if (prefs.mode === 'chat') {
        localStorage.removeItem(key(id));
    } else {
        if (!prefs.presetId?.trim() || !['auto', 'schedule'].includes(prefs.mode)) throw new Error('请选择独立 API 方案');
        const previous = readPlanLifeSettings(id);
        const sameReview = prefs.mode === previous.mode && prefs.presetId === previous.presetId;
        const allowCreate = prefs.mode === 'auto' && prefs.allowCreate === true;
        if (sameReview && allowCreate === previous.allowCreate) return;
        // A new opt-in must not enable creation for days before it. Keep the review window and budget separate.
        const now = Date.now();
        localStorage.setItem(key(id), JSON.stringify({
            mode: prefs.mode, presetId: prefs.presetId, since: sameReview ? previous.since : now,
            allowCreate, createSince: allowCreate ? now : 0, revision: crypto.randomUUID(),
        }));
    }
    window.dispatchEvent(new Event(PLAN_LIFE_SETTINGS));
}
