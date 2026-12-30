import type { CharacterProfile } from '../types';
import { openDB, transactionDone } from './db';
import { parseLocalDateKey } from './localDate';
import { PEN_CHANGED, penWorkKey, type PenMemoryLink, type PenWork } from './penShelf';
import { bm25Index } from './memoryPalace/bm25Index';
import { ensureFloat32 } from './memoryPalace/db';
import { getMemoryEmbeddings } from './memoryPalace/memoryEmbeddings';
import { applyPenMemorySync, notifyMemoryNodesChanged, PEN_MEMORY_SYNC, type PenMemorySync } from './memoryPalace/nodeChanges';
import { PEN_MEMORY_PREFIX } from './memoryPalace/penSource';
import { buildAutoArchiveFragments } from './memoryPalace/pipeline';
import { resolveMemoryScoringRoom, type EmbeddingConfig, type MemoryNode, type MemoryVector, type RemoteVectorConfig } from './memoryPalace/types';
import { checkModelConsistency } from './memoryPalace/vectorStore';

export type PenMemoryEntry = Omit<PenMemoryLink, 'nodeIds'> & {
    workId: string;
    nodes: MemoryNode[];
    missing: number;
};

interface SaveOptions {
    work: PenWork;
    char: CharacterProfile;
    date: string;
    nodes: MemoryNode[];
    previous?: PenMemoryEntry;
    embedding: EmbeddingConfig;
    remote?: RemoteVectorConfig;
}

const inFlight = new Set<string>();
const changed = () => Error('作品、角色或回忆已变动，请重新打开后核对。');
const prefix = (workId: string) => PEN_MEMORY_PREFIX + workId + '_';

// Read receipts and nodes under one snapshot. A final request keeps all mutations
// in a synchronous IDB callback, including on Safari. Never await a model in a transaction.
async function readStory<T>(workId: string, charId: string | undefined, writing: boolean,
    use: (work: PenWork, entries: PenMemoryEntry[], char: CharacterProfile | undefined, tx: IDBTransaction) => T,
): Promise<T> {
    const db = await openDB();
    const stores = ['assets', 'memory_nodes', 'characters'];
    if (writing) stores.push('memory_vectors', 'memory_links');
    const tx = db.transaction(stores, writing ? 'readwrite' : 'readonly');
    const done = transactionDone(tx, '笔友会回忆');
    const assets = tx.objectStore('assets');
    const key = penWorkKey(workId);
    const book = assets.get(key);
    const character = charId ? tx.objectStore('characters').get(charId) : undefined;
    let problem: unknown;
    let result: T;
    const abort = (e: unknown) => { problem = e; tx.abort(); };
    book.onsuccess = () => {
        try {
            const work: PenWork = book.result?.data;
            if (!work || work.id !== workId || !['theater', 'parallel'].includes(work.mode)) throw changed();
            const ids = new Set<string>();
            const reads = (work.memoryLinks || []).map(link => {
                const requests = link.nodeIds.map(id => {
                    if (!id.startsWith(prefix(workId)) || ids.has(id)) throw changed();
                    ids.add(id);
                    return tx.objectStore('memory_nodes').get(id);
                });
                return () => {
                    const nodes: MemoryNode[] = requests.map(r => r.result).filter(Boolean);
                    if (nodes.some(n => n.charId !== link.charId)) throw changed();
                    return { workId, charId: link.charId, date: link.date, revision: link.revision,
                        nodes, missing: requests.length - nodes.length };
                };
            });
            assets.getKey(key).onsuccess = () => {
                try { result = use(work, reads.map(read => read()), character?.result, tx); }
                catch (e) { abort(e); }
            };
        } catch (e) { abort(e); }
    };
    try { await done; } catch (e) { throw problem || e; }
    return result!;
}

export const listPenMemories = (workId: string) => readStory(workId, undefined, false, (_, entries) => entries);

