import type { CharacterProfile, SocialPost } from '../types';
import type { SparkConfig } from './sparkTypes';
import { readSparkPicture, saveSparkImage, sameSparkPicture, sparkPicturePrompt } from './sparkStore';
import { sparkPrivacy } from './sparkWorld';
import { buildNaiRequest, emptyNaiCharacter, type NaiState } from './nai';
import { generateNaiImages, loadNaiState } from './naiService';

function inScope(charId: string, post: SocialPost) {
    return !!charId && post.sparkScopeCharId === charId && post.authorType !== 'user'
        && (!post.authorCharId || post.authorCharId === charId);
}

function photoSettings(source: NaiState, charId: string, presetId?: string, redraw?: boolean): NaiState {
    if (presetId && !source.presets.some(p => p.id === presetId)) throw new Error('所选画师组合已不存在，请重新选择');
    // Imported PNG parameters can carry prompts or even a previous subject's images.
    const parameters = { ...source.parameters };
    for (const key of Object.keys(parameters)) {
        if (/^(?:director_reference_|reference_|v4_|characterPrompts|image|mask|img2img|prompt|negative_prompt)/.test(key)) {
            delete parameters[key];
        }
    }
    parameters.n_samples = 1;
    if (redraw) parameters.seed = -1;
    const profile = charId && (source.characters[charId] || emptyNaiCharacter());
    return {
        ...source, parameters, promptApi: undefined, references: [], referenceMode: 'none',
        defaultPresetId: presetId ?? source.defaultPresetId,
        characters: profile ? { [charId]: { ...profile, presetId: presetId ?? profile.presetId, includeUser: false } } : {},
    };
}

// One shared image service for ins and Moments. Only a named selfie may carry
// the owner's appearance. Settings and imported prompts are never written back.
export async function renderSocialPicture({prompt,subject,photoType,presetId,signal,redraw}: {
    prompt:string; subject:string; photoType?:SocialPost['photoType']; presetId?:string; signal?:AbortSignal; redraw?:boolean;
}):Promise<string> {
    signal?.throwIfAborted();
    if (!prompt.trim()) throw new Error('暂时没有可用的照片描述');
    if (photoType !== 'selfie' || subject === '__user__') subject = '';
    const state = photoSettings(await loadNaiState(),subject,presetId,redraw);
    const request = buildNaiRequest(state,subject,prompt,'watermark, logo',undefined,{photoType});
    const profile = state.characters[subject];
    // Raw V4 Vibes would cause a second /encode-vibe request. Only pass ready references.
    const useSavedReferences = !!profile && (profile.referenceMode === 'precise'
        || (profile.referenceMode === 'vibe' && !!profile.references?.some(r => r.enabled)
            && profile.references.every(r => !r.enabled || r.encodingOnly || !request.model.startsWith('nai-diffusion-4'))));
    signal?.throwIfAborted();
    const [image] = await generateNaiImages(state, request, signal, { charId: subject, useSavedReferences });
    signal?.throwIfAborted();
    if (!image?.token) throw new Error('没有收到照片，请稍后再试');
    return image.token;
}

// The shared image service runs one task at a time. A tap during auto rendering joins that task.
const pending = new Map<string, Promise<void>>();
let queue = Promise.resolve();

export function queueSocialPicture(key:string, run:()=>Promise<void>):Promise<void> {
    const running = pending.get(key);
    if (running) return running;
    const job = queue.then(run).finally(() => pending.delete(key));
    pending.set(key, job);
    queue = job.catch(() => {});
    return job;
}

export function generateSparkPicture(char: CharacterProfile, config: SparkConfig, post: SocialPost, index: number, signal?: AbortSignal, redraw = false): Promise<void> {
    if (config.pictures === 'text' || !inScope(char.id, post) || !Number.isInteger(index) || index < 0
        || !sparkPicturePrompt(post,index) || (!!post.images?.[index] !== redraw)) return Promise.resolve();
    const key = 'ins:' + JSON.stringify([char.id,config.revision,post.id,index]);
    return queueSocialPicture(key,async () => {
        signal?.throwIfAborted();
        const snapshot = await readSparkPicture(char.id,post.id,config.revision);
        if (!snapshot) return;
        const {current,saved} = snapshot;
        if (current.pictures !== config.pictures || !inScope(char.id,saved) || !sameSparkPicture(saved,post,index)) return;
        const prompt = sparkPicturePrompt(saved,index);
        if (!prompt || sparkPrivacy(current)(prompt)) return;
        const named = saved.authorType === 'character' && saved.authorCharId === char.id
            && saved.anonymous === false && saved.photoType === 'selfie'
            && current.accounts.some(a => a.kind === 'character' && !a.anonymous && a.id === saved.accountId);
        const ref = await renderSocialPicture({
            prompt,subject:named ? char.id : '',photoType:saved.photoType,
            presetId:named ? current.selfiePresetId : current.picturePresetId,signal,redraw,
        });
        signal?.throwIfAborted();
        await saveSparkImage(char.id,post.id,index,ref,current.revision,saved,current);
    });
}

export async function autoSparkPictures(char: CharacterProfile, config: SparkConfig, posts: SocialPost[], signal?: AbortSignal): Promise<void> {
    if (config.pictures !== 'auto') return;
    for (const post of posts) {
        // A secret account must look just like any other public blogger.
        if (config.onlyChar && (post.authorType !== 'character' || post.accountId?.startsWith('npc:'))) continue;
        for (let index = 0; index < (post.prompts?.length ?? 0); index++) {
            if (!post.prompts?.[index]?.trim()) continue; // Descriptions alone are for manual requests.
            await generateSparkPicture(char, config, post, index, signal);
        }
    }
}
