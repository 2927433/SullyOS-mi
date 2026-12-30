import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, PhoneContact } from '../types';
import { DB } from './db';
import {
    kinCandidates, kinId, kinOwnerHint, promoteKin, readKinCircle, saveKinCircle,
    type KinCircle, type KinContact,
} from './kinCircle';

const owner: CharacterProfile = {
    id: 'kin-test-owner', name: '甲', avatar: '私有头像', description: '隐私档案',
    systemPrompt: '主人指令', memories: [{ id: 'private', date: '2026-02-01', summary: '主人秘密' }],
};
const other: CharacterProfile = { ...owner, name: '乙', id: 'kin-test-neighbour' };
const key = 'kin-circle:v1:' + owner.id;
const relayKey = 'kin-relay:v1:' + owner.id;
function friend(): KinContact {
    return {
        id: kinId(), name: '阿福', relation: '管家', known: '知道我喜欢晚餐后喝茶', bio: '耐心',
        knowledge: 'close', source: 'manual',
        messages: [{ id: 'u', role: 'user', text: '私信原文', at: 1 }],
        memories: [{ id: 'e', kind: 'plan', text: '商量周日聚餐', at: Date.now() - 10 }],
    };
}
function draft(): KinCircle {
    return { ownerId: owner.id, apiId: '独立预设', revision: 0, contacts: [friend()] };
}

beforeEach(async () => {
    await DB.deleteDB();
    await DB.saveCharacter(owner);
    await DB.saveCharacter(other);
});
afterEach(() => vi.restoreAllMocks());

