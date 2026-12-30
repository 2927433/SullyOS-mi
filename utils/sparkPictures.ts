import type { CharacterProfile, SocialPost } from '../types';
import type { SparkConfig } from './sparkTypes';
import { readSparkConfig, saveSparkImage } from './sparkStore';
import { sparkPrivacy } from './sparkWorld';
import { openDB } from './db';
import { buildNaiRequest, type NaiState } from './nai';
import { generateNaiImages, loadNaiState } from './naiService';

// A job may wait behind other photos. Recheck the saved post before spending a request.
async function loadPost(id: string): Promise<SocialPost | undefined> {
    const db = await openDB();
    const request = db.transaction('social_posts').objectStore('social_posts').get(id);
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function inScope(charId: string, post: SocialPost) {
    return !!charId && post.sparkScopeCharId === charId && post.authorType !== 'user'
        && (!post.authorCharId || post.authorCharId === charId)
        && (post.authorType !== 'character' || post.authorCharId === charId);
}

function photoSettings(source: NaiState, charId: string): NaiState {
    // Imported PNG parameters can carry prompts or even a previous subject's images.
    const parameters = { ...source.parameters };
    for (const key of Object.keys(parameters)) {
        if (/^(?:director_reference_|reference_|v4_|characterPrompts|image|mask|img2img|prompt|negative_prompt)/.test(key)) {
            delete parameters[key];
        }
    }
    parameters.n_samples = 1;
    const profile = charId && source.characters[charId];
    return {
        ...source, parameters, promptApi: undefined, references: [], referenceMode: 'none',
        characters: profile ? { [charId]: { ...profile, includeUser: false } } : {},
    };
}

async function render(charId: string, config: SparkConfig, post: SocialPost, index: number, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const [current, saved] = await Promise.all([readSparkConfig(charId), loadPost(post.id)]);
    if (!current || current.revision !== config.revision || current.pictures !== config.pictures
        || !saved || !inScope(charId, saved) || saved.accountId !== post.accountId
        || saved.prompts?.[index] !== post.prompts?.[index] || saved.images?.[index]) return;
    const prompt = saved.prompts?.[index]?.trim();
    if (!prompt || sparkPrivacy(current)(prompt)) return;
    const subject = saved.authorType === 'character' && !saved.anonymous && saved.photoType === 'selfie' ? charId : '';
    const state = photoSettings(await loadNaiState(), subject);
    const request = buildNaiRequest(state, subject, prompt, 'watermark, logo', undefined, { photoType: saved.photoType });
    const profile = state.characters[subject];
    // Raw V4 Vibes would cause a second /encode-vibe request. Only pass ready references.
    const useSavedReferences = !!profile && (profile.referenceMode === 'precise'
        || (profile.referenceMode === 'vibe' && !!profile.references?.some(r => r.enabled)
            && profile.references.every(r => !r.enabled || r.encodingOnly || !request.model.startsWith('nai-diffusion-4'))));
    signal?.throwIfAborted();
    const [image] = await generateNaiImages(state, request, signal, { charId: subject, useSavedReferences });
    signal?.throwIfAborted();
    if (!image?.token) throw new Error('没有收到照片，请稍后再试');
    await saveSparkImage(charId, post.id, index, image.token, current.revision);
}

// The shared image service runs one task at a time. A tap during auto rendering joins that task.
const pending = new Map<string, Promise<void>>();
let queue = Promise.resolve();

export function generateSparkPicture(char: CharacterProfile, config: SparkConfig, post: SocialPost, index: number, signal?: AbortSignal): Promise<void> {
    if (config.pictures === 'text' || !inScope(char.id, post) || !Number.isInteger(index) || index < 0
        || !post.prompts?.[index]?.trim() || post.images?.[index]) return Promise.resolve();
    const key = JSON.stringify([char.id, config.revision, post.id, index]);
    const running = pending.get(key);
    if (running) return running;
    const job = queue.then(() => render(char.id, config, post, index, signal)).finally(() => pending.delete(key));
    pending.set(key, job);
    queue = job.catch(() => {});
    return job;
}

export async function autoSparkPictures(char: CharacterProfile, config: SparkConfig, posts: SocialPost[], signal?: AbortSignal): Promise<void> {
    if (config.pictures !== 'auto') return;
    for (const post of posts) {
        // A secret account must look just like any other public blogger.
        if (config.onlyChar && (post.authorType !== 'character' || post.accountId?.startsWith('npc:'))) continue;
        for (let index = 0; index < (post.prompts?.length ?? 0); index++) {
            await generateSparkPicture(char, config, post, index, signal);
        }
    }
}
