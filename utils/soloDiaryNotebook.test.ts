import {afterEach, describe, expect, it, vi} from 'vitest';
import type {APIConfig, CharacterProfile, UserProfile} from '../types';
import {DB} from './db';
import {
  generateSoloDiary, readSoloDiaries, resolveDiaryApi, soloDiaryKey, updateDiaryPage,
} from './soloDiary';
import {filterSoloDiaries} from './soloDiaryCalendar';
import {savePromptPreset, deletePromptPreset} from './presetStore';

const char={id:'notebook-only',name:'松子'} as CharacterProfile;
const user={name:'小麦'} as UserProfile;
const api={baseUrl:'https://diary.invalid/v1',apiKey:'mock',model:'diary'} as APIConfig;
const date='2024-05-01';
const page={date,status:'done',text:'旧日记',startedAt:1};
const key=soloDiaryKey(char.id);

afterEach(async()=>{
  vi.restoreAllMocks();
  await DB.deleteAsset(key);
});

describe('手记本',()=>{
  it('只按日记的独立方案取用，删掉或缺失时不改走其他模型',()=>{
    const config={api:null,rules:{}};
    const presets=[{id:'work',name:'副模型',config:api}];
    expect(resolveDiaryApi(config,presets)).toBeNull();
    expect(resolveDiaryApi({...config,apiPresetId:'work'},presets)).toEqual(api);
    expect(resolveDiaryApi({...config,apiPresetId:'deleted',api},presets)).toBeNull();
    expect(resolveDiaryApi({...config,api},[])).toEqual(api);
  });
  it('不为新的一天覆盖旧页书签，阅读、搜索、移除与删除不联网',async()=>{
    const network=vi.spyOn(globalThis,'fetch');
    await DB.saveAsset(key,JSON.stringify({[date]:page,other:{...page,date:'2023-05-01',title:'蓝风铃'}}));
    await Promise.all([updateDiaryPage(char.id,date,'read'),updateDiaryPage(char.id,date,'bookmark')]);
    const entries=await readSoloDiaries(char.id);
    expect(entries[date]).toMatchObject({...page,favorite:true,readAt:expect.any(Number)});
    expect(filterSoloDiaries(Object.values(entries),'蓝风铃')).toEqual([entries.other]);
    await updateDiaryPage(char.id,date,'bookmark');
    expect((await readSoloDiaries(char.id))[date].favorite).toBe(false);
    await updateDiaryPage(char.id,date,'delete');
    await generateSoloDiary(char,user,api,date);
    expect((await readSoloDiaries(char.id))[date]).toEqual({date,status:'deleted',startedAt:1});
    expect(network).not.toHaveBeenCalled();
  });
  it('带入对应预设与早先日记，标题和双语正文一次写回，保留其他日期的内容',async()=>{
    vi.spyOn(DB,'getAllCharacters').mockResolvedValue([char]);
    const preset=await savePromptPreset({scope:'global',modules:['diary'],text:'{{char}}不用排比句',enabled:true});
    const response={title:'Rain',text:'Rain again.',translationTitle:'雨声',translation:'又下雨了。'};
    const network=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(response)}}]})));
    try{
      await DB.saveAsset(key,JSON.stringify({[date]:page,'2024-10-10':{...page,date:'2024-10-10',text:'后来的事'}}));
      const material={life:'写生',logs:'',schedule:'',inspired:true};
      await generateSoloDiary(char,user,api,'2024-05-02',false,material);
      expect(network).toHaveBeenCalledTimes(1);
      const [url,init]=network.mock.calls[0];
      expect(url).toBe('https://diary.invalid/v1/chat/completions');
      const body=String(init?.body);
      for(const fact of ['松子不用排比句','旧日记','写生'])expect(body).toContain(fact);
      expect(body).not.toContain('后来的事');
      const entries=await readSoloDiaries(char.id);
      expect(entries['2024-05-02']).toMatchObject(response);
      expect(entries[date]).toEqual(page);
    }finally{await deletePromptPreset(preset.id);}
  });
  it('不提前写未来的日记',async()=>{
    const network=vi.spyOn(globalThis,'fetch');
    await expect(generateSoloDiary(char,user,api,'2999-12-31')).rejects.toThrow('今天或更早');
    expect(network).not.toHaveBeenCalled();
  });
});
