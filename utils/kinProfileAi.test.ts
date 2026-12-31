// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { ApiPreset } from '../types';
import { mergeKinProfileDrafts, suggestKinProfiles } from './kinProfileAi';
import type { KinCircle } from './kinCircle';
const presets: ApiPreset[] = [{ id:'kin', name:'亲友', config:{ apiKey:'Bearer key', baseUrl:'https://kin.invalid/v1', model:'kin-model' } }];
const req = { owner:{id:'owner-1',name:'提姆',description:'蝙蝠家族成员'}, candidates:[{name:'阿弗',source:'manual' as const,sourceId:'a'}], context:'韦恩庄园的公开管家是阿尔弗雷德。', apiId:'kin', apiPresets:presets, mode:'fill' as const };
afterEach(() => vi.restoreAllMocks());
it('补全只返回已有亲友的待确认草稿，过滤新名字、秘密和空项', async () => {
  const fetcher = vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({choices:[{message:{content:JSON.stringify([{name:'阿弗',relation:'重复',bio:'x',known:'x'},{name:'迪克',relation:'家人',bio:'乐观',known:'公开信息',knowledge:'close'},{name:'红头罩',relation:'秘密身份',bio:'x',known:'x'},{name:'空',relation:'',bio:'',known:''}])}}]}));
  const out = await suggestKinProfiles(req); expect(fetcher).toHaveBeenCalledTimes(1); expect(out).toEqual([{name:'阿弗',relation:'重复',bio:'x',known:'x',knowledge:'public'}]);
  const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body)); expect(body.messages[0].content).toMatch(/不要覆盖已有档案/); expect(body.messages[1].content).toContain('韦恩庄园');
});
it('只合并确认草稿，保留原档案和记忆不变', () => {
  const original = {id:'old',name:'阿弗',relation:'管家',bio:'原档案',known:'原知情',knowledge:'public' as const,messages:[{id:'m',role:'user' as const,text:'旧私信',at:1}],memories:[{id:'x',kind:'chat' as const,text:'旧记忆',at:1}]};
  const circle = {ownerId:'o',revision:1,apiId:'kin',contacts:[original]} as KinCircle; const next = mergeKinProfileDrafts(circle,[{name:'阿弗',relation:'覆盖',bio:'x',known:'x',knowledge:'trusted'},{name:'迪克',relation:'朋友',bio:'公开',known:'',knowledge:'public'}]);
  expect(next.contacts).toHaveLength(2); expect(next.contacts[0]).toEqual(original); expect(next.contacts[1].messages).toEqual([]); expect(next.contacts[1].memories).toEqual([]);
});
it('补全只填充空白字段，不覆盖已有内容或知情范围', () => {
  const original = {id:'filled',name:'阿弗',relation:'管家',bio:'原小传',known:'原知情',knowledge:'public' as const,messages:[],memories:[]};
  const circle = {ownerId:'o',revision:2,apiId:'kin',contacts:[original]} as KinCircle;
  const next = mergeKinProfileDrafts(circle,[{name:'阿弗',relation:'新关系',bio:'新小传',known:'新知情',knowledge:'trusted'}]);
  expect(next.contacts[0]).toEqual(original);
});
it('没有候选的补全模式不发请求，取消返回空', async () => { const fetcher=vi.spyOn(globalThis,'fetch'); expect(await suggestKinProfiles({...req,candidates:[]})).toEqual([]); expect(fetcher).not.toHaveBeenCalled(); const controller=new AbortController(); controller.abort(); expect(await suggestKinProfiles({...req,signal:controller.signal})).toEqual([]); });
it('单姓名补全允许把新名字作为待确认草稿，并提示疑似重复', async () => {
  vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({choices:[{message:{content:JSON.stringify([
    {name:'阿尔弗雷德',relation:'管家',bio:'韦恩家的管家',known:'公开信息'},
  ])}}]}));
  const out = await suggestKinProfiles({...req, targetName:'阿尔弗雷德'});
  expect(out[0]).toMatchObject({name:'阿尔弗雷德',relation:'管家'});
  expect(out[0].possibleDuplicate).toBe('阿弗');
});
