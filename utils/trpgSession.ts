import type { CharacterProfile, GameActionOption, GameLog, GameSession, GameSummary } from '../types';
import { extractJson } from './safeApi';
import type { PlayKind } from './trpgStories';
import { readAction } from './trpgDice';
import { buildTrpgPrompt, type TrpgRequest } from './trpgPrompts';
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

export function gamePrompt(request: TrpgRequest) {
    const count = request.turn ? recapWindow(request.turn.logs, request.players.length).length : 0;
    return buildTrpgPrompt(request, count);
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
