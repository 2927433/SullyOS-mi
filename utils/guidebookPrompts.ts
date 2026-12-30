import type { GuidebookSession as Game, GuideTurn } from '../types';
import { badges, castIds, fixedForSettlement, gameType, isSolo, opening, priorFindings, standings, task } from './guideGame';

const lines = (parts: (string | false | undefined | number)[]) => parts.filter(Boolean).join('\n');
const canRecall = (g: Game) => isSolo(g) && g.playStyle !== 'first';

// Carry a single concrete example through play, even if no private note was written.
// Never use an unfinished game, someone else's game, or a later save when resuming.
export function previousGames(g: Game, list: Game[], study: boolean, legacy?: string[]) {
    if (!canRecall(g)) return { insights: [], reminder: '', clue: '' };
    const past = list.filter(s => s.id !== g.id && s.charId === g.charId && canRecall(s)
        && s.status === 'ended' && s.lastPlayedAt <= g.createdAt).sort((a,b) => b.lastPlayedAt - a.lastPlayedAt);
    const insights = priorFindings(past, g.charId, legacy);
    const note = study ? past.find(s => s.research?.trim())?.research : undefined;
    let example = '';
    for (const s of past) {
        // Only compare actions that the user explicitly rated. A random high roll is not a preference.
        const r = s.rounds.slice().reverse().find(r => r.playerChoice === undefined &&
            r.options[r.charChoice]?.rated === true && r.options.some(o => o.rated === true &&
                o.affinity > r.options[r.charChoice].affinity));
        if (!r) continue;
        const chosen = r.options[r.charChoice];
        const better = r.options.filter(o => o.rated === true).sort((a,b) => b.affinity-a.affinity)[0];
        example = '曾经猜错的一题（用户亲评）' + JSON.stringify({
            场景:r.scenario.slice(0,70), 当时选了:chosen.text.slice(0,80), 对方更喜欢:better.text.slice(0,80),
        });
        break;
    }
    const reminder = lines([
        example,
        note && '上次私下复盘（不要照抄或主动汇报）' + note.slice(0,240),
    ]);
    return { insights, reminder, clue: reminder || (insights.length ? '上一次的猜测 ' + insights.at(-1)?.slice(0,120) : '') };
}

// Original Galgame prompts (before km1.83), split by stage and adapted to the
// current one-call JSON contract. Only the phone may score an unrevealed turn.
function mode(g: Game, names: string[]) {
    const who = names[0];
    switch (g.playStyle) {
        case 'duet': return '双向攻略。两人轮流当攻略对象，奇数回合角色猜用户心意，偶数回合换用户猜。让上轮的得意、误会或小动作在身份互换时得到呼应。';
        case 'sync': return '默契挑战。两人背对背作答，各选自己真正想要的，乐趣在不约而同或意料之外的分歧。不可替用户回答。';
        case 'story': return '恋爱模拟器。像在写一部连续的恋爱视觉小说。由用户选择，角色保有自己的愿望和边界。用选择带来的具体后果改变关系，始终留在戏内，台词和旁白都不提游戏、分数或攻略。';
        case 'first': return '平行初遇。从陌生人开始，角色只能按眼前线索尝试靠近用户。保留性格与世界观，忘掉原关系、爱称和共同经历。初次见面的分寸会随本局经历改变。';
        case 'rivals': return '恋爱修罗场。每位角色各自攻略用户，同一道题，独立选择。允许撞答案，动机和反应各有性格。只依据公开场景和简介，各座位互不代答，不共享秘密或读心。';
        default: return `你（${who}）正在玩一个手机上的 galgame 小游戏，叫“攻略本”。
这个游戏的规则是：**你要攻略用户**。没错，角色攻略用户，反过来的。

### 游戏设定
- 这只是一个打发时间的小游戏，不会影响你和用户在游戏之外的关系。
- 你有 **meta 意识**：你知道这是个游戏，可以吐槽游戏机制、对好感度数值发表意见。
- GM 是 **galgame 风格的旁白**：负责描写场景、营造氛围、推进剧情，文笔细腻有画面感。
- 作为玩家可以打断 GM，作为剧中人按场景认真行动。游戏框架留在戏外，不把攻略界面变成故事里的道具或任务。`;
    }
}

