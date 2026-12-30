import { buildNaiRequest, type NaiState } from './nai';
import { loadNaiState, generateNaiImages } from './naiService';

// Settings stay private to the image service. Never forward a game/session or a cast to it.
export function coverState(source:NaiState):NaiState {
    const parameters={...source.parameters};
    for (const key of Object.keys(parameters)) {
        if (/^(?:director_reference_|reference_|v4_|characterPrompts|image|mask|img2img|prompt|negative_prompt)/.test(key))delete parameters[key];
    }
    if(parameters.height>parameters.width)[parameters.width,parameters.height]=[parameters.height,parameters.width];
    parameters.n_samples=1;
    parameters.seed=-1;
    return {...source,parameters,characters:{},references:[],referenceMode:'none',promptApi:undefined,
        gptImage:source.gptImage?.size==='1024x1536'?{...source.gptImage,size:'1536x1024'}:source.gptImage};
}

export async function paintCover(prompt:string) {
    if(!prompt.trim())throw new Error('请先写下想画的场景');
    const state=coverState(await loadNaiState());
    const request=buildNaiRequest(state,'',prompt.trim(),'text, signature, logo, watermark, typography',undefined,{photoType:'scenery'});
    const [image]=await generateNaiImages(state,request,undefined,{omitPeople:true,useSavedReferences:false});
    if(!image?.token)throw new Error('没有收到画面，原封面已保留');
    return image.token;
}
