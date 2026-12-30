import type { CharacterProfile, GameLog, GameSession, Message } from '../types';
import { attributeNames, formatRoll } from './trpgDice';
import { buildPlayRules } from './trpgStories';

// 保留原版的序章、跑团、神经链接和总结文案。玩法、属性检定和同轮归档只在对应环节加入。
export function trpgPlayerContext(
    player: Pick<CharacterProfile, 'id' | 'name' | 'timeAwarenessEnabled'>,
    core: string, messages: Message[] | undefined, now = Date.now(),
): string {
    const { id, name } = player;
    const recent = messages?.filter(m => m.charId === id && !m.groupId && !m.metadata?.hidden && !m.metadata?.trpgInvite
        && m.role !== 'system' && m.type !== 'secret_note' && m.type !== 'system' && m.type !== 'trpg_card').slice(-8);
    const last = recent?.at(-1);
    const header = `<<< 角色档案: ${name} (ID: ${id}) >>>
本档案中的记忆仅属于 ${name}，不得挪用为其他角色的经历。
${core}
<<< ${name} 的角色档案结束 >>>`;
    let link = '[神经链接: 无可用私聊记录] 以档案为准，关系未知时视为初次见面。';
    if (recent && last) {
        const gap = player.timeAwarenessEnabled !== false && Number.isFinite(last.timestamp)
            ? Math.max(0, Math.floor((now - last.timestamp) / 60000)) : null;
        let gapDesc = '以私聊内容为准';
        let status = '依照档案和最近话题';
        if (gap !== null) {
            if (gap < 60) {
                gapDesc = `刚刚 (${gap}分钟前)`;
                status = '热恋/熟络 (Hot)';
            } else if (gap < 1440) {
                gapDesc = `今天 (${Math.floor(gap / 60)}小时前)`;
                status = '正常 (Normal)';
            } else {
                gapDesc = `${Math.floor(gap / 1440)}天前`;
                status = '疏远 (Cold)';
            }
        }
        const recentLog = recent.map(m =>
            `[${m.role === 'user' ? 'Me' : name}]: ${m.content.slice(0, 40).replace(/[\r\n]/g, ' ')}`
        ).join('\n');
        link = `=== 神经链接 (Neural Link): 私聊记忆同步 ===
该角色与玩家的【私聊状态】：${gapDesc}
关系温度: ${status}
最近私聊话题 (作为后台记忆，不要直接复述，但要影响你的态度):
${recentLog}

【GM强制指令 (Meta Instruction)】:
1. **打破第四面墙**: 允许角色表现出“正在和用户一起玩游戏”的意识。
2. **关系继承**:
   - 如果状态是"Hot"，跑团时要更有默契，可以吐槽“刚才私聊时你不是这么说的”。
   - 如果状态是"Cold"，跑团时可以表现得生疏、傲娇或抱怨“好久不见怎么突然拉我来冒险”。
   - **绝对禁止**像陌生人一样对待玩家。你们是老相识。
关系温度只提示互动节奏，不改变档案中的关系和称呼，私聊内容只影响本人态度，不向旁人泄露。
=====================================`;
    }
    return [header, link, '<<< 档案结束 >>>'].join('\n');
}

export function trpgArchivePrompt(game: GameSession) {
    const logText = [
        ...(game.summaries ?? []).map(s => s.content),
        ...game.logs.filter(l => !l.archived).slice(-30).map(l => `${l.speakerName || l.role}: ${l.content}`),
    ].join('\n');
    return `Task: Summarize the key events of this TRPG session into a short clause (what happened).
Game: ${game.title}
Logs:
${logText}
Output: A concise summary in Chinese (e.g. "探索了地牢并击败了史莱姆"). No preamble.
只写实际发生过的游戏情节，不添加新事件、私聊、暗牌或未公开信息。`;
}

