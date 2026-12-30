import { describe, expect, it } from 'vitest';
import type { GuidebookSession as Game, GuideStyle } from '../types';
import {
    awardAlbum, badges, closeGame, fixedForSettlement, gameAwards, newGame, priorFindings,
    readableGame, resolveRound, trophies,
} from './guideGame';
import { endPrompt, roundPrompt, startPrompt } from './guidebookPrompts';

const turn = {
    scene:'从雨里跑出来，你最先做什么？',
    options:['拿起半张车票','用纸杯接住漏雨','把雨伞让给门口的猫'].map((text,i)=>({ text, affinity:[15,5,-5][i] })),
};
const pick = {seat:1,choice:'B',line:'听，杯底有一支小乐队。',thought:'别说我心里的暗号'};
const other = {seat:2,choice:'A',line:'留着票根，下次还来。'};
const special = {
    seat:1,round:1,title:'雨天的首席鼓手',reason:'用纸杯把一场漏雨接成了音乐会。',anchor:'纸杯',speech:'雨点负责打鼓，我只负责拿稳杯子。',
};
const card = {title:'雨停之前', verdict:'谢谢你陪我听雨。', special};
const played = (style:GuideStyle='reverse', initial=50, scene='车站') =>
    resolveRound(newGame(style==='rivals'?['a','b']:['a'],style,initial,5,scene),turn,
        style==='story'||style==='sync'?1:undefined,
        { picks:style==='rivals'?[other,pick]:[pick], delta:5 });
const settle = (g:Game,bonus:unknown,history:Game[]=[])=>closeGame(g,{...card,special:bonus},false,history);