describe('亲友圈本地存储', () => {
    it('只返回可选好友公开名，不带私密身份、分组、笔记、话题和头像，不自动创建记录', async () => {
        const phone: PhoneContact = {
            name: '阿福（秘密身份）', id: 'a', kind: 'npc', status: 'friend', createdAt: 1, affinity: 60,
            identity: '内部代号', note: '私人笔记', learned: '归档印象', avatar: '私人头像',
            topicBox: [{ id: 'topic', text: '私聊内容', createdAt: 1, span: 5 }],
        };
        await DB.saveAssetRaw('spark:v2:config:' + owner.id, {
            scopeId: owner.id, accounts: [{ handle: '旧小号' }], world: { secrets: '谢绝透露' },
        });
        await DB.saveAssetRaw('spark:v2:state:' + owner.id, { secret: { handle: '未揭晓' } });
        const candidates = await kinCandidates({
            ...owner,
            phoneState: {
                records: [], contacts: [
                    phone, { ...phone, id: 'b', name: '拉黑', status: 'blocked' },
                    { ...phone, id: 'c', name: '真角色', kind: 'real', linkedCharId: other.id },
                ],
            },
            sparkFriends: ['阿梅 / 别名', '旧小号', '未揭晓', '谢绝透露', '阿梅'].map(name => ({
                name, description: '个人资料', group: '隐秘群体', knowledge: 'trusted',
            })),
        });
        expect(candidates).toEqual([
            { name: '阿福', source: 'phone', sourceId: 'a', bio: '', known: '', knowledge: 'public', relation: '' },
            { name: '阿梅', source: 'ins', sourceId: 'friend:阿梅', bio: '', known: '', knowledge: 'public', relation: '' },
        ]);
        expect(await DB.getAssetRaw(key)).toBeNull();
    });

    it('按所属角色和稳定编号隔离，不按重名或改名合并。删除私信不修改其他记忆', async () => {
        const input = draft();
        input.contacts.push(friend());
        const saved = await saveKinCircle(input);
        expect(saved.revision).toBe(1);
        expect((await readKinCircle(other.id)).contacts).toEqual([]);
        saved.contacts[0].name = '改名';
        saved.contacts[0].messages = [];
        saved.contacts[1].memories = [];
        const next = await saveKinCircle(saved);
        expect(next.contacts[0].id).toBe(input.contacts[0].id);
        expect(next.contacts[0].memories).toEqual(input.contacts[0].memories);
        expect(next.contacts[1].messages).toEqual(input.contacts[1].messages);
        expect(await readKinCircle(owner.id)).toEqual(next);
    });

    it('快照不可被表单后续输入污染，两个并发保存只有一个成功', async () => {
        const initial = draft();
        const firstWrite = saveKinCircle(initial);
        initial.contacts[0].name = '改完的表单';
        const saved = await firstWrite;
        expect(saved.contacts[0].name).toBe('阿福');
        const writes = await Promise.allSettled(['A', 'B'].map(apiId => saveKinCircle({ ...saved, apiId })));
        expect(writes.filter(w => w.status === 'fulfilled')).toHaveLength(1);
        expect((await readKinCircle(owner.id)).revision).toBe(2);
        await expect(saveKinCircle(saved)).rejects.toThrow('亲友圈已更新');
        expect((await readKinCircle(owner.id)).apiId).not.toBe(saved.apiId);
    });

    it('不截断或静默丢弃坏行，读到坏档时提示，聊天联动静默降级，旧档保持原样', async () => {
        const input = draft();
        for (const broken of [
            null, '', { ...input, ownerId: other.id, revision: 1 }, { ...input, revision: 1, contacts: [null] },
            { ...input, revision: 2, contacts: [...input.contacts, ...input.contacts] },
        ]) {
            await DB.saveAssetRaw(key, broken);
            await expect(readKinCircle(owner.id)).rejects.toThrow();
            await expect(saveKinCircle(input)).rejects.toThrow();
            expect(await kinOwnerHint(owner.id, '周日')).toBe('');
            expect(await DB.getAssetRaw(key)).toEqual(broken);
        }
        input.contacts[0].bio = '长'.repeat(8001);
        await expect(saveKinCircle(input)).rejects.toThrow('8000');
    });

    it('仅发送手动授权的转告，撤回后消失，私信、未授权记忆和隐藏身份不外泄', async () => {
        const input = draft();
        input.contacts[0].name = '阿福（隐藏代号）';
        input.contacts[0].memories.push({ id: 'p', text: '秘密记录', kind: 'chat', at: Date.now() });
        const first = await saveKinCircle(input);
        expect(await kinOwnerHint(owner.id, '阿福')).toBe('');
        first.contacts[0].memories[0].relay = '想约你周末喝茶';
        const second = await saveKinCircle(first);
        expect(await DB.getAssetRaw(relayKey)).toBe(true);
        const hint = await kinOwnerHint(owner.id, '周末');
        expect(hint).toContain('想约你周末喝茶');
        expect(hint).toContain('未确认发生');
        expect(hint).not.toMatch(/阿福|隐藏代号|聚餐|秘密记录|私信原文|管家|晚餐|独立预设|耐心/);
        expect(await kinOwnerHint(other.id, '喝茶')).toBe('');
        delete second.contacts[0].memories[0].relay;
        await saveKinCircle(second);
        expect(await DB.getAssetRaw(relayKey)).toBe(false);
        const get = vi.spyOn(IDBObjectStore.prototype, 'get');
        expect(await kinOwnerHint(owner.id, '周末')).toBe('');
        expect(get).not.toHaveBeenCalledWith(key);
        await DB.saveAssetRaw(relayKey, true); // 旧索引被错误恢复也不会泄露已撤回正文。
        expect(await kinOwnerHint(owner.id, '喝茶')).toBe('');
    });

    it('今天确认转告旧事时，使用确认时间，不改动实际记忆日期', async () => {
        const input = draft();
        input.contacts[0].memories[0] = {
            id: 'old', text: '给朋友的私下备注', kind: 'told', at: 100,
            relay: '周六有空', relayedAt: Date.now(),
        };
        const saved = await saveKinCircle(input);
        expect(await kinOwnerHint(owner.id, '晚安')).toContain('周六有空');
        expect(saved.contacts[0].memories[0].at).toBe(100);
        delete saved.contacts[0].memories[0].relay;
        const revoked = await saveKinCircle(saved);
        expect(revoked.contacts[0].memories[0].relayedAt).toBeUndefined();
        expect(await kinOwnerHint(owner.id, '周六')).toBe('');
    });

    it('只取少量近期或相关转告，同名联系人没有授权的内容不参与查询', async () => {
        const input = draft();
        input.contacts[0].memories = Array.from({ length: 10 }, (_, i) => ({
            id: String(i), at: i + 1, text: '私密资料', kind: 'told', relay: '早餐菜单' + i,
        }));
        await saveKinCircle(input);
        expect(await kinOwnerHint(owner.id, '私密资料')).toBe('');
        const hint = await kinOwnerHint(owner.id, '早餐是什么');
        expect(hint.match(/早餐菜单/g)).toHaveLength(3);
        expect(hint).toContain('早餐菜单9');
    });

    it('保留确认的转告原文与署名，换行和引号只在 JSON 值内，损坏索引不会误发', async () => {
        const input = draft();
        const relay = '小白托我说："请早点休息"\n特别是周末。';
        input.contacts[0].memories[0].relay = relay;
        await saveKinCircle(input);
        const message = await kinOwnerHint(owner.id, '睡觉');
        expect(message.split('\n')).toHaveLength(2);
        expect(JSON.parse(message.split('\n')[1])).toEqual({ 转告: relay, 计划: '未确认发生' });
        await DB.saveAssetRaw(relayKey, { text: '伪造的转告' });
        expect(await kinOwnerHint(owner.id, '睡觉')).toBe('');
    });

    it('主人已删除时不能用旧请求复活档案或升级角色', async () => {
        const current = await saveKinCircle(draft());
        await DB.deleteCharacter(owner.id);
        expect(await DB.getAssetRaw(key)).toBeNull();
        expect(await DB.getAssetRaw(relayKey)).toBeNull();
        await expect(saveKinCircle(current)).rejects.toThrow('不存在');
        await expect(promoteKin(owner.id, current.contacts[0].id, current.revision)).rejects.toThrow('不存在');
    });

    it('只升级所选亲友一次，保留原私信，记忆区分计划和亲历，不拷贝转告、私信和主人档案', async () => {
        const original = await DB.getCharacter(owner.id);
        const input = draft();
        const person = input.contacts[0];
        person.memories[0].relay = '单独授权';
        person.memories.push({ id: 'event', kind: 'witness', text: '一起喝过咖啡', at: Date.now() });
        input.contacts.push({ ...friend(), name: '邻居' });
        const first = await saveKinCircle(input);
        const { character, circle } = await promoteKin(owner.id, person.id, first.revision);
        expect(character.id).toMatch(/^char-/);
        expect(character.name).toBe(person.name);
        expect(character.description).toBe('');
        expect(character.systemPrompt).toContain(person.known);
        const { ContextBuilder } = await import('./context');
        const { coreContext } = await ContextBuilder.buildCharacterContext({
            char: character, user: { name: '我', avatar: '', bio: '' }, includeDetailedMemories: true,
        });
        for (const text of [person.bio, person.known, person.relation, '熟悉日常', '一起喝过咖啡']) {
            expect(coreContext).toContain(text);
        }
        expect(coreContext).not.toMatch(/私信原文|单独授权|主人秘密|邻居|隐私档案/);
        expect(character.memories.map(m => m.summary)).toEqual(['【计划，未确认发生】商量周日聚餐', '【亲历】一起喝过咖啡']);
        expect(JSON.stringify(character)).not.toMatch(/私信原文|单独授权|主人|隐私档案|邻居|独立预设/);
        expect(await DB.getCharacter(owner.id)).toEqual(original);
        expect(await DB.getCharacter(character.id)).toEqual(character);
        expect(circle.contacts[0].messages).toEqual(person.messages);
        expect(circle.contacts[0].promotedId).toBe(character.id);
        expect(circle.contacts[1].promotedId).toBeUndefined();
        await expect(promoteKin(owner.id, person.id, first.revision)).rejects.toThrow('已更新');
        await expect(promoteKin(owner.id, person.id, circle.revision)).rejects.toThrow('已升为');
        await expect(saveKinCircle({ ...first, revision: circle.revision })).rejects.toThrow('不能直接更改');
        expect(await DB.getAllCharacters()).toHaveLength(3);
    });

    it('正式角色创建后私信、记忆只读，可单独撤回转告，再删亲友仍保留正式角色', async () => {
        const input = draft();
        input.contacts[0].memories[0].relay = '一起聚餐吧';
        const first = await saveKinCircle(input);
        const { circle, character } = await promoteKin(owner.id, first.contacts[0].id, first.revision);
        const prior = circle.contacts[0];
        for (const edit of [
            { messages: [] }, { memories: [] }, { name: '同名朋友' },
            { memories: [{ ...prior.memories[0], relay: '强行改写' }] },
        ]) {
            await expect(saveKinCircle({ ...circle, contacts: [{ ...prior, ...edit }] })).rejects.toThrow('只读');
        }
        delete prior.memories[0].relay;
        const revoked = await saveKinCircle(circle);
        expect(await kinOwnerHint(owner.id, '聚餐')).toBe('');
        await saveKinCircle({ ...revoked, contacts: [] });
        expect(await DB.getCharacter(character.id)).toEqual(character);
    });

    it('同名的不同来源分别确认，重复添加同一来源会被拒绝，删除再建不恢复旧记忆', async () => {
        const input = draft();
        const first = { ...friend(), source: 'phone' as const, sourceId: 'same' };
        const second = { ...friend(), source: 'ins' as const, sourceId: 'same', memories: [], messages: [] };
        input.contacts = [first, second];
        const saved = await saveKinCircle(input);
        expect(saved.contacts[1].memories).toHaveLength(0);
        await expect(saveKinCircle({ ...saved, contacts: [...saved.contacts, { ...first, id: kinId() }] }))
            .rejects.toThrow('已从该来源添加');
        const removed = await saveKinCircle({ ...saved, contacts: [second] });
        const replacement = { ...first, id: kinId(), memories: [], messages: [] };
        const fresh = await saveKinCircle({ ...removed, contacts: [second, replacement] });
        expect(fresh.contacts[1].id).not.toBe(first.id);
        expect(JSON.stringify(fresh)).not.toMatch(/原文|聚餐/);
        await expect(saveKinCircle(saved)).rejects.toThrow('已更新');
    });

    it('升级末尾即使 put 成功后配额异常中断，角色与标记仍一起回滚', async () => {
        const initial = await saveKinCircle(draft());
        const put = IDBObjectStore.prototype.put;
        vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function(this: IDBObjectStore, value, id) {
            const req = put.call(this, value, id);
            if (this.name === 'assets' && value.id === relayKey) req.addEventListener('success', () => this.transaction.abort());
            return req;
        });
        await expect(promoteKin(owner.id, initial.contacts[0].id, initial.revision)).rejects.toThrow();
        expect(await DB.getAllCharacters()).toHaveLength(2);
        expect(await readKinCircle(owner.id)).toEqual(initial);
    });
});