function recapInstruction(count: number) {
    return `### 同轮前情提要（仅写入 recap 字段）
你是一位擅长写小说的记录者。请把指定的这段 TRPG 跑团剧情，总结成一段**连贯、生动、像小说梗概一样**的前情提要。
【已有前情】仅供衔接，不要重复。本段只总结上方冒险记录第1至第${count}条，不含其后的行动和本轮新剧情。
要求：
1. 用第三人称叙述，包含【起因 → 经过 → 结果】的来龙去脉。
2. 重点写清楚**人物之间的关系变化与各自的处境/情绪**（谁和谁更近了/起了冲突/暴露了什么）。
3. 控制在 200~350 字，文笔流畅，不要分点罗列，不要写"总结如下"之类的开场白。
4. 只含公开经历、已知线索和阶段进度，不写私聊、暗牌或未公开的真相。`;
}

type Setup = Pick<GameSession, 'title' | 'worldSetting' | 'playKind' | 'secretPlan' | 'caseTruth' | 'atmosphere'>;
export type TrpgRequest = {
    setup: Setup; players: CharacterProfile[]; name: string; context: string; disableDice: boolean;
    turn?: { game: GameSession; logs: GameLog[]; roll?: number };
};

function prologue({ setup, players, name, context, disableDice }: TrpgRequest) {
    return `### TRPG 序章生成 (Game Start)
**剧本标题**: ${setup.title}
**世界观设定**: ${setup.worldSetting}
**玩家**: ${name}
**队友**: ${players.map(p => `${p.name} (ID: ${p.id})`).join(', ')}

### 角色数据 (包含私聊记忆)
${context}

### 任务
你现在是 **Game Master (GM)**。请为这个冒险故事生成一个**精彩的开场 (Prologue)**。
1. **剧情描述**: 描述这个世界正在发生什么、小队所处的环境与正在逼近的事件。**先有世界，再有人**——开场不要围着玩家转，而是把舞台和危机铺开。
2. **角色反应**: 简要描述队友们的初始状态或第一句台词。请**务必**参考【神经链接】中的私聊状态来决定他们的态度；同时让每个角色展现**自己的性格与目的**，而不是一上来就众星捧月地讨好玩家。
3. **初始选项**: 给出三个玩家可以采取的行动选项${disableDice ? '（本场未启用骰子，玩家行动默认顺利成功，选项可以是各种有趣的方向）' : '（每个选项玩家执行时都会自动骰 D20 判定，因此选项应是"有成败风险的尝试"而非必然成功的动作）'}。

### 一致性自检 (Consistency Check)
输出前，请在心里核对：每个角色的台词/行为是否**只**来自 TA 自己的"角色档案"（性格、记忆、印象）？严禁把某个角色的记忆、口癖或人设安到另一个角色身上（防止"串台"）。`;
}

function gentlePlay(kind: GameSession['playKind']) {
    return kind === 'life' || kind === 'party' || kind === 'romance';
}

function gameOver(status: GameSession['status']) {
    return status.health <= 0 || status.sanity <= 0;
}

