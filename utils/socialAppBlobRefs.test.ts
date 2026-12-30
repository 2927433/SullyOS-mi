import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REF_SOURCE_STORES } from './blobGc';

// Spark 旧背景和头像仍可读取。新图在每个空间的账号资料上只留 blobref 令牌。
//
// 这组用例是源码锚——写端一旦退回 processImage（吐 data URL）、或读端退回裸 <img src=...>，
// 都会在这里挂掉。写端和读端必须同进同退：只改一边就是「存了令牌但渲染不出来」或
// 「界面认令牌但库里还在攒 base64」。
const SETTINGS = readFileSync(path.resolve(__dirname, '../components/social/SparkSettings.tsx'), 'utf8');
const SOCIAL_APP = readFileSync(path.resolve(__dirname, '../apps/SocialApp.tsx'), 'utf8');
const FEED = readFileSync(path.resolve(__dirname, '../components/social/SparkFeed.tsx'), 'utf8');
const STORE = readFileSync(path.resolve(__dirname, 'sparkStore.ts'), 'utf8');

describe('Spark 主页背景与头像存 blobref 令牌', () => {
    it('写端产出令牌，不再往 assets 行里塞 data URL', () => {
        // 头像和背景共用上传路径。真实表单提交另见 sparkSettings.test.ts。
        expect(SETTINGS).toContain("pick('cover', e.target)");
        expect(SETTINGS).toContain("pick('avatar', e.target)");
        expect(SETTINGS).toContain("const blob = await processImageToBlob(file, field === 'cover' ? { skipCompression: true }");
        expect(SETTINGS).toContain("const token = await putImageBlob(blob)");
        expect(SETTINGS).toContain('setAccount({ ...account, [field]: token })');
        expect(SETTINGS).not.toMatch(/\bprocessImage\s*\(/);
        expect(STORE).toMatch(/assets\.put\(\{\s*id:\s*configPrefix\s*\+\s*id,\s*data:\s*next\s*}/);
    });

    it('读端保留原有图片，账号、帖子与评论中的头像走 TokenImg', () => {
        expect(STORE).toContain("DB.getAssetRaw('spark_user_bg')");
        expect(STORE).toContain("DB.getAsset('spark_social_profile')");
        expect(SETTINGS).toContain('<TokenImg value={account.cover}');
        expect(SOCIAL_APP).toContain('<TokenImg value={account.cover}');
        expect(SETTINGS).toContain('<Avatar name={account.handle} value={account.avatar}');
        expect(SETTINGS).toContain('<TokenImg value={value}');
        expect(FEED).toContain('<TokenImg value={a.avatar}');
        expect(FEED).toMatch(/avatar:\s*p\.authorAvatar/);
        expect(FEED).toMatch(/avatar:\s*c\.authorAvatar/);
        expect(FEED).toContain('<Avatar a={actor}');
        expect(SETTINGS + SOCIAL_APP + FEED).not.toMatch(/<img\b[^>]*\bsrc=\{[^}]*?(?:cover|avatar|authorAvatar)\}/i);
    });

    it('spark_* 所在的 assets 表在孤儿 GC 的引用面清单里（否则转出的图会被当垃圾删）', () => {
        expect(REF_SOURCE_STORES).toContain('assets');
    });
});
