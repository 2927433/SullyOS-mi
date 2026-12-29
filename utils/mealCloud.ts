import type { APIConfig, CharacterProfile } from '../types';
import { ActiveMsgClient, mayHaveCreatedBackgroundJob } from './activeMsgClient';
import { ActiveMsgStore } from './activeMsgStore';
import { captureCloudWriteCheck } from './amsgCloudOwnerGeneration';
import { charCredId, toCredentialValue } from './amsgLlmCredentials';
import {
  MEAL_END_MINUTE, MEAL_FIRE_MINUTE, MEAL_JOB_KIND, MEAL_SLOT, mealHistoryKey, mealInputKey,
  type MealJobInput, type MealJobResult,
} from './amsgMealJob';
import { addLocalDays } from './localDate';
import { getMealPreferences, getMealPresetId, MEAL_HOURS, mealClock, mealSlotKey, readMealBook } from './meals';
import { resolveCharTimeZone, wallClockToTimestamp } from './timezone';

// 只存编号、时间和内容指纹，不在本机复制密钥或聊天内容。每次只预约接下来的五个餐次，
// 页面一直关着时不会无限调用。重新打开后，先补收服务端账本再交给本地兜底。
const PREFIX = 'sully:meal-jobs:';
interface Ledger {
  epoch: string;
  connection: string;
  route: string;
  signature?: string;
  writtenAt?: number;
  stopping?: boolean;
  tasks: Record<string, { at: number; uuid?: string }>;
}
function ledgerFor(id: string): Ledger | null {
  try {
    const value = JSON.parse(localStorage.getItem(PREFIX + id) || 'null');
    return value?.epoch && value.tasks ? value : null;
  } catch { return null; }
}
const persist = (id: string, ledger: Ledger) => localStorage.setItem(PREFIX + id, JSON.stringify(ledger));
export function trackedMealCloudIds(): string[] {
  try {
    const ids: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) ids.push(key.slice(PREFIX.length));
    }
    return ids;
  } catch { return []; }
}

// amsg-server 给静默任务也要求已登记订阅。未登记时连背景和凭据都不上传。
let subscription: { connection: string; exists: boolean; at: number } | undefined;
export async function mealCloudAvailable(): Promise<boolean> {
  try {
    const config = await ActiveMsgStore.getGlobalConfig();
    if (!config.workerUrl?.trim() || !config.llmCredentialsSupported
      || await ActiveMsgClient.probeBackgroundJobSupportDetailed('mealJobs') !== 'supported') return false;
    const connection = await connectionId();
    if (!connection) return false;
    if (subscription?.connection === connection && subscription.at <= Date.now()
      && Date.now() - subscription.at < (subscription.exists ? 1800000 : 60000)) return subscription.exists;
    const result = await ActiveMsgClient.getRemotePushSubscription();
    if (!result) return false;
    subscription = { connection, exists: result.exists, at: Date.now() };
    return result.exists;
  } catch { return false; }
}

// Web Locks 覆盖同源多标签。没有 Web Locks 的浏览器仍按角色在页面内串行。
const chains = new Map<string, Promise<unknown>>();
async function serialized<T>(id: string, run: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return await navigator.locks.request(PREFIX + id, run);
  }
  const operation = (chains.get(id) || Promise.resolve()).then(run, run);
  chains.set(id, operation);
  return operation.finally(() => { if (chains.get(id) === operation) chains.delete(id); });
}
const digest = async (data: unknown) => Array.from(
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)))),
).map(n => n.toString(16).padStart(2, '0')).join('');

async function connectionId() {
  const config = await ActiveMsgStore.getGlobalConfig();
  if (!config.workerUrl?.trim()) return null;
  return digest([config.workerUrl.trim(), config.userId || await ActiveMsgStore.ensureUserId()]);
}
async function stop(id: string, ledger: Ledger, credentialsRemoved = false) {
  ledger.stopping = true;
  persist(id, ledger);
  // 撤掉输入即使丢了创建回执，Worker 也不能再调用模型。失败时记号留到下次重试。
  const results = await Promise.allSettled([
    ActiveMsgClient.syncBackgroundJobInputs(id, [
      { key: mealInputKey(id), input: null }, { key: mealHistoryKey(id), input: null },
    ]),
    ...(credentialsRemoved ? [] : [ActiveMsgClient.deleteLlmCredentials({ credIds: [charCredId(id, 'meal')] })]),
    ...Object.values(ledger.tasks).filter(t => t.uuid).map(t => ActiveMsgClient.cancelTask(t.uuid!)),
  ]);
  if (results.every(r => r.status === 'fulfilled')) localStorage.removeItem(PREFIX + id);
}

export async function clearDeletedCharacterMeals(id: string) {
  if (!ledgerFor(id)) return;
  await serialized(id, async () => {
    const ledger = ledgerFor(id);
    if (ledger && ledger.connection === await connectionId()) await stop(id, ledger, true);
  });
}

function activeSlots(ledger: Ledger | null) {
  return !ledger || ledger.stopping ? [] : Object.keys(ledger.tasks).filter(slot =>
    ledger.tasks[slot].at + (MEAL_END_MINUTE - MEAL_FIRE_MINUTE) * 60_000 > Date.now());
}

