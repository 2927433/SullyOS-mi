import type { CharacterProfile, Message } from '../types';
import { getMemoryPalaceHighWaterMarkForContext, resolveContextRangeMode } from './chatContextRange';
import { readableContextMemories } from './contextMemories';
import { DB } from './db';
import { readMealBook } from './meals';
import { type getMonitorScheduleContext, monitorConversation } from './monitorRooms';
import { cleanMonitorText } from './monitorText';

type SceneTime = ReturnType<typeof getMonitorScheduleContext>;
const hhmm = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

// The snippets go to the existing monitor request only. Never run a meal tick,
// make a check-in, generate a schedule, or look up photo/embedding data here.
async function planHint(charId: string, now: number, { date, time, currentSlot }: SceneTime) {
  const rows = (await DB.getAgreementsByCharId(charId)).filter(row => row.charId === charId
    && row.status === 'active' && row.progress >= 0 && row.progress < 100
    && row.createdAt <= now && row.updatedAt <= now && row.title?.trim());
  const recent = rows.filter(row => row.kind === 'schedule' && row.date === date && row.plannedTime
    && hhmm.test(row.plannedTime) && row.plannedTime <= time)
    .sort((a, b) => b.plannedTime!.localeCompare(a.plannedTime!))[0];
  const plans = rows.filter(row => row.kind === 'plan' && !row.checkins?.some(c => c.date > date))
    .sort((a, b) => Number(b.id === currentSlot?.planId) - Number(a.id === currentSlot?.planId)
      || b.updatedAt - a.updatedAt)
    .slice(0, 2).map(row => (row.id === currentSlot?.planId ? '本时段关联目标' : '长期目标')
      + '「' + cleanMonitorText(row.title).slice(0, 40) + '」' + row.progress + '%');
  if (recent) plans.unshift(recent.plannedTime + ' 原定「' + cleanMonitorText(recent.title).slice(0, 40) + '」');
  return plans.join('，');
}

async function mealHint(charId: string, { date, time }: SceneTime) {
  const { entries } = await readMealBook();
  const recent = entries.filter(m => m.charId === charId && m.date === date && hhmm.test(m.time)
    && m.time <= time && m.food?.trim()).sort((a, b) => b.time.localeCompare(a.time))[0];
  return recent ? '最近已记饮食 ' + recent.time + ' ' + cleanMonitorText(recent.food).slice(0, 50) : '';
}

export function monitorMemory(char: CharacterProfile, date: string) {
  const { monthly, daily } = readableContextMemories(char);
  const logs = daily.flatMap(m => m.entries).filter(m => {
    const fields = /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?$/.exec(m.date);
    return fields && [fields[1], fields[2].padStart(2, '0'), fields[3].padStart(2, '0')].join('-') <= date;
  });
  return [
    ...monthly.filter(m => m.date < date.slice(0, 7)).slice(-1).map(m => cleanMonitorText(m.summary).slice(0, 250)),
    ...logs.slice(-4).map(m => cleanMonitorText(m.summary).slice(0, 200)),
    char.memoryPalaceEnabled && cleanMonitorText(char.memoryPalaceInjection).slice(0, 800),
  ].filter(Boolean).join(' ');
}

async function visibleChat(character: CharacterProfile, messages: Message[], now: number) {
  let hwm = getMemoryPalaceHighWaterMarkForContext(character.id);
  if (resolveContextRangeMode(character) === 'adaptive') {
    const mirror = await DB.getAssetRaw('mp_hwm_v1_' + character.id);
    const id = typeof mirror === 'number' ? mirror : mirror?.msgId;
    if (Number.isFinite(id)) hwm = Math.max(hwm, id);
  }
  return monitorConversation(character, messages, now, hwm);
}

export async function monitorLife(character: CharacterProfile, messages: Message[], now: number, scene: SceneTime) {
  const [chat, plans, meal] = await Promise.all([
    visibleChat(character, messages, now).catch(() => []),
    planHint(character.id, now, scene).catch(() => ''),
    mealHint(character.id, scene).catch(() => ''),
  ]);
  return { chat, hints: [plans, meal].filter(Boolean).join('，') };
}