function context(g: Game, names: string[], settling = false) {
    const solo = isSolo(g);
    const start = Math.max(0, g.rounds.length - (settling ? 10 : 5));
    const history = g.rounds.slice(start).map((r,i) => ({
        round: start+i+1,
        scene: r.scenario.slice(0,140),
        action: g.playStyle === 'story' ? undefined :
            r.picks?.map((p,j) => [names[j],r.options[p.index]?.text]) || [r.options[r.charChoice]?.text],
        user: r.playerChoice !== undefined ? r.options[r.playerChoice]?.text : undefined,
        ratedByUser: r.options.some(o => o.rated === true) ?
            r.options.filter(o => o.rated === true).map(o => [o.text.slice(0,90),o.affinity]) : undefined,
        result: solo ? r.affinityAfter - r.affinityBefore : r.picks?.map(p => r.options[p.index]?.affinity),
        narration: r.gmNarration.slice(0,170),
        replies: (r.picks?.map(p=>p.reaction) || [r.charReaction]).map(v=>v?.slice(0,100)),
        followup: solo && r.charExploration ? r.charExploration.slice(0,60) : undefined,
    }));
    const points = new Map(standings(g).map(s => [s.id,s.points]));
    const segments = opening(g);
    const world = segments.filter(s => s.speaker === 'gm').slice(0,4).map(s => s.text.slice(0,160)).join('\n');
    const banter = solo && !settling && segments.filter(s => s.speaker === 'char').slice(-2).map(s=>s.text.slice(0,100)).join(' / ');
    return lines([
        '《攻略本》· ' + gameType(g.playStyle).name + '。按角色性格，用简体中文写，只返回 JSON。角色按座次排序 ' + JSON.stringify(names),
        mode(g,names),
        g.scenarioHint ? '幻想场景设定：' + g.scenarioHint : !world && '场景由 GM 自由想象一个有趣的片段。',
        world && '已建立的世界观和场景（开场时 GM 描述的，必须延续）\n' + world,
        banter && '开场时角色说过的话（接住语气与伏笔，称呼以当前设置为准）：' + banter,
        '初始好感度 ' + g.initialAffinity + '，当前好感度按角色座次排列 ' + JSON.stringify(castIds(g).map(id => points.get(id))) +
            '。已过 ' + g.currentRound + ' 回合，原定 ' + g.maxRounds + ' 回合。',
        history.length && '此前已揭晓的剧情（result 是好感变化，只有 ratedByUser 是用户亲手打分，随机分与游戏数值不能证明偏好）\n' + JSON.stringify(history),
    ]);
}

function question(g: Game) {
    const kind = task(g);
    const text = kind==='both' ? '出一道关于共同生活的默契题，藏一点二人都认得的细节。双方独立回答同一问题，三个选项两人都能选，分歧也能引出故事。'
        : kind==='user' ? '轮到用户攻略角色。给出用户能做的三个行动。让角色按自己的性格私下选最期待的一项，favorite 填字母，题面和台词不能暗示答案。'
        : kind==='story' ? '给用户三种截然不同的行动，三条路都值得走，也各有代价。留出决定走向的空间，不提前写用户的选择和结局。'
        : lines([
            g.playStyle==='rivals' ? '三个行动必须人人都能做，避免专属于某座位的能力或秘密。'
                : '用户被攻略。每个选项是角色在这个场景下可以做的一个具体行为。',
            '要有一个看似甜蜜但用户可能不吃这套的选项，一个看似冒险但实际可能加分的反差选项。另一个可以是符合人设的笨办法、损招或意外行动。打乱顺序，别总选最讨好的套路。',
            g.playStyle==='first' && '从眼前的细节找接触的理由，别预设亲密关系。',
        ]);
    return lines([
        'scene 写成 galgame 风格的场景描述（2-3句，有画面感，承接剧情）。必须在已建立的世界观里，不能突然回到现实。',
        text,
        '三个选项要有画面感、有趣，融入当前剧情，简短且不同，省略动作主语，不标分、不标答案、不加字母前缀。',
    ]);
}

function turnShape(g: Game) {
    return { scene:'场景与问题', options:['行动一','行动二','行动三'], ...(task(g)==='user' ? { favorite:'A/B/C' } : {}) };
}

