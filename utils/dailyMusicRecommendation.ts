import type { CharMusicProfile, CharPlaylistSong, Message } from '../types';
import { DB } from './db';

/** A light-weight song snapshot used by the daily recommendation card. */
export type DailyMusicSong = Omit<CharPlaylistSong, 'source'> & {
    /** `shared` means the user previously sent this song to the character. */
    source?: 'shared' | 'taste';
};

export interface DailyMusicRecommendationItem {
    song: DailyMusicSong;
    reason: string;
    context?: string;
    feedback?: 'liked' | 'skipped';
}

export interface DailyMusicRecommendation {
    id: string;
    charId: string;
    dateKey: string;
    items: DailyMusicRecommendationItem[];
    createdAt: number;
    updatedAt: number;
}

export interface DailyMusicFeedbackProfile {
    charId: string;
    likedSongIds: number[];
    skippedSongIds: number[];
    likedArtists: string[];
    skippedArtists: string[];
    updatedAt: number;
}

// v2 drops first-stage cards that could be filled entirely with previously
// shared songs. Fresh discoveries now get a new cache namespace.
const CACHE_KEY = 'sullyos_daily_music_recommendations_v2';
const FEEDBACK_KEY = 'sullyos_daily_music_feedback_v1';

const localDateKey = (at = new Date()): string => {
    const y = at.getFullYear();
    const m = `${at.getMonth() + 1}`.padStart(2, '0');
    const d = `${at.getDate()}`.padStart(2, '0');
    return `${y}-${m}-${d}`;
};

const safeSong = (value: any, source?: DailyMusicSong['source']): DailyMusicSong | null => {
    const id = Number(value?.id ?? value?.songId);
    const name = typeof value?.name === 'string' ? value.name.trim() : '';
    if (!Number.isSafeInteger(id) || !name) return null;
    return {
        id,
        name: name.slice(0, 200),
        artists: String(value?.artists || '').slice(0, 200),
        album: String(value?.album || '').slice(0, 200),
        albumPic: String(value?.albumPic || ''),
        duration: Number.isFinite(Number(value?.duration)) ? Number(value.duration) : 0,
        fee: Number.isFinite(Number(value?.fee)) ? Number(value.fee) : 0,
        source,
    };
};

const readCache = (): DailyMusicRecommendation[] => {
    try {
        const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
        if (!Array.isArray(raw)) return [];
        return raw.filter(item => item && typeof item.charId === 'string' && typeof item.dateKey === 'string');
    } catch {
        return [];
    }
};

const writeCache = (records: DailyMusicRecommendation[]) => {
    try {
        // Keep a modest local history. Daily cards are disposable and should not grow forever.
        localStorage.setItem(CACHE_KEY, JSON.stringify(records.slice(-120)));
    } catch {
        // A full or unavailable localStorage must not break the music app.
    }
};

const readFeedback = (): DailyMusicFeedbackProfile[] => {
    try {
        const raw = JSON.parse(localStorage.getItem(FEEDBACK_KEY) || '[]');
        return Array.isArray(raw) ? raw.filter(item => item && typeof item.charId === 'string') : [];
    } catch { return []; }
};

const writeFeedback = (records: DailyMusicFeedbackProfile[]) => {
    try { localStorage.setItem(FEEDBACK_KEY, JSON.stringify(records.slice(-80))); } catch { /* local-only best effort */ }
};

export const getDailyMusicFeedback = (charId: string): DailyMusicFeedbackProfile => {
    return readFeedback().find(item => item.charId === charId) || {
        charId, likedSongIds: [], skippedSongIds: [], likedArtists: [], skippedArtists: [], updatedAt: 0,
    };
};