describe('攻略本 · 专属成就与获奖感言',()=>{
    it('开场、选择不求奖，只有结算允许空奖。引用已揭晓的公开选择与回应，不带内心想法',()=>{
        const g=played();
        expect(startPrompt(g,['甲'],[])).not.toContain('special');
        expect(roundPrompt(g,['甲'],turn,undefined,'')).not.toContain('special');
        const prompt=endPrompt(g,['甲'],false);
        expect(prompt).toContain('"special":null');
        expect(prompt).toContain('"round":1');
        expect(prompt).toContain('杯底有一支小乐队');
        expect(prompt).not.toContain('暗号');
        expect(prompt).not.toContain('"fixed"');
        expect(prompt).not.toContain('"note"');
        expect(endPrompt(g,['甲'],true)).toContain('"note"');
    });

    it('最长预设局也能从第一回合颁奖，额外加局的回合编号不重置',()=>{
        let g=played();
        for(let i=1;i<10;i++)g=resolveRound(g,turn,undefined,{...pick,line:'新回应'});
        expect(endPrompt(g,['甲'],false)).toContain('"round":1,');
        g=resolveRound(g,turn,undefined,pick);
        const prompt=endPrompt(g,['甲'],false);
        expect(prompt).not.toContain('"round":1,');
        expect(prompt).toContain('"round":11,');
    });

    it.each(['first','reverse','duet','sync','story','rivals'] as const)('%s 下保存并回放专属奖章，私记开关不影响颁奖',style=>{
        const g=played(style);
        const earned=settle(g,{...special,anchor:'小乐队',reason:'听见杯底藏了一支小乐队。'});
        const replay=JSON.parse(JSON.stringify(earned));
        expect(readableGame(replay)).toBe(true);
        expect(gameAwards(replay)).toMatchObject([{charId:'a',round:1,title:special.title,speech:special.speech}]);
        expect(awardAlbum([replay],'a')[0].game.id).toBe(g.id);
        expect(awardAlbum([replay],'b')).toEqual([]);
        expect(priorFindings([replay],'a')).toEqual([]);
        expect(earned.research).toBeUndefined();
        expect(earned.currentAffinity).toBe(g.currentAffinity);
    });

    it('验证颁奖回合和席位，舍弃编造、错人、缺感言、通用和重复固定成就。有效结算永远保留',()=>{
        const g=played('rivals');
        for (const invalid of [null, undefined, [special], '不要颁奖', ...[
            {seat:2},{seat:0},{seat:3},{seat:1.5},{seat:'1'},{round:2},{round:0},{round:-1},
            {round:1.5},{round:'1'},{reason:'完全没提那件事。'},{speech:'  '},{speech:1234},
            {speech:'…'},{speech:special.reason},{title:'参与奖'},{title:'《 命中注定 》'},
            {title:'很长'.repeat(40)},{anchor:'暗号',reason:'内心暗号'},
            {anchor:'雨伞',reason:'雨伞送给了猫。'},{anchor:'根本没有',reason:'根本没有这个场面'},
        ].map(x=>({...special,...x}))]){
            const saved=settle(g,invalid);
            expect(saved.status).toBe('ended');
            expect(saved.endCard?.title).toBe(card.title);
            expect(gameAwards(saved)).toEqual([]);
        }
    });

    it('修罗场按座位而非得分或输出顺序归属，忽略模型自填的角色 ID',()=>{
        const g=played('rivals');
        const b=settle(g,{...special,seat:2,anchor:'车票',reason:'半张车票留给了明天。',charId:'a'});
        expect(awardAlbum([b],'b')[0].award.charId).toBe('b');
        expect(awardAlbum([b],'a')).toEqual([]);
        expect(endPrompt(g,['甲','乙'],true,[b])).not.toContain(special.speech);
    });

    it('重复名称或获奖理由不会刷屏，不同角色互不占用名额，删除存档同步移除',()=>{
        const first=settle(played(),special);
        const a=settle(played(),{...special,title:'「雨天的 首席鼓手」',reason:'纸杯掉在了地上。'},[first]);
        const b=settle(played(),{...special,title:'落雨成歌'},[first]);
        expect(gameAwards(a)).toEqual([]);
        expect(gameAwards(b)).toEqual([]);
        expect(awardAlbum([first,first],'a')).toHaveLength(1);
        expect(awardAlbum([a,b],'a')).toEqual([]);
        const foreign=settle(played('rivals'),{...special,seat:2,anchor:'车票',reason:'把半张车票留给了明天。'},[first]);
        expect(awardAlbum([foreign,first],'b')).toHaveLength(1);
    });

    it('恋爱模拟器不会把玩家的选择算成角色事迹',()=>{
        expect(gameAwards(settle(played('story'),special))).toEqual([]);
    });

    it('固定规则独立于模型结果，只为本角色新解锁的固定奖收录感言，和专属奖可以同局出现',()=>{
        const g=played('reverse',-100);
        const first={seat:1,index:0,speech:'负一百？还好我带了梯子。'};
        const prompt=endPrompt(g,['甲'],false);
        expect(prompt).toContain(badges[0][0]);
        expect(prompt).not.toContain(badges[1][0]);
        const saved=closeGame(g,{...card,fixed:[{...first,title:'擅自改名'}, {...first,index:1}]},false);
        expect(gameAwards(saved)).toMatchObject([{title:badges[0][0],speech:first.speech,fixedIndex:0},{title:special.title}]);
        expect(trophies([saved])).toEqual(new Set([0]));
        expect(fixedForSettlement(played('reverse',-100,'新场景'),[saved])).toEqual([]);
        expect(fixedForSettlement(played(),[saved])).toEqual([{seat:1,index:4}]);
        const missing=settle(g,null);
        expect(trophies([missing])).toEqual(new Set([0]));
        expect(gameAwards(missing)).toEqual([]);
        expect(gameAwards(closeGame(played(),{...card,special:null,fixed:[first]},false))).toEqual([]);
    });

    it('忽略旧存档或损坏的可选字段，不丢失结算卡，不直接信任串入的角色 ID',()=>{
        const g=settle(played(),null);
        for (const awards of [undefined,{},true,[null], [{...special,charId:'b'}],[{charId:'a',fixedIndex:0,speech:'虚假'}]]) {
            const restored=JSON.parse(JSON.stringify({...g,endCard:{...g.endCard,awards}}));
            expect(readableGame(restored)).toBe(true);
            expect(gameAwards(restored)).toEqual([]);
        }
    });
});
