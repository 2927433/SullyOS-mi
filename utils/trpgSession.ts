import type { CharacterProfile, GameActionOption, GameLog, GameSession, GameSummary } from '../types';
import { extractJson } from './safeApi';
import { buildPlayRules, type PlayKind } from './trpgStories';
import { attributeNames, formatRoll, readAction } from './trpgDice';
export { rollFlavor } from './trpgDice';

export const API_KEY_REF = 'sully:trpg:api-preset';
export function getTrpgPresetId() {
    try { return localStorage.getItem(API_KEY_REF) || ''; } catch { return ''; }
}

const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const limit = (s: string, n: number) => s.length > n ? s.slice(0,n) + '…' : s;
const plain = (s:string) => s.replace(/[#*\x60]/g,'').replace(/\s+/g,' ').trim();
export const sessionPlayers = (game: GameSession, chars: CharacterProfile[]) =>
    game.playerCharIds.map(id => chars.find(c => c.id === id)).filter((c): c is CharacterProfile => !!c);

export function compactLogs(logs: GameLog[]) {
    return logs.map(l => (l.role === 'gm' ? '' : (l.speakerName || '队友') + '·') +
        limit(plain(l.content), 60)).join(' ');
}

// The model can summarize only events already visible before this turn.
// Avoid folding the last action into its own summary or requesting another completion.
const THRESHOLD = 20;
export function recapWindow(logs:GameLog[], partySize:number) {
    const active = logs.filter(l => !l.archived);
    if (active.length + partySize + 1 < THRESHOLD) return [];
    return active.slice(0, -4);
}

type Setup = Pick<GameSession,'title'|'worldSetting'|'playKind'|'secretPlan'|'caseTruth'|'atmosphere'>;
type Request = {
    setup:Setup; players: CharacterProfile[]; name:string; context:string; disableDice:boolean;
    turn?:{ game:GameSession; logs:GameLog[]; roll?:number };
};

export function gamePrompt({setup,players,name,context,disableDice,turn}:Request) {
    const {playKind, secretPlan, caseTruth} = setup;
    const caseMode = playKind === 'murder' || playKind === 'mystery';
    const rules = playKind ? buildPlayRules(playKind,players,name) :
        '延续旧剧本的冒险基调，事件有真实的取舍和后果，队友可以分头调查或互相质疑。';
    // The log keeps the exact check used before a reroll, even if the player has
    // since changed the selected card, theme or attribute distribution.
    const last = turn?.logs.at(-1);
    const roll = (last?.role === 'player' && last.diceRoll) ||
        (turn?.roll ? { result: turn.roll, max: 20 } : undefined);
    const stats = attributeNames(setup.atmosphere);
    const dice = disableDice ? '本局不掷骰。合理行动默认顺利，不打断节奏，不跳过解谜。'
        : roll ? '本轮已判定 ' + formatRoll(roll) + '。以结论为准，勿重算。把成败和代价自然融入剧情。'
        : '行动会掷 D20，建议可尝试、有风险的行动。';
    const recap = turn && recapWindow(turn.logs,players.length);
    const logs = turn?.logs.filter(l=>!l.archived).map((l,i) => [
        i+1, l.role==='gm'?'主持人':l.speakerName || '场记',
        l.diceRoll && !disableDice && l!==last ? '('+formatRoll(l.diceRoll)+')':'', l.content,
    ].join(' ')).join('\n');
    const status = turn?.game.status;
    return [
        '你是 TRPG 主持人。剧名《' + setup.title + '》\n' + setup.worldSetting,
        '玩家 ' + name + '。队友 ' + players.map(p=>p.name+'('+p.id+')').join('、'),
        context,
        '这群朋友正在一起玩剧本。只有本人知道自己的私聊、记忆与暗牌，不能混用；世界背景只取本局设定。自然延续相处方式，队友有自己的目标、分歧和互动，不争抢玩家，不替玩家做决定。',
        rules, dice, secretPlan,
        caseMode && (caseTruth ? '密封真相，仅供主持人核对，揭晓前绝不直接展示。'+caseTruth :
            '把唯一真相、手法与证据链写入私密字段 case_truth，限200字，其他字段保留悬念。'),
        turn && '前情提要\n'+(turn.game.summaries||[]).map(s=>s.content).join('\n'),
        status && '现状 '+JSON.stringify(status),
        status && (status.health<=0 || status.sanity<=0) && '体力或理智已耗尽，给出符合剧本的落幕。',
        turn && '本段记录\n'+logs,
        turn ? '紧接最后一次行动写当下这一步。' : '写序章，先铺陈场景与悬念，再让队友自然登场。交代初始地点与目标。',
        '只返回 JSON。叙事简洁。每位队友一条，charId 对应编号。给出三条方向不同、符合玩法的行动，type 分别用 neutral、chaotic、evil 表示稳妥、出奇、冒险。数值只报增减量，无变化填 0。所有公开字段禁止包含后台分析与密封底稿。',
        '行动的 attribute 按顺序各用一次'+stats.join('、')+'，skill 写二字动词，label 用约10字写具体行动，不重复标签。',
        recap?.length && '同轮另在 recap 写本段记录第1至第'+recap.length+'条的第三人称前情，约200字，只含公开经历、已知线索和阶段进度，不重复此前归档。',
        '{"gm_narrative":"场景","characters":[{"charId":"编号","action":"动作","dialogue":"台词"}],"newLocation":"地点","hpChange":0,"sanityChange":0,"goldChange":0,"newItem":"","suggested_actions":[{"attribute":"'+stats[0]+'","skill":"行动名","label":"行动","type":"neutral"}]' +
            (caseMode && !caseTruth ? ',"case_truth":"密封真相"' : '') +
            (recap?.length ? ',"recap":"前情"' : '') + '}',
    ].filter(Boolean).join('\n');
}

export function readScene(content:string, players:CharacterProfile[], game:GameSession, initial=false) {
    const result = extractJson(content, {silent:true});
    const confidential = game.playKind === 'murder' || game.playKind === 'mystery';
    // Don't render a broken JSON envelope (it may contain the solution).
    const narrative = text(result?.gm_narrative) || (!result && !confidential && !/[{}]|case_truth|gm_narrative/.test(content) ? text(content):'');
    if (!narrative) throw new Error('主持人的这一页没写完整，请重新推演');
    const now = Date.now();
    const scene:GameLog[] = [{id:'gm-'+now,role:'gm',content:narrative,timestamp:now}];
    const spoken = new Set<string>();
    for (const item of Array.isArray(result?.characters) ? result.characters : []) {
        const match = players.filter(c=>c.name===item?.charId);
        const p = players.find(c=>c.id===item?.charId) || (match.length===1 ? match[0] : undefined);
        if (!p || spoken.has(p.id)) continue;
        const content = [text(item.action) && '*'+text(item.action)+'*',text(item.dialogue)].filter(Boolean).join('\n');
        if (content) spoken.add(p.id);
        if (content) scene.push({id:'char-'+now+'-'+scene.length,role:'character',speakerName:p.name,content,timestamp:now});
    }
    const actions:GameActionOption[] = [];
    for (const opt of Array.isArray(result?.suggested_actions)?result.suggested_actions:[]) {
        const action = readAction(opt, game.atmosphere);
        if (action) actions.push(action);
        if (actions.length === 3) break;
    }
    const status = {...game.status};
    const adjust = (n:number,d:unknown,cap=100) => Math.max(0,Math.min(cap,n+(typeof d==='number' && Number.isFinite(d) ? Math.trunc(d) : 0)));
    status.location = text(result?.newLocation)||text(result?.startLocation)||status.location;
    status.health = adjust(status.health,result?.hpChange);
    if (!game.sanityLocked) status.sanity=adjust(status.sanity,result?.sanityChange);
    status.gold = adjust(status.gold,result?.goldChange,Number.MAX_SAFE_INTEGER);
    const item = text(result?.newItem);
    if (item) status.inventory=[...status.inventory,item];
    const logs = [...game.logs,...scene];
    const next:GameSession = {...game,logs,status,lastPlayedAt:now,suggestedActions:actions};
    if (confidential && !game.caseTruth && text(result?.case_truth)) next.caseTruth=text(result.case_truth).slice(0,800);
    const covered = !initial && logs.filter(l=>!l.archived).length >= THRESHOLD && recapWindow(game.logs,players.length);
    let summary: GameSummary | undefined;
    if (covered && covered.length) {
        const ids = new Set(covered.map(l=>l.id));
        summary = {id:'sum-'+now,logCount:covered.length,logIds:[...ids],createdAt:now,
            content:text(result?.recap)||limit(compactLogs(covered),620)};
        next.summaries=[...(game.summaries||[]),summary];
        next.logs=logs.map(l=>ids.has(l.id)?{...l,archived:true}:l);
    }
    if (confidential) {
        const visible=[...scene.map(l=>l.content),...actions.map(a=>a.label),item,status.location,summary?.content||''];
        const secrets=[game.secretPlan,game.caseTruth,text(result?.case_truth)];
        if (secrets.some(s=>s && s.length>=10 && visible.some(part=>part.includes(s)))) {
            throw new Error('主持人把密封页夹进了正文，请重新推演');
        }
    }
    return {next,summary};
}

export function replayPoint(game:GameSession) {
    const logs=game.logs;
    let index=logs.length-1;
    while (index>=0 && logs[index].role!=='player' && logs[index].role!=='system') index--;
    if (index<0 || logs[index].archived) return null;
    const saved=game.previousTurn;
    return {...game,logs:logs.slice(0,index+1),status:saved?.from===logs[index].id?saved.status:game.status};
}

export function trimSession(game:GameSession, index:number):GameSession {
    const logs = game.logs.slice(0,index+1);
    const before = game.previousTurn;
    const restore = before && !logs.slice(0,-1).some(l=>l.id===before.from);
    return {...game, logs, suggestedActions:[], previousTurn:undefined,
        status:restore ? before.status : game.status, lastPlayedAt:Date.now()};
}

export function initialSession(title:string,worldSetting:string,theme:GameSession['theme'],players:CharacterProfile[],
    disableDice:boolean,mode:GameSession['archiveMode'],playKind?:PlayKind,storyId?:string,secretPlan?:string):GameSession {
    const now = Date.now();
    return { id:'game-'+now, title, worldSetting, theme, playerCharIds:players.map(p=>p.id),
        playKind,storyId,secretPlan,logs:[],createdAt:now,lastPlayedAt:now,diceDisabled:disableDice,archiveMode:mode,
        status:{location:'序章',health:100,sanity:100,gold:0,inventory:[]} };
}