/** Store preference signals per character. This is music-local data, separate from chat and memory palace. */
export const recordDailyMusicFeedback = (
    charId: string,
    song: Pick<DailyMusicSong, 'id' | 'artists'>,
    feedback: 'liked' | 'skipped',
): DailyMusicFeedbackProfile => {
    const all = readFeedback().filter(item => item.charId !== charId);
    const current = getDailyMusicFeedback(charId);
    const songId = Number(song.id);
    const artists = String(song.artists || '').split(/\s*(?:\/|、|,|，|&|·)\s*/).map(item => item.trim()).filter(Boolean);
    const likedSongIds = new Set(current.likedSongIds || []);
    const skippedSongIds = new Set(current.skippedSongIds || []);
    const likedArtists = new Set(current.likedArtists || []);
    const skippedArtists = new Set(current.skippedArtists || []);
    if (feedback === 'liked') {
        likedSongIds.add(songId); skippedSongIds.delete(songId);
        artists.forEach(artist => { likedArtists.add(artist); skippedArtists.delete(artist); });
    } else {
        skippedSongIds.add(songId); likedSongIds.delete(songId);
        artists.forEach(artist => { skippedArtists.add(artist); likedArtists.delete(artist); });
    }
    const next: DailyMusicFeedbackProfile = {
        charId,
        likedSongIds: [...likedSongIds].slice(-200),
        skippedSongIds: [...skippedSongIds].slice(-200),
        likedArtists: [...likedArtists].slice(-100),
        skippedArtists: [...skippedArtists].slice(-100),
        updatedAt: Date.now(),
    };
    all.push(next); writeFeedback(all); return next;
};

/** Rank candidates using learned feedback while preserving the original order for ties. */
export const rankDailyMusicCandidates = <T extends Pick<DailyMusicSong, 'id' | 'artists'>>(
    candidates: T[],
    feedback: DailyMusicFeedbackProfile,
): T[] => {
    const likedSongs = new Set(feedback.likedSongIds || []);
    const skippedSongs = new Set(feedback.skippedSongIds || []);
    const likedArtists = new Set(feedback.likedArtists || []);
    const skippedArtists = new Set(feedback.skippedArtists || []);
    const artistNames = (song: T) => String(song.artists || '').split(/\s*(?:\/|、|,|，|&|·)\s*/).map(item => item.trim()).filter(Boolean);
    return candidates.map((song, index) => {
        const artists = artistNames(song);
        const score = (likedSongs.has(song.id) ? 100 : 0)
            - (skippedSongs.has(song.id) ? 120 : 0)
            + artists.filter(artist => likedArtists.has(artist)).length * 12
            - artists.filter(artist => skippedArtists.has(artist)).length * 16;
        return { song, index, score };
    }).sort((a, b) => b.score - a.score || a.index - b.index).map(item => item.song);
};

/** Merge shared songs, local taste playlists and search hits for any caller. */
export const buildDailyMusicRecommendationItems = (
    charId: string,
    charName: string,
    profile: CharMusicProfile,
    sharedSongs: DailyMusicSong[],
    searchedSongs: DailyMusicSong[] = [],
): DailyMusicRecommendationItem[] => {
    const candidates: DailyMusicSong[] = [...sharedSongs];
    for (const playlist of profile.playlists || []) {
        for (const song of playlist.songs || []) {
            candidates.push({ ...song, source: song.source === 'user' ? 'shared' : 'taste' });
        }
    }
    candidates.push(...searchedSongs);
    const seen = new Set<number>();
    const unique = candidates.filter(song => {
        if (!Number.isSafeInteger(song.id) || !song.name?.trim() || seen.has(song.id)) return false;
        seen.add(song.id);
        return true;
    });
    const feedback = getDailyMusicFeedback(charId);
    const sharedIds = new Set(sharedSongs.map(song => song.id));
    // Shared songs are style references. Prefer fresh search/profile candidates so a
    // recommendation card does not simply repeat the user's previous shares. Keep
    // shared songs as a fallback for offline or sparse candidate pools.
    const fresh = unique.filter(song => song.source !== 'shared' && !sharedIds.has(song.id));
    const sharedFallback = unique.filter(song => song.source === 'shared' || sharedIds.has(song.id));
    const ranked = [
        ...rankDailyMusicCandidates(fresh, feedback),
        ...rankDailyMusicCandidates(sharedFallback, feedback),
    ].slice(0, 5);
    return ranked.map(song => ({
        song,
        reason: song.source === 'shared'
            ? `从你分享的曲风出发，${charName}觉得这首适合今天。`
            : `${charName}觉得这首和自己的${profile.genreTags?.slice(0, 2).join('、') || '音乐口味'}很合拍。`,
    }));
};
/** Read today's cached card without making a network request. */
export const getDailyMusicRecommendation = (
    charId: string,
    dateKey = localDateKey(),
): DailyMusicRecommendation | null => {
    if (!charId) return null;
    return readCache().find(item => item.charId === charId && item.dateKey === dateKey) || null;
};

