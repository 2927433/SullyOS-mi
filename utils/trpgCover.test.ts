import { beforeEach, describe, expect, it, vi } from 'vitest';
import { coverIdea, sceneFor } from './trpgAtmosphere';
import { STORIES } from './trpgStories';
import { defaultNaiState } from './nai';
import { normalizeGptImage } from './gptImage';
import { generateNaiImages, loadNaiState } from './naiService';
import { paintCover } from './trpgCover';

vi.mock('./naiService', () => ({ generateNaiImages:vi.fn(), loadNaiState:vi.fn() }));
beforeEach(() => vi.resetAllMocks());

describe('剧本画风与封面',()=>{
    it('follows lore for new or legacy games, and honors a manual choice',()=>{
        const ink=STORIES.find(s=>s.id==='mystery-lantern')!;
        expect(sceneFor({...ink,worldSetting:ink.lore,playKind:ink.kind})).toBe('ink');
        expect(sceneFor({title:'旧档',theme:'horror'})).toBe('shade');
        expect(sceneFor({title:'旧档',theme:'horror',atmosphere:'daily'})).toBe('daily');
        expect(sceneFor({title:'星舰遇险',playKind:'mystery'})).toBe('cyber');
        expect(coverIdea('ink',ink.title,ink.lore)).toMatch(/ink wash.*snowfall/);
        expect(loadNaiState).not.toHaveBeenCalled();
        expect(generateNaiImages).not.toHaveBeenCalled();
    });
    it.each(['nai','gpt'] as const)('generates a single landscape with no previous cast, encoded references or prompt API (%s)',async provider=>{
        const saved=defaultNaiState();
        saved.provider=provider;
        saved.gptImage=normalizeGptImage({size:'1024x1536',apiKey:'fake-test'});
        saved.characters.__user__={positive:'private-cast',negative:'',presetId:'',auto:false,includeUser:false};
        Object.assign(saved.parameters,{n_samples:3,image:'private-image',reference_image_multiple:['private-image'],v4_prompt:{caption:{char_captions:['private-cast']}}});
        vi.mocked(loadNaiState).mockResolvedValue(saved);
        vi.mocked(generateNaiImages).mockImplementation(async(_,request)=>[{token:'blobref:test',request,generationId:'1',blob:new Blob()}]);
        expect(await paintCover('snowy inn')).toBe('blobref:test');
        expect(generateNaiImages).toHaveBeenCalledTimes(1);
        const [state,req,,options]=vi.mocked(generateNaiImages).mock.calls[0];
        expect(req.input).toContain('snowy inn');
        expect(JSON.stringify(req)).not.toMatch(/private-/);
        expect(options).toEqual({useSavedReferences:false,omitPeople:true});
        expect(state.promptApi).toBeUndefined();
        expect(state.parameters.n_samples).toBe(1);
        expect(state.parameters.width).toBeGreaterThan(state.parameters.height);
        expect(state.gptImage?.size).toBe('1536x1024');
        expect(saved.parameters.n_samples).toBe(3);
        expect(saved.gptImage.size).toBe('1024x1536');
    });
    it('does not retry or replace the cover on an empty result',async()=>{
        await expect(paintCover('   ')).rejects.toThrow();
        expect(loadNaiState).not.toHaveBeenCalled();
        vi.mocked(loadNaiState).mockResolvedValue(defaultNaiState());
        vi.mocked(generateNaiImages).mockResolvedValue([]);
        await expect(paintCover('a door')).rejects.toThrow('原封面已保留');
        expect(generateNaiImages).toHaveBeenCalledTimes(1);
    });
});
