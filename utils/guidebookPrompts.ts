import type { GuidebookSession as Game, GuideTurn } from '../types';
import { badges, fixedForSettlement, gameType, isSolo, opening, standings, task } from './guideGame';

function context(g: Game, names: string[], settling=false) {
    const limit = settling ? 10 : 5;
    const start = Math.max(0,g.rounds.length-limit);
    const history = g.rounds.slice(start).map((r,i) => ({
        round: settling ? start+i+1 : undefined,
        replies: settling ? (r.picks?.map(p=>p.reaction) || [r.charReaction]).map(v=>v?.slice(0,90)) : undefined,
        scene: r.scenario.slice(0,140),
        action: r.picks?.map((p,i)=>[names[i],r.options[p.index]?.text]) || [r.options[r.charChoice]?.text],
        user: r.playerChoice !== undefined ? r.options[r.playerChoice]?.text : undefined,
        ratedByUser: r.options.some(o=>o.rated) ? r.options.filter(o=>o.rated).map(o=>[o.text.slice(0,90),o.affinity]) : undefined,
        result: g.playStyle === 'rivals' ? r.picks?.map(p=>r.options[p.index]?.affinity) : r.affinityAfter - r.affinityBefore,
        narration:r.gmNarration.slice(0,170),
    }));
    return [
        '在《攻略本》里玩' + gameType(g.playStyle).name + '。角色按性格行动，旁白用简体中文、写具体细节，避免陈词滥调。只返回 JSON。角色同时玩游戏并沉浸在场景里。只有既往的 ratedByUser 是用户亲手评分，其他分数为游戏规则或随机分，不代表用户偏好。',
        '角色按座次排序：' + JSON.stringify(names),
        g.playStyle === 'first' && '平行世界初次相遇，从陌生人开始，不得引用原关系或共同经历。',
        g.playStyle === 'rivals' && '各座位互不代答，不能串身份，沿用同一公开场景，不揭露秘密。',
        '场景：' + (g.scenarioHint || '自由想象一个有趣的日常片段'),
        opening(g)[0]?.text.slice(0,250),
        '已过 ' + g.currentRound + ' 回合，原定 ' + g.maxRounds + ' 回合。当前好感依座位顺序 ' +
            JSON.stringify(g.participantIds?.map(id=>standings(g).find(x=>x.id===id)?.points) || [g.currentAffinity]),
        history.length && '此前已揭晓的回合 ' + JSON.stringify(history),
    ].filter(Boolean).join('\n');
}

function question(g:Game) {
    const kind = task(g);
    const text = kind==='both' ? '出一道关于共同生活的默契题，双方独立回答同一问题，三个选项两人都能选。'
        : kind==='user' ? '轮到用户攻略角色。三个选项是用户能做的行动，favorite 填角色私心最期待的一项字母，不在明面上暗示。'
        : kind==='story' ? '作为恋爱视觉小说继续写剧情。给用户三种截然不同的行动，用户决定走向。'
        : '用户被攻略。给出三个可供角色选择的行动，评分在本机进行。';
    return text + ' 场景写具体，三个行动自然简短，勿标分、勿写答案或选项前缀。';
}
function turnShape(g: Game) {
    return '{"scene":"场景与问题","options":["行动一","行动二","行动三"]' + (task(g)==='user' ? ',"favorite":"A/B/C"' : '') + '}';
}
export function startPrompt(g:Game,names:string[],insights:string[],lastNote?:string) {
    return [context(g,names), g.playStyle!=='first' && isSolo(g) && lastNote && '上次私下复盘（不照抄，不向用户主动汇报）'+lastNote.slice(0,240),
        g.playStyle!=='first' && isSolo(g) && insights.length
        && '只作参考的单人游戏发现 ' + JSON.stringify(insights.slice(-8).map(x=>x.slice(0,120))),
        question(g), '开场并出第一题。返回 {"opening":"故事开场，不要重复题目","line":"得知初始好感的第一反应","turn":'+turnShape(g)+'}'].filter(Boolean).join('\n');
}
export function assistPrompt(g:Game,names:string[],direction:string) {
    return [context(g,names),question(g),'另拟一道题，剧情方向：'+direction, '返回 '+turnShape(g)].join('\n');
}

