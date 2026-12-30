import { describe, expect, it } from 'vitest';
import { AppID as A, type AppConfig, type LauncherFolder } from '../types';
import { launcherEntries, launcherOrder, launcherPages, launcherRows, moveLauncherEntry, orderedIds, saveLauncherFolder, visibleFolders } from './launcherLayout';

const home = [A.Character, A.MemoryPalace, A.Call, A.Room, A.CheckPhone, A.Date, A.User, A.Moments];
const legacy = [...home, A.Monitor, A.PurchaseApproval, A.Meals, A.Journal, A.Study, A.Novel, A.Songwriting,
    A.Schedule, A.VRWorld, A.Agreement, A.Worldbook, A.Game, A.HotNews, A.Gallery, A.XhsFreeRoam, A.XhsStock,
    A.FAQ, A.Appearance, A.Preset, A.Guidebook, A.LifeSim, A.Stellar, A.SpecialMoments, A.Music, A.Bank];
const apps = legacy.map(id => ({id, name:id, icon:id, color:'blue'} satisfies AppConfig));
const f: LauncherFolder = {id:'folder-main', name:'生活', appIds:[A.Bank, A.Agreement, A.Meals]};
const upgraded = launcherOrder({launcherAppOrder:legacy, launcherMomentsPlaced:true}, legacy);

describe('普通桌面布局', () => {
    it('旧布局只对调两个位置一次，保留首屏与后续手动排序', () => {
        expect(upgraded.slice(0,8)).toEqual(home);
        expect(upgraded.filter((id,i) => id !== legacy[i])).toEqual([A.Songwriting,A.Study]);
        const custom = [...legacy].reverse();
        expect(launcherOrder({launcherShijiPlaced:true, launcherMomentsPlaced:true, launcherAppOrder:custom},legacy)).toEqual(custom);
    });
    it('曾把自习室移走时让拾集留在第二页，不干预其它相对顺序', () => {
        const alt = [...legacy];
        [alt[12],alt[20]]=[alt[20],alt[12]];
        [alt[14],alt[21]]=[alt[21],alt[14]];
        const next = launcherOrder({launcherAppOrder:alt,launcherMomentsPlaced:true},legacy);
        expect(next.slice(8,16)).toContain(A.Songwriting);
        expect(next.filter(id => id !== A.Songwriting)).toEqual(alt.filter(id => id !== A.Songwriting));
    });
    it('旧存档补全新增入口，过滤重复与失效 id', () => {
        const next = launcherOrder({launcherAppOrder:[...legacy.filter(id => id !== A.Stellar),'lost',A.Room]},legacy);
        expect(next[next.indexOf(A.LifeSim)+1]).toBe(A.Stellar);
        expect(next).toHaveLength(legacy.length);
        expect(orderedIds(undefined,legacy)).toEqual(legacy);
    });
    it.each([[5,5,[8,8,17]], [2,2,[8,8,8,8,1]], [3,3,[8,8,12,5]], [4,4,[8,8,16,1]],
        [2,5,[8,8,8,9]], [1,4,[8,8,4,13]]] as const)('第 3 页 %i 行，后续 %i 行，不丢图标', (third,plain,expected) => {
        const pages = launcherPages(legacy, third, plain, true);
        expect(pages.map(p=>p.length)).toEqual(expected);
        expect(pages.flat()).toEqual(legacy);
    });
    it('折叠后不留空白页，带组件的第三页始终可见', () => {
        expect(launcherPages(home,5,5,false)).toEqual([home,[]]);
        expect(launcherPages(home,5,5,true)).toEqual([home,[],[]]);
        const future = Array.from({length:102},(_,i)=>i);
        expect(launcherPages(future,4,5,false).flat()).toEqual(future);
    });
    it('给小屏、组件与自定义字号让出空间', () => {
        expect(launcherRows(622,77,24,'auto')).toBe(5);
        expect(launcherRows(622,77,24,2)).toBe(2);
        expect(launcherRows(450,77,24,5)).toBe(4);
        expect(launcherRows(450,110,24,5)).toBe(3);
        expect(launcherRows(100,77,24,5)).toBe(1);
    });
});

describe('文件夹位置与成员', () => {
    const flat = launcherEntries(upgraded,[],apps);
    const order = saveLauncherFolder(flat,f);
    const grouped = launcherEntries(order,[f],apps);
    it('收进文件夹后只占一个位置，保留全部应用', () => {
        expect(order.slice(10,13)).toEqual(f.appIds);
        expect(grouped[10]).toEqual(f);
        expect(grouped).toHaveLength(apps.length-2);
        expect(launcherEntries(order,[],apps).map(a=>a.id)).toEqual(order);
        expect(order.slice().sort()).toEqual(legacy.slice().sort());
    });
    it('跨页换位按整个文件夹移动，随后修改名称、增删成员、解散', () => {
        const moved = moveLauncherEntry(grouped, f.id, A.FAQ);
        const placed = launcherEntries(moved,[f],apps);
        expect(placed[10].id).toBe(A.FAQ);
        const idx = placed.findIndex(a=>a.id===f.id);
        expect(idx).toBeGreaterThan(15);
        const changed = {...f,name:'生活计划',appIds:[A.Meals,A.Bank,A.Music]};
        const next = saveLauncherFolder(placed,changed);
        const visible = launcherEntries(next,[changed],apps);
        expect(visible[idx]).toEqual(changed);
        expect(visible[idx+1].id).toBe(A.Agreement);
        const dissolved = saveLauncherFolder(visible,{...changed,appIds:[]});
        expect(dissolved.slice().sort()).toEqual(legacy.slice().sort());
        expect(dissolved.slice(idx,idx+3)).toEqual(changed.appIds);
    });
    it('新旧文件夹不可嵌套或重复占用，忽略底栏与损坏成员以及非本地封面', () => {
        const clean = visibleFolders([f,f,{...f,id:'folder-b',cover:'https://example.invalid/image',
            appIds:[A.Agreement,A.Chat,A.CharCreatorDev,f.id,A.Journal,A.Journal]}, {...f,id:A.Room}, {...f,id:'folder-c',appIds:['unknown']}], [...legacy,A.CharCreatorDev]);
        expect(clean).toEqual([f,{id:'folder-b',name:'生活',appIds:[A.Journal],cover:undefined}]);
        expect(launcherEntries(upgraded,clean,apps)).toHaveLength(legacy.length-2);
    });
});
