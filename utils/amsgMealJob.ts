/** 吃咩后台任务的浏览器 / Worker 共用契约。绝对时间只用于调度，餐次以角色当地日期为准。 */
export const MEAL_JOB_KIND = 'meal-journal';
export const mealInputKey = (id: string) => 'meal:' + id;
export const mealHistoryKey = (id: string) => 'meal-history:' + id;
export const MEAL_SLOT = /^\d{4}-\d{2}-\d{2}@(06|11|15|18|22)$/;
export const MEAL_FIRE_MINUTE = 30;
export const MEAL_END_MINUTE = 45;

export interface MealJobInput {
  charId: string;
  epoch: string;
  tzId: string;
  background: string;
  slots: string[];
}

export function parseMealJobInput(text: string): MealJobInput | null {
  try {
    const job = JSON.parse(text);
    if (typeof job?.charId !== 'string' || !job.charId || typeof job.epoch !== 'string' || !job.epoch
      || typeof job.tzId !== 'string' || !job.tzId || typeof job.background !== 'string' || !job.background
      || !Array.isArray(job.slots) || !job.slots.every((s: unknown) => typeof s === 'string' && MEAL_SLOT.test(s))) return null;
    return job;
  } catch { return null; }
}

export interface MealJobResult {
  resultKind: typeof MEAL_JOB_KIND;
  charId: string;
  epoch: string;
  slotKey: string;
  time: string;
  rawText: string;
}
