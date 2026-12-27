import type { CharMusicProfile, CharPlaylistSong, Message } from '../types';
import { DB } from './db';

/** A light-weight song snapshot used by the daily recommendation card. */
export type DailyMusicSong = CharPlaylistSong & {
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

const CACHE_KEY = 'sullyos_daily_music_recommendations_v1';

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
    for (const song of sharedSongs.slice(0, 3)) {
        if (song.name) terms.push(song.name);
        if (song.artists) terms.push(song.artists);
    }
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