function checkSnapshot(work: PenWork, entries: PenMemoryEntry[], char: CharacterProfile | undefined,
    charId: string, previous?: PenMemoryEntry, save?: SaveOptions) {
    if (save && (!char?.memoryPalaceEnabled || char.name !== save.char.name || char.id !== charId ||
        save.work.mode !== work.mode || save.work.body !== work.body || save.work.title !== work.title)) throw changed();
    const current = entries.find(e => e.charId === charId);
    if (!previous) {
        if (current) throw Error('这篇故事已经记住了，请打开原回忆进行修改。');
    } else if (previous.workId !== work.id || previous.charId !== charId || !current ||
        previous.revision !== current.revision || previous.missing !== current.missing ||
        previous.nodes.length !== current.nodes.length || previous.nodes.some((old, i) => {
            const live = current.nodes[i];
            return live.id !== old.id || live.content !== old.content || live.createdAt !== old.createdAt;
        })) throw changed();
    return current;
}

function prepare({work, char, date, nodes, previous}: SaveOptions): MemoryNode[] {
    const day = parseLocalDateKey(date);
    if (!day || !char.id || !char.memoryPalaceEnabled || !nodes.length) throw Error('请核对角色、日期和回忆内容。');
    const createdAt = day.setHours(12, 0, 0, 0);
    const ids = new Set<string>(), seen = new Set<string>();
    return nodes.map(n => {
        const content = n.content.trim();
        if (!content || seen.has(content)) throw Error('请删除空白或重复的回忆。');
        seen.add(content);
        const old = previous?.nodes.find(o => o.id === n.id);
        if (n.charId !== char.id || (previous && (!old || ids.has(n.id)))) throw changed();
        ids.add(n.id);
        return {
            id: old?.id || prefix(work.id) + crypto.randomUUID(), charId: char.id, content, createdAt,
            room: resolveMemoryScoringRoom(n.room), mood: n.mood || 'neutral',
            importance: Number.isFinite(n.importance) ? Math.min(10, Math.max(1, n.importance)) : 5,
            tags: old && old.content !== content ? [] : n.tags || [],
            entities: old && old.content !== content ? [] : n.entities,
            valence: n.valence, arousal: n.arousal, origin: 'system',
            embedded: true, accessCount: 0, lastAccessedAt: Date.now(),
        };
    });
}

async function embed(save: SaveOptions, nodes: MemoryNode[]) {
    const vectors = new Map<string, MemoryVector>();
    const pending = nodes.filter(n => !save.previous?.nodes.some(o => o.id === n.id && o.content === n.content));
    if (!pending.length) return vectors;
    const config = save.embedding;
    if (!config?.apiKey?.trim() || !config.baseUrl?.trim() || !config.model?.trim()) throw Error('请先配置记忆宫殿的 Embedding API。');
    if (await checkModelConsistency(save.char.id, config.model) === 'mismatch')
        throw Error('记忆模型已更换，请先在记忆宫殿重建向量。');
    const results = await getMemoryEmbeddings(pending, config);
    pending.forEach((node, i) => {
        const vector = results[i];
        if (!vector?.length || !vector.every(Number.isFinite) || vector.length !== results[0].length)
            throw Error('记忆向量不完整，请重试。');
        vectors.set(node.id, {memoryId: node.id, charId: node.charId, model: config.model,
            dimensions: vector.length, vector: new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength)});
    });
    return vectors;
}

function unlink(tx: IDBTransaction, id: string) {
    const links = tx.objectStore('memory_links');
    for (const field of ['sourceId', 'targetId']) {
        const keys = links.index(field).getAllKeys(id);
        keys.onsuccess = () => keys.result.forEach(key => links.delete(key));
    }
}

