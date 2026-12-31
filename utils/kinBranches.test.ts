import { afterEach, beforeEach, expect, it } from 'vitest';
import type { CharacterProfile } from '../types';
import { DB } from './db';
import { kinBranchCandidates, projectKinBranchFriends, saveKinBranchSelection } from './kinBranches';
import { kinId, readKinCircle, saveKinCircle, type KinContact } from './kinCircle';

const owner: CharacterProfile = { id: 'branch-owner', name: '提姆', avatar: '', description: '', systemPrompt: '', memories: [] };
const contact = (name: string): KinContact => ({
  id: kinId(), name, relation: '亲友', bio: '公开小传', known: '', knowledge: 'public',
  source: 'manual', messages: [{ id: 'm', role: 'user', text: '私信原文', at: 1 }], memories: [{ id: 'x', kind: 'chat', text: '私下记忆', at: 1 }],
});

beforeEach(async () => { await DB.deleteDB(); await DB.saveCharacter(owner); });
afterEach(() => { /* keep fake-indexeddb isolated by deleting next setup */ });

it('亲友圈是主枝，分枝必须逐一勾选并保留原档案与记忆', async () => {
  const a = contact('阿福'), b = contact('迪克');
  let circle = await saveKinCircle({ ownerId: owner.id, revision: 0, apiId: '', contacts: [a, b] });
  expect((await kinBranchCandidates(owner.id, 'ins')).every(c => !c.selected)).toBe(true);
  circle = await saveKinBranchSelection(owner.id, 'ins', [a.id]);
  expect(circle.contacts.find(c => c.id === a.id)?.branches).toEqual({ ins: true });
  expect(circle.contacts.find(c => c.id === b.id)?.branches).toBeUndefined();
  const saved = await readKinCircle(owner.id);
  expect(saved.contacts.find(c => c.id === a.id)?.memories[0].text).toBe('私下记忆');
  expect((await kinBranchCandidates(owner.id, 'ins')).find(c => c.id === a.id)?.selected).toBe(true);
});

it('分枝投影只追加明确关联的亲友，不按同名猜测，也不覆盖原名单', () => {
  const a = contact('阿福');
  a.branches = { moments: true };
  const existing = [{ name: '阿福', description: '用户手写备注' }, { name: '旧好友', description: '原档案' }];
  expect(projectKinBranchFriends(existing, [a], 'moments')).toEqual(existing);
  expect(projectKinBranchFriends([{ name: '别名', description: '', kinId: 'other' }], [a], 'moments')).toEqual([
    { name: '别名', description: '', kinId: 'other' },
    { name: '阿福', description: '亲友 · 公开小传', knowledge: 'public', kinId: a.id, kinSources: ['moments'] },
  ]);
  expect(projectKinBranchFriends([], [a], 'ins')).toEqual([]);
});