function continuation({ players, name, context, disableDice }: TrpgRequest, turn: NonNullable<TrpgRequest['turn']>) {
    const { game, logs } = turn;
    const { status } = game;
    const warnings = [
        status.health <= 30 && '[WARNING: LOW HP] 玩家濒临死亡，请描述极度的虚弱、伤痛、视野模糊或濒死体验。',
        status.sanity <= 30 && '[WARNING: LOW SAN] 玩家理智崩溃中，请描述疯狂、幻听、幻视或不可名状的恐惧。',
        game.sanityLocked && '理智已锁定，sanityChange 填 0。',
        gameOver(status) && '[GAME OVER TRIGGER] 玩家的生命值或理智值已归零。请生成一个悲惨或疯狂的结局 (Bad Ending)，结束本次冒险。',
    ].filter(Boolean).join('\n');

    // 重推沿用本次行动的原骰面和当时加值，不用新属性重新计算。
    const last = logs.at(-1);
    const roll = (last?.role === 'player' && last.diceRoll) ||
        (turn.roll ? { result: turn.roll, max: 20 } : undefined);
    const rollInstruction = disableDice
        ? '### 判定模式\n本场冒险未启用骰子，玩家的行动默认视为顺利成功（除非剧情逻辑上明显不可能）。请直接推进正向结果，不要用随机失败打断节奏，也不要跳过解谜。'
        : roll ? `### 本回合判定
玩家这次行动掷出了 **${formatRoll(roll)}**。请据此裁定行动的成败与代价，天然20=出乎意料的大成功，天然1=灾难性大失败，高分顺利、低分受挫。属性加值已计入，以本轮结论为准，勿重算。让结果自然融入叙事，不要直接复述数字。` : '';
    const summaries = game.summaries ?? [];
    const recapBlock = summaries.length
        ? `### 前情提要 (Story So Far)\n${summaries.map((s, i) => `【第${i + 1}段】${s.content}`).join('\n\n')}\n\n` : '';
    const activeLogText = logs.filter(l => !l.archived).map((l, i) => {
        const who = l.role === 'gm' ? 'GM' : l.speakerName || (l.role === 'player' ? name : 'System');
        const dice = !disableDice && l !== last && l.diceRoll ? ` 〔${formatRoll(l.diceRoll)}〕` : '';
        return `${i + 1}. [${who}]${dice}: ${l.content}`;
    }).join('\n');
    const conflict = gentlePlay(game.playKind) ? '依照本局玩法，安排符合氛围的意外、取舍或尴尬的社交场面，不强行引入战斗。' : '不要让旅途一帆风顺。安排陷阱、突发战斗、尴尬的社交场面、或者道德困境。';
    const actionRule = gameOver(status) ? '结局不再提供下一步选项。' :
        '请根据当前局势，为玩家提供 3 个可选的行动建议' + (disableDice ? '。' : '（玩家选择后都会自动骰 D20，因此选项应是有成败风险的尝试）。');
    const checkRule = !disableDice && roll ? '   - **骰点判定**: 严格依据【本回合判定】的 D20 结果裁定成败，骰得低就要有真实代价。\n' : '';
    return `### TRPG 跑团模式: ${game.title}
**当前剧本**: ${game.worldSetting}
**当前场景**: ${status.location}
**队伍资源**:
- HP: ${status.health}%
- SAN: ${status.sanity ?? 100}%
- GOLD: ${status.gold ?? 0}
- 物品: ${status.inventory.join(', ') || '空'}

${warnings}

### 冒险小队 (The Party)
1. **${name}** (玩家/User)
${players.map((p, i) => `${i + 2}. **${p.name}** (ID: ${p.id}) - 你的队友`).join('\n')}

### 角色档案 & 神经链接 (Character Sheets & Neural Links)
${context}

${recapBlock}### 冒险记录 (Recent Log)
${activeLogText}
${rollInstruction}
### GM 指令 (Game Master Instructions)
你现在是这场跑团游戏的 **主持人 (GM)**。
**现在的状态**：这是一群真实的朋友（基于神经链接中的私聊关系）在一起玩跑团游戏。

**请遵循以下法则**：
1. **全员「入戏」 (Roleplay First)**:
   - 队友们是活生生的冒险者，但同时也带着私聊时的记忆和情感。
   - **拒绝机械感**: 他们应该主动观察环境、吐槽现状、互相开玩笑。
   - **私聊影响 (关键)**: 请根据【神经链接】中的“关系温度”和“最近话题”来调整每个角色的反应。
   - **队内互动**: 队友之间也可以有互动（比如A吐槽B的计划）。

2. **去玩家中心 · 让世界自己转 (关键)**:
   - **拒绝修罗场**: 队友们不是来讨好/争抢玩家的 NPC。不要让所有人都把注意力黏在玩家身上、抢着对玩家示好。
   - **各有所图**: 每个角色都带着**自己的目的、立场和情绪**行动，可以分歧、可以自顾自做事、可以暂时忽略玩家。
   - **因地制宜**: 同一个角色在战斗、社交、独处、危机等不同环境下应表现出**不同侧面**，而非一套反应走到底。
   - **剧情自驱**: 世界有自己的节奏——即使玩家什么都不做，也会有事件发生、势力推进、NPC 行动。主动推动主线。

3. **硬核 GM 风格**:
   - **制造冲突**: ${conflict}
   - **环境描写**: 描述光影、气味、声音，营造沉浸感。
${checkRule}   - **Markdown 排版**: 请在 \`gm_narrative\` 和 \`dialogue\` 中**积极使用 Markdown**。例如：使用 **加粗** 强调重点，使用 *斜体* 描述动作。

4. **生成选项 (Action Options)**:
   - ${actionRule}

### 一致性自检 (Consistency Check)
输出前请最后核对一遍：每个角色的台词、记忆、口癖、性格是否**严格来自 TA 各自的"角色档案"**？绝不能把一个角色的记忆/人设/经历安到另一个角色身上（防止"串台"）。如发现串台，请改正后再输出。
紧接最后一次行动写当下这一步，不替玩家决定下一步。`;
}

