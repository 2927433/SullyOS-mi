import JSZip from 'jszip';
import { beforeEach, expect, it } from 'vitest';
import type { FullBackupData } from '../types';
import { assembleV2Backup, writeV2Backup } from './backupFormat';
import { DB } from './db';
import { exportKinText, includeKinAsset } from './kinBackup';
import { readKinCircle, type KinCircle } from './kinCircle';

const header = { version: 3, timestamp: 1 };
const id = 'kin-circle:v1:a';
const relay = 'kin-relay:v1:a';
const sample: KinCircle = {
    ownerId: 'a', apiId: 'chosen', revision: 5, contacts: [{
        id: 'c', name: '小林', bio: '书店店员', knowledge: 'public', relation: '朋友', known: '',
        avatar: 'data:image/png;base64,YWJj',
        messages: [{ id: 's', text: '只告诉你的事', role: 'user', at: 10 }],
        memories: [{ id: 'm', kind: 'plan', at: 20, text: '周末见', relay: '周末见面' }],
    }],
};
const other = { ...sample, ownerId: 'b' };
beforeEach(async () => {
    await DB.deleteDB();
    await DB.saveAssetRaw(id, sample);
    await DB.saveAssetRaw(relay, true);
    await DB.saveAssetRaw('old-ordinary', '旧资源');
});

it('文字分片往返保留私信和记忆，剥离头像，保留其他圈和普通资源', async () => {
    const circles = await exportKinText();
    expect(circles).toHaveLength(1);
    expect(JSON.stringify(circles)).not.toMatch(/avatar|base64|旧资源/);
    expect(await readKinCircle('a')).toEqual(sample);
    const zip = new JSZip();
    const manifest = await writeV2Backup(zip, {
        ...header, collaborationBackupMode: 'text_only', kinCircles: circles,
    }, { mode: 'text_only' });
    const parsed = await assembleV2Backup(zip, manifest);
    await DB.deleteAsset(id);
    await DB.deleteAsset(relay);
    await DB.saveAssetRaw('kin-circle:v1:b', other);
    await DB.importFullData({ ...header, ...parsed });
    expect(await readKinCircle('a')).toEqual(circles[0]);
    expect(await DB.getAssetRaw(relay)).toBe(true);
    expect(await readKinCircle('b')).toEqual(other);
    expect(await DB.getAssetRaw('old-ordinary')).toBe('旧资源');
});

it('文字恢复只保留同圈同联系人现有头像', async () => {
    const incoming = { ...sample, contacts: [
        { ...sample.contacts[0], avatar: '外来图片', name: '新称呼' },
        { ...sample.contacts[0], avatar: '外来图片', id: 'new' },
    ] };
    await DB.importFullData({ ...header, collaborationBackupMode: 'text_only', kinCircles: [incoming, other] });
    const { contacts } = await readKinCircle('a');
    expect(contacts[0].name).toBe('新称呼');
    expect(contacts[0].avatar).toBe(sample.contacts[0].avatar);
    expect(contacts[1].avatar).toBeUndefined();
    expect((await readKinCircle('b')).contacts[0].avatar).toBeUndefined();
});

it.each(['media_only', undefined] as const)('媒体补丁不导出、导入或清空亲友数据（%s）', async mode => {
    const rows = await DB.getAllAssets();
    const exported = rows.filter(r => includeKinAsset(r.id, 'media_only'));
    expect(exported.map(r => r.id)).toEqual(['old-ordinary']);
    await DB.importFullData({
        ...header, collaborationBackupMode: mode, mediaAssets: [], kinCircles: [other],
        assets: [{ id, data: 'invalid' }, { id: relay, data: 'invalid' }, { id: 'new', data: '新资源' }],
    });
    expect(await readKinCircle('a')).toEqual(sample);
    expect(await DB.getAssetRaw(relay)).toBe(true);
    expect(await DB.getAssetRaw('kin-circle:v1:b')).toBeNull();
    expect(await DB.getAssetRaw('old-ordinary')).toBeNull();
    expect(await DB.getAssetRaw('new')).toBe('新资源');
});

it('全量资源包含圈子，重新计算授权索引，替换旧圈', async () => {
    await DB.saveAssetRaw(id, { ...sample, contacts: [] });
    const rows = await DB.getAllAssets();
    const assets = rows.filter(r => includeKinAsset(r.id, 'full'));
    expect(assets.map(r => r.id)).toContain(id);
    expect(assets.map(r => r.id)).not.toContain(relay);
    await DB.saveAssetRaw('kin-circle:v1:b', other);
    await DB.importFullData({ ...header, collaborationBackupMode: 'full', assets: rows });
    expect((await readKinCircle('a')).contacts).toEqual([]);
    expect(await DB.getAssetRaw(relay)).toBe(false);
    expect(await DB.getAssetRaw('kin-circle:v1:b')).toBeNull();
});

it('损坏的圈记录在写入前中止，不覆盖本地圈或清空其他资源', async () => {
    for (const item of [{ ...sample, revision: 0 }, { ...sample, ownerId: '' }]) {
        const backup: FullBackupData = { ...header, kinCircles: [item], collaborationBackupMode: 'text_only' };
        await expect(DB.importFullData(backup)).rejects.toThrow('亲友圈');
    }
    await expect(DB.importFullData({ ...header, assets: [{ id, data: 'malformed' }] })).rejects.toThrow('亲友圈');
    expect(await readKinCircle('a')).toEqual(sample);
    expect(await DB.getAssetRaw('old-ordinary')).toBe('旧资源');
});