export const saveDailyMusicRecommendation = (
    record: DailyMusicRecommendation,
): DailyMusicRecommendation => {
    const records = readCache().filter(item => !(item.charId === record.charId && item.dateKey === record.dateKey));
    const next = { ...record, updatedAt: Date.now() };
    records.push(next);
    writeCache(records);
    return next;
};

export const updateDailyMusicRecommendationFeedback = (
    charId: string,
    songId: number,
    feedback: 'liked' | 'skipped' | undefined,
    dateKey = localDateKey(),
): DailyMusicRecommendation | null => {
    const current = getDailyMusicRecommendation(charId, dateKey);
    if (!current) return null;
    const item = current.items.find(entry => entry.song.id === songId);
    if (item && feedback) recordDailyMusicFeedback(charId, item.song, feedback);
    const next = saveDailyMusicRecommendation({
        ...current,
        items: current.items.map(item => item.song.id === songId ? { ...item, feedback } : item),
    });
    return next;
};

export const clearDailyMusicRecommendation = (charId: string, dateKey = localDateKey()): void => {
    writeCache(readCache().filter(item => !(item.charId === charId && item.dateKey === dateKey)));
};

/**
 * Extract songs the user previously shared with this character.
 * Music share messages already carry a compact `metadata.song` snapshot, so no
 * extra API call or memory-palace access is needed.
 */
export async function getSharedMusicSongs(charId: string, limit = 40): Promise<DailyMusicSong[]> {
    if (!charId) return [];
    let messages: Message[] = [];
    try {
        messages = await DB.getMessagesByCharId(charId, true);
    } catch {
        return [];
    }
    const result: DailyMusicSong[] = [];
    const seen = new Set<number>();
    for (const message of messages.slice().sort((a, b) => b.timestamp - a.timestamp)) {
        if (message.type !== 'music_card' || message.metadata?.intent !== 'share') continue;
        const song = safeSong(message.metadata?.song, 'shared');
        if (!song || seen.has(song.id)) continue;
        seen.add(song.id);
        result.push(song);
        if (result.length >= limit) break;
    }
    return result;
}

/** Build deterministic search seeds for the candidate search stage. */
export const buildDailyMusicSearchTerms = (
    profile: CharMusicProfile | undefined,
    sharedSongs: DailyMusicSong[],
): string[] => {
    const terms: string[] = [];
    for (const artist of profile?.signatureArtists || []) {
        if (artist?.name?.trim()) terms.push(artist.name.trim());
    }
    for (const genre of profile?.genreTags || []) {
        if (genre?.trim()) terms.push(genre.trim());
    }
    // Shared songs are taste anchors. Search their artists before individual
    // titles so the pool explores the catalogue instead of repeating exact shares.
    for (const song of sharedSongs.slice(0, 6)) if (song.artists) terms.push(song.artists);
    for (const song of sharedSongs.slice(0, 3)) if (song.name) terms.push(song.name);
    return Array.from(new Set(terms.map(item => item.trim()).filter(Boolean))).slice(0, 12);
};

export const createDailyMusicRecommendation = (
    charId: string,
    items: DailyMusicRecommendationItem[],
    dateKey = localDateKey(),
): DailyMusicRecommendation => {
    const now = Date.now();
    return {
        id: `daily-music-${charId}-${dateKey}`,
        charId,
        dateKey,
        items: items.slice(0, 5),
        createdAt: now,
        updatedAt: now,
    };
};

export const dailyMusicDateKey = localDateKey;