function openingScript(g: Game, returning: boolean) {
    if (!isSolo(g)) return {
        segments:[{speaker:'gm',text:'从同一件小事开场，交代每位角色不同的小动作和共同难题。只写公共旁白，不抢答。'}],
    };
    const reverse = gameType(g.playStyle).id === 'reverse';
    const reaction = reverse ? '你看到初始好感度和场景后的反应，要符合你的性格'
        : g.playStyle === 'first' ? '从初次见面的一个细节试探着开口'
        : g.playStyle === 'sync' ? '用自己的口吻接下挑战，先别透露答案'
        : g.playStyle === 'story' ? '符合你性格的第一句台词，藏一点没说出口的心事'
        : '接下轮流攻略的挑战，想想下一轮就轮到自己出题的心情';
    return {
        segments:[
            {speaker:'gm',text:'galgame 风格的场景描写——光线、天气、环境、角色出场，要有画面感，2-4句'},
            {speaker:'char',text:reaction + (returning && reverse ? '，如果自然的话，可以提到上次游戏里发现的某件事，表示想继续测试或推翻它' : '')},
            {speaker:'gm',text:'继续推进场景，描写用户出现的画面，像 galgame 里遇见攻略对象的那种叙事'},
            {speaker:'char',text:reverse ? '你对场景或设定的反应，可以吐槽也可以感慨，体现你的性格' : '接着眼前这件事，用角色自己的口吻说一句'},
            {speaker:'gm',text:'总结场景，预告第一回合的情境，留下悬念感'},
        ],
    };
}

export function startPrompt(g: Game, names: string[], insights: string[], reminder?: string) {
    const reverse = gameType(g.playStyle).id === 'reverse';
    const returning = canRecall(g) && !!(insights.length || reminder);
    return lines([
        context(g,names),
        returning && insights.length && '你从之前的游戏中积累的发现（只作参考）\n' + JSON.stringify(insights.slice(-8).map(x=>x.slice(0,120))),
        returning && reminder && reminder.slice(0,540),
        returning && reverse && '可以在开场白里自然地提到你想进一步验证或推翻其中某个判断——这会让对方感受到你真的在积累对TA的认知。这些是猜测，别照搬往局剧情。',
        reverse && '模式：AI 辅助（GM 出题和选项，用户确认后你选）。你的初始好感度可以是负数。',
        reverse && '### 你的任务',
        isSolo(g) && '生成游戏的 galgame 风格开场白。这是一个多段穿插的对话，GM 和角色交替发言。segments 数量 4-6 条即可，不要太长。',
        reverse ? `GM 要像 galgame 一样描写场景（天气、光线、环境、人物状态），不是冷冰冰的播报。
1. **GM 的语气**：galgame 叙事者风格——文笔优美有画面感，描写光影、气氛、人物表情和动作。偶尔可以被角色打岔时微妙破功
2. **角色的语气**：完全符合你的核心性格，对好感度数值有真实反应（-100 会破防，80 会得意，0 会无语等）
3. **场景描写要丰富**：不是“加载场景”，而是真的在写一个 galgame 开场——有视觉、有氛围、有情绪
4. 基于你对用户的了解（记忆、印象、最近聊天）来决定你的态度和反应`
            : 'GM 描写光影、气氛、人物表情和动作。用具体的相遇开场，不写加载场景。',
        returning && (g.playStyle==='story' ? '可以化用过去观察到的偏好，保持戏内视角，不提往局或分数。' : '要体现跨局积累感：你不是第一次玩了，你有了一些积累的判断——在开场里自然流露出来，但不要念稿子。'),
        !returning && reverse && '用第一次玩的新鲜感开场，别虚构上一次的经历。',
        g.scenarioHint && '一定要围绕设定的幻想场景展开，让玩家感受到世界观的沉浸感。',
        '同时出第一题。turn.scene 从开场悬念继续往前走，别把开场重写一遍，先不作答。', question(g),
        '严格按以下 JSON 格式输出\n' + JSON.stringify({...openingScript(g,returning), turn:turnShape(g)}),
    ]);
}

export function assistPrompt(g: Game, names: string[], direction: string) {
    return lines([
        context(g,names), '你是一个 galgame 游戏助手。请帮忙生成本回合的剧情场景和三个选项，不代答。',
        direction && '用户希望剧情往这个方向发展：' + direction,
        g.turn && '本轮原题（换一个切入点）：' + g.turn.scene,
        question(g), '返回 ' + JSON.stringify(turnShape(g)),
    ]);
}

