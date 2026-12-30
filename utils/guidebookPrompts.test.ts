import { describe, expect, it } from 'vitest';
import type { GuideStyle, GuideTurn } from '../types';
import { closeGame, newGame, openGame, resolveRound } from './guideGame';
import { assistPrompt, endPrompt, previousGames, roundPrompt, startPrompt } from './guidebookPrompts';

const names = ['林深'];
const create = (style: GuideStyle = 'reverse') => newGame(style==='rivals'?['forest','cloud']:['forest'],style,-67,3,'旧电影院');
const stage = {
    segments:[
        {speaker:'gm',text:'银幕亮起。'}, {speaker:'char',text:'我可以申请重来吗？'},
        {speaker:'gm',text:'门外掉了一张票。'}, {speaker:'char',text:'没说要撕票！'},
    ],
    turn:{scene:'快散场了', options:['递爆米花','买电影票','装作睡着']},
};
const turn: GuideTurn = {scene:stage.turn.scene,options:stage.turn.options.map((text,i) => ({
    text, affinity:[4917,5130,-3129][i], rated:i!==1,
}))};
const answer = {choice:'C',line:'五分钟。',thought:'还好有打算',hit:'压对了',miss:'我申请加赛。',narration:'灯光闪了闪。'};
const past = () => ({...closeGame(resolveRound(create(),turn,undefined,answer),
    {title:'夜场',verdict:'结局',insight:'喜欢有趣的借口',note:'私下记了一笔'},true),lastPlayedAt:1});

describe('攻略本 · 分幕提示词与跨局线索',()=>{
    it('原版开场、出题、反差、内心独白和结算各自在对应阶段出现',()=>{
        const opening=startPrompt(create(),names,['比较怕冷']);
        expect(opening).toContain('你知道这是个游戏');
        expect(opening).toContain('4-6 条');
        expect(opening).toContain('打岔');
        expect(opening).toContain('推翻');
        expect(opening).toContain('-67');
        const shape=JSON.parse(opening.split('\n').at(-1)!);
        expect(shape.segments.map((s:{speaker:string})=>s.speaker)).toEqual(['gm','char','gm','char','gm']);
        expect(shape.turn.options).toHaveLength(3);
        const g=openGame(create(),stage);
        for (const task of [assistPrompt(g,names,'巷口'), roundPrompt(g,names,turn,undefined,'巷口')]) {
            expect(task).toContain('反差选项');
            expect(task).toContain('门外掉了一张票');
            expect(task).toContain('没说要撕票');
            expect(task).toContain('巷口');
            expect(task).not.toMatch(/4917|5130|3129/);
        }
        const play=roundPrompt(g,names,turn,undefined,'');
        expect(play).toContain('我打算选哪个');
        expect(play).toContain('我猜用户');
        expect(play).toContain('自嘲崩溃');
        expect(play).not.toContain('Ending');
        const finished=resolveRound(g,turn,undefined,answer);
        const card=endPrompt(finished,names,false);
        expect(card).toContain('结局独白');
        expect(card).toContain('我申请加赛');
        expect(card).not.toMatch(/还好有打算|压对了|5130/);
    });

    it('只复盘同一角色、已结算、用户明确评分的失误，不读取未来存档、其他模式的隐私或预填分',()=>{
        const g={...create(),createdAt:10};
        const saved=past();
        const history=[saved];
        const recall=previousGames(g,history,false);
        const clue=recall.clue;
        expect(clue).toContain('装作睡着');
        expect(clue).toContain('递爆米花');
        expect(clue).not.toMatch(/买电影票|私下记了一笔|我申请加赛|4917|3129/);
        expect(previousGames(g,history,true).reminder).toContain('私下记了一笔');
        expect(previousGames(g,[{...saved,lastPlayedAt:11}],true).clue).toBe('');
        expect(previousGames(g,[{...saved,status:'playing'}],true).clue).toBe('');
        expect(previousGames(g,[{...saved,playStyle:'first'}],true).clue).toBe('');
        expect(previousGames(g,[{...saved,charId:'cloud',participantIds:['cloud']}],true).clue).toBe('');
        for(const i of [0,2]) {
            const other=past();
            other.rounds[0].options=turn.options.map((o,j)=>({...o,rated:i===j}));
            expect(previousGames(g,[other],false).clue).not.toContain('装作睡着');
        }
        expect(roundPrompt(g,names,turn,undefined,'',clue)).toContain('曾经猜错');
        for(const style of ['first','rivals'] as const) {
            const isolated=create(style);
            expect(previousGames(isolated,history,true,['旧称呼']).clue).toBe('');
            expect(roundPrompt(isolated,names,turn,undefined,'',clue)).not.toContain('曾经猜错');
        }
    });

    it('演出与选择遵守各自玩法，双向在下一回合交换出题方',()=>{
        const story=roundPrompt(create('story'),names,turn,1,'');
        expect(story).toContain('始终留在戏内');
        expect(story).not.toMatch(/"miss"|手机上的 galgame|故意整我/);
        expect(story).toContain('"delta"');
        expect(roundPrompt(create('sync'),names,turn,1,'')).toContain('背对背');
        expect(roundPrompt(create('first'),names,turn,undefined,'')).toContain('从陌生人开始');
        const rivals=roundPrompt(create('rivals'),[...names,'云'],turn,undefined,'');
        expect(rivals).toContain('"seat":2');
        expect(rivals).not.toMatch(/"observation"|"ask"/);
        expect(roundPrompt(create('duet'),names,turn,undefined,'')).toContain('"favorite"');
        const swap=roundPrompt({...create('duet'),currentRound:1},names,{...turn,favorite:2},0,'');
        expect(swap).not.toContain('"favorite"');
        expect(swap).toContain('心仪项已锁定');
    });
});
