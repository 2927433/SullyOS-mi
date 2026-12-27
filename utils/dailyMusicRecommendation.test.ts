import { describe, expect, it, vi, beforeEach } from 'vitest';
import { buildDailyMusicSearchTerms, createDailyMusicRecommendation, getSharedMusicSongs } from './dailyMusicRecommendation';
import { DB } from './db';

vi.mock('./db', () => ({ DB: { getMessagesByCharId: vi.fn() } }));

describe('daily music recommendation helpers', () => {
    beforeEach(() => vi.mocked(DB.getMessagesByCharId).mockReset());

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
});