// Match the palace's optional remote mirror, serializing updates so a slow save
// cannot overtake the next revocation. The local receipt is always authoritative.
let mirror = Promise.resolve();
function publish(remote: RemoteVectorConfig | undefined, removed: string[], nodes: MemoryNode[], vectors: Map<string, MemoryVector>) {
    if (!remote?.enabled || !remote.initialized) return;
    mirror = mirror.then(async () => {
        const {deleteVector, upsertVector} = await import('./memoryPalace/supabaseVector');
        await Promise.allSettled([
            ...removed.map(id => deleteVector(remote, id)),
            ...nodes.map(n => {
                const v = vectors.get(n.id);
                return v && upsertVector(remote, n.id, n.charId, ensureFloat32(v.vector), n, v.dimensions, v.model);
            }),
        ]);
    }).catch(() => {});
}

async function change(workId: string, charId: string, previous?: PenMemoryEntry, save?: SaveOptions, remote = save?.remote): Promise<PenMemoryEntry> {
    const key = JSON.stringify([workId, charId]);
    if (!charId || !workId) throw changed();
    if (inFlight.has(key)) throw Error('这段回忆正在保存，请稍候。');
    inFlight.add(key);
    try {
        const prepared = save ? prepare(save) : [];
        const verify = (work: PenWork, entries: PenMemoryEntry[], char?: CharacterProfile) =>
            checkSnapshot(work, entries, char, charId, previous, save);
        if (save) await readStory(workId, charId, false, verify);
        const vectors = save ? await embed(save, prepared) : new Map<string, MemoryVector>();
        const revision = crypto.randomUUID();
        const date = save?.date || previous!.date;
        const {nodes, removed, detail} = await readStory(workId, charId, true, (work, entries, char, tx) => {
            const live = verify(work, entries, char);
            const links = work.memoryLinks || [];
            const oldIds = links.find(l => l.charId === charId)?.nodeIds || [];
            const store = tx.objectStore('memory_nodes'), index = tx.objectStore('memory_vectors');
            const removed = oldIds.filter(id => !prepared.some(n => n.id === id));
            for (const id of removed) {
                store.delete(id);
                index.delete(id);
                unlink(tx, id);
            }
            const nodes = prepared.map(draft => {
                const old = live?.nodes.find(n => n.id === draft.id);
                const node = old ? {...old, createdAt: draft.createdAt, content: draft.content,
                    ...(old.content !== draft.content ? {tags: [], entities: [], embedded: true} : {})} : draft;
                if (old) store.put(node); else store.add(node);
                const vector = vectors.get(node.id);
                if (vector) {
                    index.put(vector);
                    if (old) unlink(tx, node.id);
                } else if (save?.remote?.enabled) {
                    const req = index.get(node.id);
                    req.onsuccess = () => { if (req.result) vectors.set(node.id, req.result); };
                }
                return node;
            });
            const fragments = buildAutoArchiveFragments(nodes, 0, true)?.fragments || [];
            const detail: PenMemorySync = {charId, removed: oldIds, fragments};
            if (char) tx.objectStore('characters').put(applyPenMemorySync(char, detail));
            const memoryLinks = links.filter(l => l.charId !== charId);
            if (save) memoryLinks.push({charId, date, revision, nodeIds: nodes.map(n => n.id)});
            tx.objectStore('assets').put({id: penWorkKey(workId), data: {...work, memoryLinks,
                updatedAt: Math.max(Date.now(), work.updatedAt + 1)}});
            return {nodes, removed, detail};
        });
        for (const id of removed) bm25Index.onNodeDeleted(id);
        bm25Index.onNodesSaved(nodes);
        notifyMemoryNodesChanged(charId);
        window.dispatchEvent(new CustomEvent(PEN_MEMORY_SYNC, {detail}));
        window.dispatchEvent(new Event(PEN_CHANGED));
        publish(remote, removed, nodes, vectors);
        return {workId, charId, date, revision, nodes, missing: 0};
    } finally { inFlight.delete(key); }
}

export function savePenMemories(save: SaveOptions) {
    return change(save.work.id, save.char.id, save.previous, save);
}

export async function revokePenMemories(entry: PenMemoryEntry, remote?: RemoteVectorConfig) {
    await change(entry.workId, entry.charId, entry, undefined, remote);
}