// Never stringify a turn or a session into a live question: scores, hidden favorite and
// matching answers stay on this device. Outcomes can be recalled on the *next* request.
export function roundPrompt(g:Game,names:string[],turn:GuideTurn,userChoice:number|undefined,direction:string) {
    const kind=task(g);
    const next={...g,currentRound:g.currentRound+1};
    const action = (kind==='user' || kind==='story') && userChoice!==undefined ? turn.options[userChoice]?.text : '';
    return [
        context(g,names), '本回合 ' + JSON.stringify({scene:turn.scene, options:turn.options.map(o=>o.text)}),
        kind==='char' && '按人设选 A、B、C 之一，猜对方最喜欢的行动。结果还未揭晓，别捏造分数。',
        kind==='both' && '按角色自己的偏好选择 A、B、C 之一，暂时不知道用户选了什么，不猜测实际结果。',
        kind==='user' && '轮到用户攻略你。用户行动：'+action+'。写自然反应，不决定输赢。',
        kind==='story' && '用户已选择：'+action+'。承接这个行动发展故事。按角色反应给整数 delta (-20 到20)。',
        '选择字母只能是单个 A、B 或 C。按座位各写一个 picks，seat 从1开始（共'+names.length+'位）。thought 是内心预判，line 是角色在场景中的回应。hit、miss 是猜中和落空两种揭晓感言，按实际结果只显示一条。不要编造具体分数、名次和分差。',
        direction && '下一幕走向：'+direction, '同时给下一题。'+question(next),
        '返回 {"narration":"本幕剧情","picks":['+names.map((_,i)=>'{"seat":'+(i+1)+',"choice":"A/B/C","thought":"…","line":"…","hit":"…","miss":"…"}').join(',')+'], '+
        (kind==='story' ? '"delta":0,' : '') + (isSolo(g) ? '"observation":"根据已揭晓往事或当前场景的新发现","ask":"可选追问",' : '')+
        '"next":'+turnShape(next)+'}',
    ].filter(Boolean).join('\n');
}
export function endPrompt(g:Game,names:string[],study:boolean,history:Game[] = []) {
    const pts=standings(g)[0].points;
    const fixed=fixedForSettlement(g,history).map(({seat,index})=>({seat,index,title:badges[index][0],reason:badges[index][1],speech:'…'}));
    return [context(g,names,true),
        '结局 '+(pts>=80?'True End':pts<30?'Bad End':'Normal End')+'。回顾已发生的选择，给结局起中文标题，不写前缀。'+
        (isSolo(g)?'根据用户实际行动和亲手评分提炼偏好；依据不足时 insight 留空，别把游戏剧情当成现实。':'总结每位角色的表现，不把单人隐私带到多人场。'),
        isSolo(g) && study && '如果确有心得，用角色第一人称写一则私下的攻略复盘便签，写具体的猜测、失误或下次想试的事。没有心得可留空。',
        '默认 special 为 null。仅当本局已揭晓回合有独特反转、意外默契或只属于你们的梗，才可给一位角色一枚专属成就。普通互动、分数、输赢不颁奖，不复述固定奖，不虚构往事。'+
        '若有，special 改为对象，含 seat（从1起）、round（实际回合号）、title（短奖名）、reason（一句话讲清这次经历）、anchor（逐字摘取该回合该座位的'+
        (g.playStyle==='story'?'replies':'action 或 replies')+'中2至16字的独特片段，原样写进 reason）、speech（获奖角色用自己口吻说一句真心话或吐槽）。',
        fixed.length && 'fixed 是已解锁的固定成就，仅填写 speech。每位获奖角色按人设说一句感言，不增改奖项。',
        '返回 {"title":"…","verdict":"角色评语","highlights":["名场面"],"summary":"结局独白"'+
        (isSolo(g)?',"insight":"关于对方的发现"':'')+(isSolo(g)&&study?',"note":"复盘便签"':'')+
        (fixed.length?',"fixed":'+JSON.stringify(fixed):'')+',"special":null}',
    ].filter(Boolean).join('\n');
}
