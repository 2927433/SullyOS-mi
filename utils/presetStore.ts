/**
 * 独立的预设存储。
 *
 * 预设刻意不使用 SullyOS 主数据库，因此首次打开这个 App 不会触发主库升级，
 * 也不会读取或修改记忆宫殿、角色、消息和备份表。模块接入层可以在未来只读取
 * 这里的文本，未配置时返回空值，保持原有请求完全不变。
 */

export type PresetModule = 'chat' | 'phone_ai' | 'schedule' | 'emotion' | 'date' | 'diary' | 'novel' | 'bank' | 'trpg' | 'guidebook' | 'stellar' | 'kin' | NestKind;
export type PresetScope = 'global' | 'character' | 'module';

export interface PromptPreset {
    id: string;
    name: string;
    scope: PresetScope;
    /** 一条预设可以同时启用于多个模块。 */
    modules: PresetModule[];
    /** 旧版单模块数据保留这个字段，读取时会迁移到 modules。 */
    module?: PresetModule;
    characterId?: string;
    text: string;
    enabled: boolean;
    createdAt: number;
    updatedAt: number;
}

export interface PromptPresetExport {
    schemaVersion: 2;
    exportedAt: number;
    presets: PromptPreset[];
}

const DB_NAME = 'SullyOS_PresetData';
const DB_VERSION = 1;
const STORE_NAME = 'presets';
const CACHE_KEY = 'sullyos_prompt_presets_cache_v2';

let dbPromise: Promise<IDBDatabase> | null = null;

const isModule = (value: unknown): value is PresetModule => (
    value === 'chat' || value === 'phone_ai' || value === 'schedule' || value === 'emotion' || value === 'date' || value === 'diary' || value === 'novel' || value === 'bank' || value === 'trpg' || value === 'guidebook' || value === 'stellar'
    || value === 'room' || value === 'dream' || value === 'kin'
);

// One-shot navigation, independent from the character in the active conversation.
let kinPresetTarget: string | undefined;
export function openKinPresets(ownerId: string) {
    kinPresetTarget = ownerId;
}
export function consumeKinPresetTarget() {
    const target = kinPresetTarget;
    kinPresetTarget = undefined;
    return target;
}

let bankPresetTarget: string | undefined;
export function openBankPresets(charId = '') {
    bankPresetTarget = charId;
}
export function consumeBankPresetTarget() {
    const target = bankPresetTarget;
    bankPresetTarget = undefined;
    return target;
}

let guidePresetTarget: string | undefined;
export function openGuidePresets(charId = '') {
    guidePresetTarget = charId;
}
export function consumeGuidePresetTarget() {
    const target = guidePresetTarget;
    guidePresetTarget = undefined;
    return target;
}

let trpgPresetTarget: string | undefined;
export function openTrpgPresets(charId = '') {
    trpgPresetTarget = charId;
}
export function consumeTrpgPresetTarget() {
    const target = trpgPresetTarget;
    trpgPresetTarget = undefined;
    return target;
}

export type NestKind = 'room' | 'dream';
let nestPresetTarget: readonly [NestKind, string] | undefined;
export function openNestPresets(kind: NestKind, charId = '') {
    nestPresetTarget = [kind, charId];
}
export function consumeNestPresetTarget() {
    const target = nestPresetTarget;
    nestPresetTarget = undefined;
    return target;
}

let stellarPresetTarget: string | undefined;
export function openStellarPresets(charId = '') {
    stellarPresetTarget = charId;
}
export function consumeStellarPresetTarget() {
    const target = stellarPresetTarget;
    stellarPresetTarget = undefined;
    return target;
}

const isScope = (value: unknown): value is PresetScope => (
    value === 'global' || value === 'character' || value === 'module'
);

