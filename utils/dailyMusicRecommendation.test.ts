import { describe, expect, it, vi, beforeEach } from 'vitest';
import { buildDailyMusicSearchTerms, buildDailyMusicRecommendationItems, createDailyMusicRecommendation, getSharedMusicSongs, getDailyMusicFeedback, rankDailyMusicCandidates, recordDailyMusicFeedback } from './dailyMusicRecommendation';
import { DB } from './db';

vi.mock('./db', () => ({ DB: { getMessagesByCharId: vi.fn() } }));

describe('daily music recommendation helpers', () => {
    beforeEach(() => { vi.mocked(DB.getMessagesByCharId).mockReset(); localStorage.clear(); });

    it('extracts and deduplicates user-shared music cards', async () => {
        vi.mocked(DB.getMessagesByCharId).mockResolvedValue([
            { id: 1, charId: 'c1', role: 'user', type: 'music_card', content: '', timestamp: 10, metadata: { intent: 'share', song: { songId: 7, name: '夜曲', artists: '周杰伦' } } },
            { id: 2, charId: 'c1', role: 'user', type: 'music_card', content: '', timestamp: 20, metadata: { intent: 'share', song: { songId: 7, name: '夜曲', artists: '周杰伦' } } },
            { id: 3, charId: 'c1', role: 'user', type: 'text', content: '', timestamp: 30, metadata: { intent: 'share' } },
        ] as any);
        await expect(getSharedMusicSongs('c1')).resolves.toEqual([
            expect.objectContaining({ id: 7, name: '夜曲', source: 'shared' }),
        ]);
    });

    it('combines profile and shared-song search terms without duplicates', () => {
        expect(buildDailyMusicSearchTerms({
            signatureArtists: [{ name: '周杰伦' }], genreTags: ['R&B'],
        } as any, [{ id: 7, name: '夜曲', artists: '周杰伦' } as any])).toEqual(['周杰伦', 'R&B', '夜曲']);
    });

    it('creates a bounded daily record', () => {
        const record = createDailyMusicRecommendation('c1', Array.from({ length: 8 }, (_, i) => ({
            song: { id: i + 1, name: `歌${i}`, artists: '', album: '', albumPic: '', duration: 0, fee: 0 },
            reason: '适合今天',
        })));
        expect(record.id).toContain('daily-music-c1-');
        expect(record.items).toHaveLength(5);
    });

    it('learns likes and skips per character and ranks future candidates', () => {
        recordDailyMusicFeedback('c1', { id: 7, artists: '周杰伦 / 方文山' }, 'liked');
        recordDailyMusicFeedback('c1', { id: 8, artists: '陈奕迅' }, 'skipped');
        const profile = getDailyMusicFeedback('c1');
        expect(profile.likedSongIds).toContain(7);
        expect(profile.skippedSongIds).toContain(8);
        const ranked = rankDailyMusicCandidates([
            { id: 8, artists: '陈奕迅' },
            { id: 9, artists: '周杰伦' },
            { id: 7, artists: '周杰伦' },
        ], profile);
        expect(ranked.map(song => song.id)).toEqual([7, 9, 8]);
    });

    it('uses shared songs as taste references and prefers fresh candidates', () => {
        const shared = [{ id: 7, name: '我分享过', artists: '参考歌手', album: '', albumPic: '', duration: 0, fee: 0, source: 'shared' as const }];
        const fresh = [
            { id: 8, name: '新推荐 A', artists: '新歌手', album: '', albumPic: '', duration: 0, fee: 0, source: 'taste' as const },
            { id: 9, name: '新推荐 B', artists: '新歌手', album: '', albumPic: '', duration: 0, fee: 0, source: 'taste' as const },
        ];
        const items = buildDailyMusicRecommendationItems('c1', '角色', { genreTags: ['R&B'], playlists: [] } as any, shared, fresh);
        expect(items.map(item => item.song.id)).toEqual([8, 9, 7]);
        expect(items[2].reason).toContain('分享的曲风');
    });
});
