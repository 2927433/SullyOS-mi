// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, SocialPost, UserProfile } from '../types';
import SparkStudio from '../components/social/SparkStudio';
import { DB } from './db';
import { defaultNaiState, emptyNaiCharacter, NAI_ASSET_ID } from './nai';
import { autoSparkPictures, generateSparkPicture } from './sparkPictures';
import { commitSparkBatch, readSparkData, saveSparkConfig } from './sparkStore';
import type { SparkAccount, SparkConfig } from './sparkTypes';
import { handleLocalBack } from './localBackHandlers';
import { putImageBlob } from './blobRef';

vi.mock('./blobRef', async importOriginal => ({
    ...await importOriginal<typeof import('./blobRef')>(),
    putImageBlob: vi.fn(async () => 'blobref:b_' + crypto.randomUUID()),
}));
vi.mock('./file', () => ({ processImageToBlob: async (file: File) => file }));

const network = vi.fn<typeof fetch>();
const char = { id: 'cat', name: 'Cat' } as CharacterProfile;
const user = { name: 'Me' } as UserProfile;
const stranger: SparkAccount = { id: 'npc:skye', kind: 'stranger', handle: 'skye', avatar: '', bio: '', note: '', anonymous: false, allowReveal: false };
let config: SparkConfig;
let selfie: SocialPost, landscape: SocialPost, unknown: SocialPost;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', network);
    network.mockImplementation(async () => new Response('image', { headers: { 'Content-Type': 'image/png' } }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('Spark photos', () => {
    beforeEach(async () => {
        await DB.saveCharacter(char);
        const data = await readSparkData(char, user);
        config = await saveSparkConfig(char.id, { ...data.config, world:undefined, presetId: 'independent', pictures: 'tap' });
        const authorId = config.accounts.find(a => a.kind === 'character')!.id;
        const draft = { content: 'A day out', images: [], tags: [], authorId };
        [selfie, landscape, unknown] = await commitSparkBatch(char.id, config, {
            strangers: [stranger], interactions: [], follows: [],
            posts: [
                { ...draft, prompts: ['beach portrait', 'sunset portrait'], photoType: 'selfie' },
                { ...draft, prompts: ['beach'], photoType: 'scenery' },
                { ...draft, prompts: ['candid selfie'], photoType: 'selfie', authorId: stranger.id },
            ],
        });
        const state = defaultNaiState();
        state.connection.apiKey = 'test';
        state.promptApi = { enabled: true, apiKey: 'not-used', baseUrl: 'https://llm.invalid', model: 'not-used' };
        state.parameters.n_samples = 3;
        state.parameters.director_reference_images = ['imported-reference'];
        state.characters[char.id] = { ...emptyNaiCharacter(), positive: 'cat-profile', includeUser: true,
            referenceMode: 'vibe', references: [{ id: 'raw', imageToken: 'raw', name: 'raw', enabled: true, kind: 'character',
                strength: 1, fidelity: 1, informationExtracted: 1 }] };
        state.characters.__user__ = { ...emptyNaiCharacter(), positive: 'user-profile' };
        state.characters.other = { ...emptyNaiCharacter(), positive: 'other-profile' };
        await DB.saveAssetRaw(NAI_ASSET_ID, state);
    });

    it('blocks cross-world, disabled, stale, user, missing and already-filled slots', async () => {
        await autoSparkPictures(char, config, [selfie]);
        await generateSparkPicture(char, { ...config, pictures: 'text' }, selfie, 0);
        await generateSparkPicture(char, { ...config, revision: 'expired' }, selfie, 0);
        await generateSparkPicture(char, config, { ...selfie, sparkScopeCharId: 'other' }, 0);
        await generateSparkPicture(char, config, { ...selfie, authorCharId: 'other' }, 0);
        await generateSparkPicture(char, config, { ...selfie, authorType: 'user' }, 0);
        await generateSparkPicture(char, config, { ...selfie, images: ['/ok.jpg'] }, 0);
        await generateSparkPicture(char, config, selfie, 12);
        await DB.deleteSocialPost(selfie.id);
        await generateSparkPicture(char, config, selfie, 0);
        expect(network).not.toHaveBeenCalled();
    });

    it('respects newly blocked words on previously saved photo prompts', async () => {
        const updated = await saveSparkConfig(char.id, {...config,world:{secrets:'beach'}});
        await generateSparkPicture(char,updated,landscape,0);
        expect(network).not.toHaveBeenCalled();
    });
    it('one image request per slot with no vibe encoding, LLM, user or other-world appearance', async () => {
        await Promise.all([generateSparkPicture(char, config, selfie, 1), generateSparkPicture(char, config, selfie, 1)]);
        await generateSparkPicture(char, config, selfie, 1); // stale UI
        expect(network).toHaveBeenCalledTimes(1);
        const [endpoint, options] = network.mock.calls[0];
        expect(endpoint).toBe('https://image.novelai.net/ai/generate-image');
        expect(options?.body).toContain('cat-profile');
        expect(options?.body).not.toMatch(/imported-reference|user-profile|other-profile|beach portrait/);
        expect(JSON.parse(options?.body as string).parameters.n_samples).toBe(1);
        const saved = (await readSparkData(char, user)).posts.find(p => p.id === selfie.id)!;
        expect(saved.images).toEqual(['', expect.stringMatching(/^blobref:/)]);
        await generateSparkPicture(char, config, unknown, 0);
        await generateSparkPicture(char, config, landscape, 0);
        expect(network).toHaveBeenCalledTimes(3);
        for (const [, opts] of network.mock.calls.slice(1)) expect(opts?.body).not.toMatch(/-profile|imported-reference/);
    });

    it('uses GPT image directly when selected and does not fall back or retry on failure', async () => {
        const state = await DB.getAssetRaw(NAI_ASSET_ID);
        await DB.saveAssetRaw(NAI_ASSET_ID, { ...state, provider: 'gpt', gptImage: { official: { model: 'photo', apiKey: 'test' } } });
        config = await saveSparkConfig(char.id, { ...config, pictures: 'auto', onlyChar: true });
        network.mockResolvedValueOnce(new Response('{}', { status: 429 }));
        await expect(autoSparkPictures(char, config, [unknown, selfie, landscape])).rejects.toThrow('429');
        expect(network).toHaveBeenCalledTimes(1);
        const [url, init] = network.mock.calls[0];
        expect(url).toBe('https://api.openai.com/v1/images/generations');
        expect(JSON.parse(init?.body as string)).toMatchObject({ model: 'photo', n: 1, prompt: expect.stringContaining('cat-profile') });
    });

    it('does not expose secret profiles through the character-only photo mode',async()=>{
        const settings = await saveSparkConfig(char.id,{...config,pictures:'auto',onlyChar:true,allowSecret:true});
        const secret:SparkAccount={...stranger,kind:'character',id:'npc:alias',handle:'atlas',anonymous:true,allowReveal:true};
        const [post]=await commitSparkBatch(char.id,settings,{
            secret,strangers:[],interactions:[],follows:[],
            posts:[{authorId:secret.id,content:'hills',images:[],tags:[],prompts:['july hills']}],
        });
        expect(post.authorType).toBe('character');
        await autoSparkPictures(char,settings,[post]);
        expect(network).not.toHaveBeenCalled();
    });

    it('drops an in-flight response after a space configuration change', async () => {
        network.mockImplementationOnce(async () => {
            await saveSparkConfig(char.id, { ...config, pictures: 'text' });
            return new Response('picture', { headers: { 'Content-Type': 'image/png' } });
        });
        await generateSparkPicture(char, config, selfie, 0);
        expect(network).toHaveBeenCalledTimes(1);
        expect((await readSparkData(char, user)).posts.find(p => p.id === selfie.id)?.images).toEqual([]);
    });
});

describe('Spark composer', () => {
    const host = document.createElement('div');
    let root: ReturnType<typeof createRoot>;
    const onPublish = vi.fn(async () => {}), onBack = vi.fn();
    const button = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!;
    const render = (story = false) => act(() => {
        root.render(React.createElement(SparkStudio, { account: { ...stranger, kind: 'user' }, onPublish, onBack, story }));
    });
    const type = (selector: string, value: string) => act(() => {
        const el = host.querySelector(selector)!;
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });

    beforeEach(() => { document.body.appendChild(host); root = createRoot(host); });
    afterEach(() => { act(() => root.unmount()); host.remove(); });

    it('sends tags, music and choices in one story, keeps invalid polls as drafts', async () => {
        render(true);
        type('textarea', 'A slow morning');
        type('input[placeholder*="话题"]', '#coffee，早餐 coffee');
        type('input[placeholder*="歌名"]', 'Sunday walk');
        act(() => button('button[aria-pressed]').click());
        type('[aria-label="选项 1"]', 'Coffee');
        await act(async () => button('.sps-share').click());
        expect(onPublish).not.toHaveBeenCalled();
        type('[aria-label="选项 2"]', 'Tea');
        await act(async () => button('.sps-share').click());
        expect(onPublish).toHaveBeenCalledTimes(1);
        expect(onPublish).toHaveBeenCalledWith({
            content: 'A slow morning', images: [], story: true, tags: ['coffee', '早餐'], music: 'Sunday walk', poll: ['Coffee', 'Tea'],
        });
        expect(network).not.toHaveBeenCalled();
    });

    it('previews photos locally, returns to draft, stores only published photos as blobrefs', async () => {
        let id = 0;
        const revoke = vi.fn();
        vi.stubGlobal('URL', class extends URL {
            static createObjectURL() { return 'blob:preview' + ++id; }
            static revokeObjectURL = revoke;
        });
        render();
        const file = host.querySelector<HTMLInputElement>('input[type="file"]')!;
        const files = ['one', 'two'].map(name => new File(['photo'], name, { type: 'image/jpeg' }));
        Object.defineProperty(file, 'files', { value: files });
        await act(async () => { file.dispatchEvent(new Event('change', { bubbles: true })); });
        act(() => button('[aria-label="预览第 2 张"]').click());
        expect(host.querySelector('.sps-pager')?.textContent).toContain('2 / 2');
        act(() => { handleLocalBack(); });
        expect(host.querySelector('.sps-viewer')).toBeNull();
        expect(putImageBlob).not.toHaveBeenCalled();
        act(() => button('[aria-label="移除第 1 张"]').click());
        expect(revoke).toHaveBeenCalledWith('blob:preview1');
        await act(async () => button('.sps-share').click());
        expect(putImageBlob).toHaveBeenCalledTimes(1);
        expect(onPublish).toHaveBeenCalledWith({ content: '', images: [expect.stringMatching(/^blobref:/)], tags: [] });
        expect(onBack).not.toHaveBeenCalled();
        expect(network).not.toHaveBeenCalled();
    });
});