const prediction = '用 2-3 句角色内心独白，写两层意思：①我打算选哪个、为什么；②我猜用户会把哪个选项分数设最高，理由是什么。体现角色对用户的了解，例如“我猜 A，因为你在意的是……”。允许明知可能猜错还是按性格选，别每次都选最安全的。';
const discovery = 'observation 是情感核心。只用已揭晓的往事或眼前线索，写一个具体的发现或仍待验证的猜测（1-3句）。可以认真洞察、轻松吐槽、猜错后的自嘲崩溃。只结合已经揭晓的亲手评分和当时选择，猜错就调整判断。要有具体性和意外感。不要一味升华，游戏的乐趣感同样重要。没有依据就留空。';
const exploration = 'ask 可选，约 35% 的场合顺着发现自然延伸。可以是认真追问、恼羞成怒地反问、提出荒谬的测试计划，或者嘴上说随便其实明显在意。没有合适的话就留空。';

function choiceRules(g: Game, action: string | undefined) {
    switch (task(g)) {
        case 'char': return lines([
            '按人设选 A、B、C 之一，猜对方最喜欢的行动。thought ' + prediction,
            g.playStyle === 'first' && '只从本局相处细节试探，没有依据就承认拿不准。',
            g.playStyle === 'rivals' && '每个座位仅写自己的动机，不引用其他人的内心或预判。',
            'hit 是选中最高分的反应，miss 是错过最高分的反应。可以得意、破防、嘴硬或改口，把反应落在刚才所选的具体行为上。最高分也可能是负分，没选中也可能加分，不说涨跌。',
        ]);
        case 'user': return '轮到用户攻略你。用户行动：' + action + '。thought 写角色期待与眼前行动间的微妙感受，line 自然回应。心仪项已锁定，不重新选择。hit 写被猜中心思时的反应，miss 写意料之外的错位。';
        case 'both': return '角色按自己的偏好选 A、B、C 之一，不知道用户选了什么。thought 说自己为什么想这么做。hit 写撞答案时的惊喜，miss 写答案不同的反应。不要猜测或代写用户实际选项。';
        case 'story': return '用户已选择：' + action + '。让这个行动在本幕就产生影响。thought 写角色没有说出口的心事，line 写角色真实的回应。按感受给整数 delta（-20 到 20），允许没变化。别写输赢。';
    }
}

// Never serialize a live turn, a hidden favorite, or a simultaneous answer.
export function roundPrompt(g: Game, names: string[], turn: GuideTurn, userChoice: number | undefined, direction: string, reminder?: string) {
    const kind = task(g);
    const next = {...g,currentRound:g.currentRound+1};
    const action = (kind==='user' || kind==='story') && userChoice!==undefined ? turn.options[userChoice]?.text : undefined;
    const dramatic = next.currentRound >= g.maxRounds-1;
    const solo = isSolo(g);
    const story = kind==='story';
    const shape = {
        narration:'本幕剧情',
        picks:names.map((_,i)=>({
            seat:i+1, ...((kind==='char'||kind==='both') && {choice:'A/B/C'}),
            thought:'内心独白',line:'场景中的台词', ...(!story && {hit:'…',miss:'…'}),
        })),
        ...(story && {delta:0}), ...(solo && {observation:'',ask:''}), next:turnShape(next),
    };
    return lines([
        context(g,names),
        canRecall(g) && reminder && '往局线索，只用于角色自己推测，不当成本局往事：' + reminder.slice(0,540),
        '第 ' + next.currentRound + ' 回合，当前场景和行动 ' + JSON.stringify({scene:turn.scene,options:turn.options.map(o=>o.text)}),
        choiceRules(g,action),
        'narration 是叙事核心！3-5句 galgame 风格的剧情推进，描写场景变化、人物互动画面、氛围转换。承接上一回合，演出本轮行动，像在写一个连续的视觉小说。不要干巴巴播报。' + (dramatic ? '进入后期，让剧情走向高潮或感情转折！' : ''),
        '按座次各写一个 picks。line 是角色在场景中的回应，不与旁白重复。',
        kind==='both' && '这一幕和下一题只写两人都知道的情境，不要预先写出双方是否一致。',
        !story && '手机稍后只揭晓 hit、miss 之一。每条 1-2 句，融入当前场景，有情绪层次。其他字段一概不预知本轮结果，不编造分数、名次、分差或另一分支。',
        (kind==='char'||kind==='both') && 'choice 只能是单个字母 A、B 或 C。',
        gameType(g.playStyle).id === 'reverse' && '写法举例（按气氛选择，别照搬）：①认真的人格洞察“你把反套路选项设最高，说明你骨子里抵抗讨好型行为。”②轻松的吐槽式洞察“好家伙，你就是那种看别人出洋相会笑的人对吧？”③猜错后的自嘲崩溃“我以为我了解你，结果这分数让我觉得自己像个傻瓜，需要重新建档。”④怀疑游戏本身的吐槽“我开始怀疑你设分数就是在故意整我。”前两种需有往轮亲评依据，本轮猜错的反应只能写在 miss 里。',
        solo && (kind==='char' ? discovery : 'observation 只写本局实际互动带来的具体发现，依据不够就留空。'),
        solo && (story ? 'ask 可留空，若有则写戏内自然的一句追问。' : exploration),
        direction && '下一幕走向：' + direction,
        'next 是下一回合的场景和三项行动。承接刚才的互动推进故事，不原地打转，不假设尚未揭晓的结果。', question(next),
        '返回 ' + JSON.stringify(shape),
    ]);
}

