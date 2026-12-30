import type { CharacterProfile } from '../types';
import { canDrawMoment, getMomentPictureSource, saveMomentPicture, type MomentPost, type MomentSettings } from './moments';
import { queueSocialPicture, renderSocialPicture } from './sparkPictures';
import { sparkPrivacy } from './sparkWorld';

const blocked = sparkPrivacy({});

// Old posts have no image brief. The single visible caption is enough to
// illustrate them without a text model, an inferred selfie or any chat history.
export function generateMomentPicture(char:CharacterProfile, config:MomentSettings, post:MomentPost, signal?:AbortSignal, userName?:string) {
  if (!canDrawMoment(post,char,config) || signal?.aborted) return Promise.resolve();
  const {id} = char;
  const {revision} = config;
  return queueSocialPicture('moments:' + JSON.stringify([id,post.id]), async () => {
    signal?.throwIfAborted();
    const current = await getMomentPictureSource(id,post,revision);
    if (!current) throw new Error('动态或配图设置已变化，请重新打开');
    const {saved,config:settings} = current;
    const brief = saved.prompt?.trim();
    const text = brief || saved.text.trim();
    if (!text || blocked(text) || blocked(saved.text)) {
      throw new Error('这条动态没有适合配图的内容');
    }
    let prompt = text;
    for (const name of new Set([saved.author.name,char.name,userName,...settings.friends])) {
      if (!name?.trim()) continue;
      prompt = prompt.replace(new RegExp(name.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),'');
    }
    if (!prompt.trim()) throw new Error('这条动态没有适合配图的内容');
    const selfie = !!brief && saved.photoType === 'selfie' && saved.author.kind === 'character' && saved.author.id === id;
    signal?.throwIfAborted();
    const token = await renderSocialPicture({
      prompt: brief ? prompt : 'Everyday scene, still life, no people, no text. ' + prompt.slice(0,650),
      photoType:brief ? saved.photoType : 'object', subject:selfie ? id : '',
      presetId:selfie ? settings.selfiePresetId : settings.picturePresetId,
      redraw:saved.generatedPhoto === true, signal,
    });
    signal?.throwIfAborted();
    if (!await saveMomentPicture(id,saved,revision,token)) throw new Error('动态或配图设置已变化，未替换照片');
  });
}