export function buildTrpgPrompt(request: TrpgRequest, recapCount: number) {
    const { setup, players, name, turn } = request;
    const { playKind, secretPlan, caseTruth } = setup;
    const caseMode = playKind === 'murder' || playKind === 'mystery';
    const createTruth = caseMode && !caseTruth;
    const ended = turn && gameOver(turn.game.status);
    const stats = attributeNames(setup.atmosphere);
    const flavors = gentlePlay(playKind)
        ? ['稳妥', '出奇', '大胆']
        : ['中立/正直/推进剧情', '乐子人/搞怪/出其不意', '邪恶/激进/贪婪'];
    const actions = flavors.map((flavor, i) => ({
        label: `选项${i + 1} (${flavor})`,
        type: ['neutral', 'chaotic', 'evil'][i], attribute: stats[i], skill: '动词',
    }));
    return [
        turn ? continuation(request, turn) : prologue(request),
        '### 本局玩法',
        playKind ? buildPlayRules(playKind, players, name) : '延续旧剧本的冒险基调，事件有真实的取舍和后果，队友可以分头调查或互相质疑。',
        '世界背景只取本局设定。每人只知道自己的私聊、记忆和暗牌，所有公开字段禁止包含后台分析与密封底稿。',
        caseMode && secretPlan,
        caseMode && (caseTruth ? '密封真相，仅供主持人核对，揭晓前绝不直接展示。' + caseTruth :
            '把唯一真相、手法与证据链写入私密字段 case_truth，限200字，其他字段保留悬念。'),
        recapCount > 0 && recapInstruction(recapCount),
        '### 输出格式 (Strict JSON)',
        '请仅输出 JSON，不要包含 Markdown 代码块。每位队友一条，charId 必须对应上方编号。数值只报增减量，无变化填 0。没有获得物品时 newItem 留空。',
        ended ? '本次冒险落幕，suggested_actions 返回空数组。' :
            `三种行动方向以本局玩法为准，分别代表稳妥、出奇、冒险。attribute 按顺序各用一次${stats.join('、')}，skill 写二字动词，label 写具体行动，不重复标签。`,
        JSON.stringify({
            gm_narrative: turn ? 'GM的剧情描述 (支持Markdown)...' : '序章剧情描述...',
            characters: [{ charId: '角色ID', action: turn ? '动作描述' : '初始动作', dialogue: turn ? '台词' : '第一句台词' }],
            ...(turn ? { newLocation: '新地点 (可选)' } : { startLocation: '起始地点名称' }),
            hpChange: 0, sanityChange: 0, goldChange: 0, newItem: '',
            suggested_actions: ended ? [] : actions,
            ...(createTruth && { case_truth: '密封真相' }),
            ...(recapCount > 0 && { recap: '前情' }),
        }),
    ].filter(Boolean).join('\n\n');
}