export async function syncMealCloud(char: CharacterProfile, api: APIConfig | null, background: string): Promise<string[]> {
  const id = char.id;
  const checkOwner = captureCloudWriteCheck([id]);
  const preset = getMealPresetId();
  const enabled = () => !!preset && getMealPresetId() === preset && getMealPreferences(id).mode === 'C';
  return serialized(id, async () => {
    const connection = await connectionId();
    if (!connection) return [];
    let ledger = ledgerFor(id);
    if (ledger?.connection !== connection) ledger = null;
    const value = toCredentialValue(api);
    if (!value || !background || !enabled() || ledger?.stopping) {
      if (ledger) await stop(id, ledger);
      return [];
    }
    if (!await mealCloudAvailable()) {
      if (ledger && subscription?.connection === connection && !subscription.exists) await stop(id, ledger);
      return activeSlots(ledger);
    }
    checkOwner();
    const now = new Date();
    const current = mealSlotKey(char, now);
    const tzId = resolveCharTimeZone(char) ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    const { date } = mealClock(char, now);
    const credRow = { credId: charCredId(id, 'meal'), value };
    const temperature = api?.temperature ?? 0.72;
    const route = await digest([preset, value, temperature, tzId]);
    if (ledger && ledger.route !== route) {
      // 换模型、凭据或时区后原有任务与回执不再适用。先撤回再安排，失败时不混用两份配置。
      await stop(id, ledger);
      if (ledgerFor(id)) return [];
      ledger = null;
    }
    if (ledger && Object.values(ledger.tasks).some(t => t.at <= now.getTime())) {
      // 窗口持续打开时也要取回静默结果。复用启动/回前台补收的节流和幂等分发口。
      const { catchUpMissedPushes } = await import('./activeMsgRuntime');
      await catchUpMissedPushes('foreground');
    }
    const { slots } = await readMealBook();
    const desired = new Map<string, number>();
    days: for (const day of [date, addLocalDays(date, 1)]) {
      for (const hour of MEAL_HOURS) {
        const hh = String(hour).padStart(2, '0');
        const slot = day + '@' + hh;
        // 新开启 C 时，本餐由本地判断。已排好的当前餐一直保留到云端窗口结束。
        if (slot < current || (slot === current && !ledger?.tasks[slot])) continue;
        const at = wallClockToTimestamp(day + 'T' + hh + ':' + MEAL_FIRE_MINUTE, tzId);
        const status = slots[id + '/' + slot]?.state;
        if (status === 'done' || status === 'pending' || !Number.isFinite(at)
          || at + (MEAL_END_MINUTE - MEAL_FIRE_MINUTE) * 60_000 <= now.getTime()) continue;
        desired.set(slot, at);
        if (desired.size >= MEAL_HOURS.length) break days;
      }
    }
    ledger ??= { epoch: crypto.randomUUID(), connection, route, tasks: {} };
    const input: MealJobInput = { charId: id, epoch: ledger.epoch, tzId, background, slots: [...desired.keys()] };
    const signature = await digest(input);
    if (!enabled()) return [];
    checkOwner();
    persist(id, ledger);
    try {
      // 客户端按用途和凭据指纹去重，预设只换了模型或密钥也要刷新已在等待的任务。
      await ActiveMsgClient.putLlmCredentials([credRow]);
      if (signature !== ledger.signature || !ledger.writtenAt || Date.now() - ledger.writtenAt > 86400000) {
        checkOwner();
        await ActiveMsgClient.syncBackgroundJobInputs(id, [{ key: mealInputKey(id), input }]);
        ledger.signature = signature;
        ledger.writtenAt = Date.now();
      }
      for (const [slot, task] of Object.entries(ledger.tasks)) {
        if (desired.get(slot) === task.at) continue;
        if (task.uuid && task.at >= now.getTime()) await ActiveMsgClient.cancelTask(task.uuid);
        delete ledger.tasks[slot];
      }
      persist(id, ledger);
      for (const [slot, at] of desired) {
        if (!enabled()) break;
        if (ledger.tasks[slot] || slot === current || at <= Date.now()) continue;
        checkOwner();
        // 即便 POST 成功后被系统杀掉，重开时也不会排第二条。
        ledger.tasks[slot] = { at };
        persist(id, ledger);
        try {
          const { uuid } = await ActiveMsgClient.scheduleBackgroundJob({
            kind: MEAL_JOB_KIND, charId: id, charName: char.name, jobKey: mealInputKey(id),
            jobId: ledger.epoch + '/' + slot, firstSendTime: new Date(at).toISOString(), credRow, temperature,
          });
          ledger.tasks[slot].uuid = uuid;
        } catch (error) {
          if (!mayHaveCreatedBackgroundJob(error)) delete ledger.tasks[slot];
          persist(id, ledger);
          break;
        }
        persist(id, ledger);
      }
    } catch {
      // 未排上的下次再试。已有预约仍须参与本地防重。
    }
    if (!enabled()) await stop(id, ledger);
    return activeSlots(ledger);
  });
}

export async function applyMealCloudResult(payload: unknown): Promise<boolean> {
  const r = payload as Partial<MealJobResult>;
  if (!r?.charId || r.resultKind !== MEAL_JOB_KIND || !r.slotKey || !MEAL_SLOT.test(r.slotKey)
    || typeof r.time !== 'string' || typeof r.rawText !== 'string' || !r.epoch) return true;
  const ledger = ledgerFor(r.charId);
  if (!ledger || ledger.stopping || r.epoch !== ledger.epoch || getMealPreferences(r.charId).mode !== 'C') return true;
  const { receiveCloudMeal } = await import('./mealRuntime');
  await receiveCloudMeal(r.charId, r.slotKey, r.time, r.rawText);
  return true;
}
