import {describe,it,expect} from 'vitest';
import {BUILTIN_WHITEBOX_PRESETS} from './builtinWhitebox';
import {decorationPatches} from './chatDecoration';
import {portableCssImages} from './cssImageAssets';

// Export may use base64 instead of percent-encoded SVG; compare decoded assets and CSS.
const normalizeImages=(css:string)=>css.replace(/data:image\/svg\+xml(;base64)?,([^"\n]*)/g,(_,base64,body)=>
 'svg:'+JSON.stringify(base64?Buffer.from(body,'base64').toString('utf8'):decodeURIComponent(body)));

describe('bundled chat outfits',()=>{
 it.each(['builtin-acid-orbit','builtin-acid-orbit-lavender'])('%s is portable and applies a complete outfit without changing sounds',async id=>{
  const item=BUILTIN_WHITEBOX_PRESETS.find(entry=>entry.id===id)!;
  const preset=item.read();
  expect(preset.parts.layout?.chatAvatarSize).toBe('medium');
  expect(preset.parts.css).toContain('data:image/svg+xml');
  expect(preset.parts.css).not.toMatch(/url\(["']?https?:/);
  const patch=await decorationPatches(preset,['layout','bubbles','background','psyche','css'],'character',{id:'sample',chatSound:{src:'ding'}} as any,{} as any);
  expect(patch.character.chromeCustomCss).toContain('blobref:');expect(normalizeImages(await portableCssImages(patch.character.chromeCustomCss!))).toBe(normalizeImages(preset.parts.css!));
  expect(patch.character.chatAppearance?.chatAvatarSize).toBe('medium');
  expect(patch.character.chatSound).toEqual({src:'ding'});
 });
 it('applies the bilingual glass layout and translucent bubbles without images or sound changes',async()=>{
  const preset=BUILTIN_WHITEBOX_PRESETS.find(entry=>entry.id==='builtin-clear-glass-bilingual')!.read();
  expect(preset.parts.layout?.chatAvatarSize).toBe('small');
  expect(preset.parts.css).not.toMatch(/url\s*\(|data:image|blobref:/i);
  expect(preset.parts.css).toContain('var(--sully-clear-glass-image,');
  expect(preset.parts.css).toMatch(/\.sully-bubble-user,\.sully-bubble-ai\s*\{[^}]*backdrop-filter:blur\(10px\)/);
  expect(preset.parts.css).toMatch(/\.sully-chat-translation\s*\{[^}]*font-size:14px/);
  const patch=await decorationPatches(preset,['layout','bubbles','css'],'character',{id:'sample',chatSound:{src:'ding'}} as any,{} as any);
  expect(patch.character.chatAppearance?.chatAvatarSize).toBe('small');
  expect(patch.bubble?.user.backgroundColor).toBe('rgba(255,255,255,0.3)');
  expect(patch.bubble?.ai.backgroundColor).toBe('rgba(0,0,0,0.2)');
  expect(patch.character.bubbleStyle).toBe(patch.bubble!.id);
  expect(patch.character.chromeCustomCss).toBe(preset.parts.css);
  expect(await portableCssImages(patch.character.chromeCustomCss!)).toBe(preset.parts.css);
  expect(patch.character.chatSound).toEqual({src:'ding'});
 });
 it.each(BUILTIN_WHITEBOX_PRESETS)('keeps $name unchanged when a returned copy is edited',item=>{
  const p=item.read();p.parts.css='changed';
  expect(item.read().parts.css).not.toBe('changed');
 });
});