const makeId = (): string => `preset-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const clonePreset = (preset: PromptPreset): PromptPreset => ({ ...preset });

const writeCache = (presets: PromptPreset[]) => {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(presets)); } catch { /* 缓存失败不影响 IndexedDB */ }
};

export function getCachedPromptPresets(): PromptPreset[] {
    try {
        const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
        return Array.isArray(raw) ? raw.map((value: Partial<PromptPreset>) => normalizePreset(value, value as PromptPreset)) : [];
    } catch { return []; }
}

const normalizePreset = (input: Partial<PromptPreset>, existing?: PromptPreset): PromptPreset => {
    const now = Date.now();
    const scope = isScope(input.scope) ? input.scope : (existing?.scope || 'module');
    const rawModules = Array.isArray(input.modules)
        ? input.modules
        : (isModule(input.module) ? [input.module] : (existing?.modules || (existing?.module ? [existing.module] : ['chat'])));
    const modules = [...new Set(rawModules.filter(isModule))];
    const name = typeof input.name === 'string' && input.name.trim()
        ? input.name.trim().slice(0, 120)
        : (existing?.name || '未命名预设');
    const characterId = typeof input.characterId === 'string' && input.characterId.trim()
        ? input.characterId.trim()
        : (existing?.characterId || undefined);
    return {
        id: typeof input.id === 'string' && input.id.trim() ? input.id.trim() : (existing?.id || makeId()),
        name,
        scope,
        modules: modules.length ? modules : ['chat'],
        module: modules[0],
        ...(scope === 'character' && characterId ? { characterId } : {}),
        text: typeof input.text === 'string' ? input.text : (existing?.text || ''),
        enabled: typeof input.enabled === 'boolean' ? input.enabled : (existing?.enabled ?? false),
        createdAt: Number.isFinite(input.createdAt) ? Number(input.createdAt) : (existing?.createdAt || now),
        updatedAt: now,
    };
};

const requestResult = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('预设存储读取失败'));
});

const transactionDone = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('预设存储事务失败'));
    tx.onabort = () => reject(tx.error || new Error('预设存储事务已中止'));
});

const openDatabase = (): Promise<IDBDatabase> => {
    if (typeof indexedDB === 'undefined') {
        return Promise.reject(new Error('当前环境不支持本地预设存储'));
    }
    if (dbPromise) return dbPromise;
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
                store.createIndex('module', 'module', { unique: false });
                store.createIndex('updatedAt', 'updatedAt', { unique: false });
            }
        };
        request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => db.close();
            db.onclose = () => { dbPromise = null; };
            resolve(db);
        };
        request.onerror = () => {
            dbPromise = null;
            reject(request.error || new Error('预设数据库打开失败'));
        };
        request.onblocked = () => {
            // 不主动关闭其他数据库连接。用户稍后重试即可，避免影响主数据库。
            console.warn('[PresetStore] database open is blocked');
        };
    });
    return dbPromise;
};

export async function listPromptPresets(): Promise<PromptPreset[]> {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const values = await requestResult(tx.objectStore(STORE_NAME).getAll()) as PromptPreset[];
    const normalized = values.map(value => normalizePreset(value, value)).sort((a, b) => b.updatedAt - a.updatedAt);
    writeCache(normalized);
    return normalized;
}

export async function getPromptPreset(id: string): Promise<PromptPreset | null> {
    if (!id) return null;
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const value = await requestResult(tx.objectStore(STORE_NAME).get(id)) as PromptPreset | undefined;
    return value ? normalizePreset(value, value) : null;
}

/**
 * 保存一条预设。
 *
 * 每条预设都保持独立的启用状态，允许用户把多条规则叠加到同一个模块。
 * 是否冲突由用户自己决定，桥接层只读取启用且匹配模块的条目。
 */
export async function savePromptPreset(input: Partial<PromptPreset>): Promise<PromptPreset> {
    const db = await openDatabase();
    // 先用只读事务完成读取，再开启写事务。IndexedDB 的事务在 await 期间
    // 可能进入 inactive 状态，不能在同一 readwrite 事务里跨 await 再继续 put。
    const readTx = db.transaction(STORE_NAME, 'readonly');
    const all = (await requestResult(readTx.objectStore(STORE_NAME).getAll()) as PromptPreset[])
        .map(value => normalizePreset(value, value));
    const old = typeof input.id === 'string' ? all.find(item => item.id === input.id) : undefined;
    const preset = normalizePreset(input, old);

    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(preset);
    await transactionDone(tx);
    writeCache(await listPromptPresets());
    return clonePreset(preset);
}

export async function setPromptPresetEnabled(id: string, enabled: boolean): Promise<PromptPreset | null> {
    const current = await getPromptPreset(id);
    if (!current) return null;
    return savePromptPreset({ ...current, enabled });
}

export async function deletePromptPreset(id: string): Promise<void> {
    if (!id) return;
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    await transactionDone(tx);
    const remaining = (await listPromptPresets()).filter(item => item.id !== id);
    writeCache(remaining);
}

const validateImport = (value: unknown): PromptPresetExport => {
    const raw = value as Partial<PromptPresetExport> | null;
    if (!raw || ![1, 2].includes(raw.schemaVersion as number) || !Array.isArray(raw.presets)) {
        throw new Error('预设文件格式不正确');
    }
    const presets = raw.presets.map(item => {
        if (!item || typeof item !== 'object') {
            throw new Error('预设文件包含未知模块');
        }
        const normalized = normalizePreset(item as Partial<PromptPreset>);
        if (!normalized.text.trim() && !normalized.name.trim()) throw new Error('预设文件包含空条目');
        return normalized;
    });
    return { schemaVersion: 2, exportedAt: Number(raw.exportedAt) || Date.now(), presets };
};

/** 合并导入，不清空原有预设。相同 id 会更新，便于用户在不同设备间传递修改。 */
export async function importPromptPresets(payload: unknown): Promise<PromptPreset[]> {
    const data = validateImport(payload);
    const db = await openDatabase();
    const readTx = db.transaction(STORE_NAME, 'readonly');
    const existing = (await requestResult(readTx.objectStore(STORE_NAME).getAll()) as PromptPreset[])
        .map(value => normalizePreset(value, value));
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const byId = new Map(existing.map(item => [item.id, item]));
    const imported: PromptPreset[] = [];
    for (const item of data.presets) {
        const preset = normalizePreset(item, byId.get(item.id));
        store.put(preset);
        byId.set(preset.id, preset);
        imported.push(preset);
    }
    await transactionDone(tx);
    writeCache(await listPromptPresets());
    return imported.map(clonePreset);
}

export async function exportPromptPresets(): Promise<PromptPresetExport> {
    return { schemaVersion: 2, exportedAt: Date.now(), presets: await listPromptPresets() };
}

export function serializePromptPresets(payload: PromptPresetExport): string {
    return JSON.stringify(payload, null, 2);
}