export function endPrompt(g: Game, names: string[], study: boolean, history: Game[] = []) {
    const pts = standings(g)[0].points;
    const fixed = fixedForSettlement(g,history).map(({seat,index}) => ({
        seat,index,title:badges[index][0],reason:badges[index][1],speech:'…',
    }));
    const solo = isSolo(g);
    const shape = {
        title:'中文副标题', verdict:'角色评语', highlights:['名场面'], summary:'结局独白',
        ...(solo && {insight:'关于对方的发现'}), ...(solo && study && {note:'复盘便签'}),
        ...(fixed.length && {fixed}), special:null,
    };
    return lines([
        context(g,names,true),
        '## 🎮 攻略本 · Ending',
        '游戏结束，生成 galgame ending 结算卡片。最终好感度 ' + pts + '，变化 ' + (pts-g.initialAffinity) + '，总回合数 ' + g.rounds.length + '。',
        '结局 ' + (pts>=80?'True End':pts<30?'Bad End':'Normal End') + '。title 要像 galgame ending 标题，有仪式感，只写中文副标题，界面会添加结局前缀。',
        'verdict 是对这次游戏的总结评价（2-3句，完全符合角色性格，可以吐槽、不服、感慨等）。highlights 回顾几个关键、搞笑或心动的剧情瞬间（1-3条，每条一句话，引用具体的场景描写）。',
        solo ? 'summary（3-5句）用角色第一人称对用户说出真诚感想。galgame 结局独白风格，温暖、有洞察力、引用游戏中的具体剧情场景，让对方觉得这段小故事是有意义的。'
            : 'summary 分别总结每位角色的表现，不把单人隐私带到多人场。',
        solo && 'insight 是最重要的部分（1-3句）。这局游戏专门让你发现或确认了对方的哪一个具体特质？点出这场游戏里最意外或有意思的一个发现。不能泛泛说“更了解你了”。要让对方觉得，这是只有玩了这个游戏才能发现的自己。只依据用户亲手打分和实际选择，不能把剧情、预填分或自己的猜测当事实，没有依据就留空。',
        gameType(g.playStyle).id === 'reverse' && '举例（勿照搬）：标题如“命运的交汇点”“擦肩而过”“越努力越倒退”。发现要具体到“原来你在做选择时，表面上考虑后果，骨子里其实跟着直觉走”，或“你对这道题的打分让我意识到，你对努力这件事本身有某种不信任”。要让对方觉得被真实地看见。',
        solo && study && '如果确有心得，用角色第一人称写一则私下的攻略复盘便签，写具体的猜测、失误或下次想试的事。没有心得可留空。',
        '默认 special 为 null。仅当本局已揭晓回合有独特反转、意外默契或只属于你们的梗，才可给一位角色一枚专属成就。普通互动、分数、输赢不颁奖，不复述固定奖，不虚构往事。' +
        '若有，special 改为对象，含 seat（从1起）、round（实际回合号）、title（短奖名）、reason（一句话讲清这次经历）、anchor（逐字摘取该回合该座位的' +
        (g.playStyle==='story'?'replies':'action 或 replies') + '中2至16字的独特片段，原样写进 reason）、speech（获奖角色用自己口吻说一句真心话或吐槽）。',
        fixed.length && 'fixed 是已解锁的固定成就，仅填写 speech。每位获奖角色按人设说一句感言，不增改奖项。',
        '返回 ' + JSON.stringify(shape),
    ]);
}
