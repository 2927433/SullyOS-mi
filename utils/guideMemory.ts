import type { CharacterProfile, GuidebookSession } from '../types';
import { openDB, transactionDone } from './db';
import { bm25Index } from './memoryPalace/bm25Index';
import { MemoryNodeDB } from './memoryPalace/db';
import { guideInsightId } from './memoryPalace/guideSource';
import { notifyMemoryNodesChanged } from './memoryPalace/nodeChanges';
import type { MemoryNode } from './memoryPalace/types';

export async function hasGuideMemory(charId: string, sessionId: string): Promise<boolean> {
    if (!charId || !sessionId) return false;
    const node = await MemoryNodeDB.getById(guideInsightId(charId, sessionId));
    return node?.charId === charId;
}

/** Only called after explicit confirmation. Recheck ownership, opt-in and duplicates in
 * one transaction, so a stale tab cannot overwrite an edited note or resurrect a game. */
export async function saveGuideMemory(charId: string, sessionId: string, text: string): Promise<void> {
    const insight = text.trim();
    if (!charId || !sessionId || !insight) throw Error('请核对角色、存档和想记住的内容。');
    const db = await openDB();
    const id = guideInsightId(charId, sessionId);
    const tx = db.transaction(['characters', 'guidebook', 'memory_nodes'], 'readwrite');
    const done = transactionDone(tx, '保存攻略本发现');
    const character = tx.objectStore('characters').get(charId);
    const game = tx.objectStore('guidebook').get(sessionId);
    const nodes = tx.objectStore('memory_nodes');
    const existing = nodes.get(id);
    let issue: string | undefined;
    let added: MemoryNode | undefined;
    existing.onsuccess = () => {
        const char: CharacterProfile | undefined = character.result;
        const session: GuidebookSession | undefined = game.result;
        if (char?.id !== charId || char.memoryPalaceEnabled !== true) {
            issue = '请先为该角色开启记忆宫殿。';
            return;
        }
        const cast = session?.participantIds;
        if (session?.id !== sessionId || session.charId !== charId || session.status !== 'ended' ||
            !session.endCard || session.playStyle === 'rivals' ||
            (cast !== undefined && (!Array.isArray(cast) || cast.length !== 1 || cast[0] !== charId))) {
            issue = '请重新选择该角色已结算的单人存档。';
            return;
        }
        if (existing.result !== undefined) {
            if (existing.result?.charId !== charId) issue = '记忆归属不符，已取消写入。';
            return;
        }
        const now = Date.now();
        added = {
            id, charId, content: '《攻略本》游戏中的偏好观察（剧情虚构）：' + insight,
            room: 'user_room', tags: ['攻略本', '偏好'], importance: 5, mood: 'neutral',
            origin: 'system', embedded: false, createdAt: now, lastAccessedAt: now, accessCount: 0,
        };
        nodes.add(added);
    };
    await done;
    if (issue) throw Error(issue);
    if (added) {
        bm25Index.onNodeSaved(added);
        notifyMemoryNodesChanged(charId);
    }
}
