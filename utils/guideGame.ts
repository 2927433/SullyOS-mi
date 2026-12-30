import type { GuidebookSession as Game, GuidebookRound, GuideStyle, GuideTurn, GuidePick, GuideAward } from '../types';

export const games = [
    { id: 'reverse', name: '反向攻略', sub: '你出题，TA 来猜', intro: 'TA 知道初始好感度。你偷偷给三个行动打分，交卷前 TA 看不到本轮选项的分值。' },
    { id: 'duet', name: '双向攻略', sub: '换你来打动 TA', intro: '单数回合你出题，双数回合换 TA 藏起心仪的答案。猜中加 15，猜错扣 5。' },
    { id: 'sync', name: '默契挑战', sub: '答案会一样吗？', intro: '在同一道题里独立作答。你的答案留在本机，选中同一项加 10 分。' },
    { id: 'story', name: '恋爱模拟器', sub: '你的选择写结局', intro: '每次选一个想做的行动，TA 的反应决定好感和下一幕。' },
    { id: 'first', name: '平行初遇', sub: '重新认识一次', intro: '从陌生人开始，像反向攻略一样打分。沿用人设与世界书，跳过私聊、记忆和旧攻略心得。' },
    { id: 'rivals', name: '恋爱修罗场', sub: '谁会更懂你？', intro: '选 2–3 位角色同时答题，分别计分。同场仅使用名字、简介与公共预设，各自的私聊、记忆和世界书不参与。' },
] as const;
export const gameType = (s?: GuideStyle) => games.find(g => g.id === s) || games[0];
export const castIds = (g: Game) => g.playStyle === 'rivals' ? g.participantIds || [] : [g.charId];
export const isSolo = (g: Game) => g.playStyle !== 'rivals' && (!g.participantIds ||
    (g.participantIds.length === 1 && g.participantIds[0] === g.charId));
export function task(g: Pick<Game, 'playStyle' | 'currentRound'>): 'user' | 'char' | 'both' | 'story' {
    if (g.playStyle === 'sync') return 'both';
    if (g.playStyle === 'story') return 'story';
    if (g.playStyle === 'duet' && g.currentRound % 2 === 1) return 'user';
    return 'char';
}
const noteKey = (id: string) => 'sully:guidebook:study:' + id;
export function studies(id: string) {
    try { return !!id && localStorage.getItem(noteKey(id)) === 'yes'; } catch { return false; }
}
export function setStudies(id: string, on: boolean) {
    if (!id) throw new Error('请先选择角色');
    if (on) localStorage.setItem(noteKey(id), 'yes');
    else localStorage.removeItem(noteKey(id));
}
export function priorFindings(list: Game[], id: string, old?: string[]) {
    const lines = Array.isArray(old) ? old.filter(v => typeof v === 'string') : [];
    const history = list.filter(g => g.charId === id && isSolo(g) && g.status === 'ended')
        .sort((a,b) => a.lastPlayedAt - b.lastPlayedAt);
    for (const g of history) {
        const s = g.endCard?.charNewInsight;
        if (s && !lines.includes(s)) lines.push(s);
    }
    return [...new Set(lines)].slice(-8);
}
export const guideId = () => globalThis.crypto?.randomUUID?.() ||
    'guide-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

export function readableGame(g: Game): boolean {
    const optionsOK = (opts: GuideTurn['options']) => Array.isArray(opts) && opts.length===3
        && opts.every(o => typeof o?.text==='string' && Number.isFinite(o.affinity));
    const texts = (...args:unknown[]) => args.every(v => v==null || typeof v==='string');
    if (!g || !g.id || !g.charId || !texts(g.id,g.charId,g.scenarioHint,g.research,g.openingSequence)
        || !Array.isArray(g.rounds) || ![g.initialAffinity,g.currentAffinity,g.currentRound,g.maxRounds].every(Number.isFinite)
        || (g.participantIds!==undefined && (!Array.isArray(g.participantIds) || !g.participantIds.every(id=>typeof id==='string' && id)))
        || (g.playStyle!==undefined && !games.some(k=>k.id===g.playStyle))) return false;
    const ids=castIds(g);
    if(!isSolo(g) && (g.playStyle!=='rivals' || ids[0]!==g.charId || ids.length<2 || ids.length>3 || new Set(ids).size!==ids.length))return false;
    if(g.turn && (typeof g.turn.scene!=='string' || !optionsOK(g.turn.options)))return false;
    const c=g.endCard;
    if(c && (!texts(c.title,c.charSummary,c.charNewInsight,c.charVerdict) ||
        (c.highlights && (!Array.isArray(c.highlights)|| !texts(...c.highlights)))))return false;
    return g.rounds.every(r=>r && typeof r.scenario==='string' && typeof r.gmNarration==='string'
        && texts(r.charInsight,r.charExploration,r.charInnerThought,r.charReaction,r.direction)
        && Number.isInteger(r.charChoice) && r.charChoice>=0 && r.charChoice<=2 && optionsOK(r.options)
        && (r.picks === undefined ? isSolo(g) : Array.isArray(r.picks) && r.picks.length===ids.length &&
            r.picks.every((p,i)=>p?.charId===ids[i] && texts(p.thought,p.reaction,p.feedback) && [0,1,2].includes(p.index))));
}

export function newGame(ids: string[], playStyle: GuideStyle, initial: number, count: number, scene: string): Game {
    if (!ids.length || ids.some(id=>!id.trim()) || new Set(ids).size !== ids.length ||
        (playStyle === 'rivals' ? ids.length < 2 || ids.length > 3 : ids.length !== 1)) throw Error('请检查参与角色。');
    return {
        id: guideId(), charId: ids[0], participantIds: ids, playStyle, initialAffinity: initial,
        currentAffinity: initial, currentRound: 0, maxRounds: count, scenarioHint: scene.trim(), status: 'playing',
        mode: 'manual', rounds: [], createdAt: Date.now(), lastPlayedAt: Date.now(),
    };
}

const record = (data: unknown): Record<string, unknown> =>
    data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : {};
const str = (s: unknown, max = 800) => typeof s === 'string' ? s.trim().slice(0, max) : '';
const index = (v: unknown) => typeof v === 'number' && [0, 1, 2].includes(v) ? v
    : typeof v === 'string' && /^[ABC]$/i.test(v.trim()) ? 'ABC'.indexOf(v.trim().toUpperCase()) : -1;
const checkIndex = (v: unknown) => {
    const i = index(v);
    if (i < 0) throw Error('没有收到有效选择。进度已保留，可重新提交。');
    return i;
};
type Segment = { speaker: 'gm' | 'char'; text: string };
function readSegments(data: unknown, solo: boolean, saved = false): Segment[] {
    if (!Array.isArray(data)) return [];
    const rows: Segment[] = [];
    // Older saves can be longer than the 4–6 lines requested for a new game.
    for (const item of data.slice(0, 32)) {
        const row = record(item);
        const speaker = row.speaker ?? row.role;
        if (speaker !== 'gm' && !(solo && speaker === 'char')) continue;
        const text = str(row.text ?? row.content, saved ? 4096 : 800);
        if (text) rows.push({ speaker, text });
        if (!saved && rows.length === 6) break;
    }
    return rows;
}
export function opening(g: Game): Segment[] {
    try {
        const data: unknown = JSON.parse(g.openingSequence || '[]');
        return readSegments(data, isSolo(g), true);
    } catch { return []; }
}
export function parseTurn(raw: unknown, g: Game): GuideTurn {
    const t = record(raw);
    const scene = str(t.scene || t.scenario, 450);
    const texts = Array.isArray(t.options) && t.options.length === 3 ? t.options.map(o => str(record(o).text || o, 180)) : [];
    if (!scene || texts.length !== 3 || !texts.every(Boolean) || new Set(texts).size !== 3) {
        throw Error('这道题缺少场景或三个不同的选项。原进度已保留。');
    }
    // The generator only writes actions. Even generated multiple-choice scores are local.
    const points = task(g) === 'char' ? [-5, 5, 15] : [0, 0, 0];
    for (let k = 2; k > 0; k--) {
        const j = Math.floor(Math.random() * (k + 1));
        [points[k],points[j]] = [points[j],points[k]];
    }
    return { scene, options: texts.map((text,i)=>({text, affinity:points[i]})),
        favorite:task(g)==='user' ? checkIndex(t.favorite) : undefined };
}
export function openGame(g: Game, raw: unknown): Game {
    const obj = record(raw);
    const solo = isSolo(g);
    const segments = readSegments(obj.segments, solo);
    if (!segments.length) {
        const scene = str(obj.opening);
        const line = str(obj.line);
        if (scene) segments.push({ speaker:'gm', text:scene });
        if (solo && line) segments.push({ speaker:'char', text:line });
    }
    let turn: GuideTurn | undefined;
    try {
        turn = parseTurn(obj.turn || obj, g);
    } catch (err) {
        // Keep a usable opening. The editor can supply a local first turn without another request.
        if (!segments.length) throw err;
    }
    if (turn && !segments.length) segments.push({ speaker:'gm', text:turn.scene });
    return {...g, turn, openingSequence:JSON.stringify(segments)};
}
export const label = (n: number) => n > 0 ? '+' + n : String(n);
export function scoreFor(r: GuidebookRound, charId: string) {
    const pick = r.picks?.find(p => p.charId === charId);
    return pick && r.options[pick.index] ? r.options[pick.index].affinity : 0;
}
export function standings(g: Game) {
    return castIds(g).map(id => ({ id, points: isSolo(g) ? g.currentAffinity
        : g.rounds.reduce((n, r) => n + scoreFor(r,id),g.initialAffinity) })).sort((a,b)=> b.points - a.points);
}
export function resolveRound(g: Game, turn: GuideTurn, userIndex: number | undefined, raw: unknown, direction = ''): Game {
    if (g.status === 'ended') throw Error('已结算的存档只能回放。');
    const obj = record(raw);
    const kind = task(g);
    const ids = castIds(g);
    if (turn.options.length !== 3 || !turn.options.every(o => o.text.trim() && Number.isFinite(o.affinity))) {
        throw Error('请补齐三个行动和分数。');
    }
    const choices = Array.isArray(obj.picks) ? obj.picks : [obj];
    const selected = kind !== 'char' ? checkIndex(userIndex) : undefined;
    if (g.playStyle==='rivals' && (choices.length !== ids.length ||
        ids.some((_,i)=>choices.filter(p=>record(p).seat === i+1).length !== 1))) {
        throw Error('有角色还没有独立作答，本轮没有计分。');
    }
    const picks: GuidePick[] = ids.map((id,i) => {
        const row = record(g.playStyle==='rivals' ? choices.find(p=>record(p).seat===i+1) : choices[0]);
        const choice = kind==='user' ? checkIndex(turn.favorite) : kind==='story' ? checkIndex(selected) : checkIndex(row.choice);
        const reaction = str(row.line || row.reaction);
        if (!reaction) throw Error('缺少角色回应，已保留进度。');
        const hit = kind === 'story' ? Number(obj.delta) > 0 : kind === 'char'
            ? turn.options.every(o=>o.affinity <= turn.options[choice].affinity) : selected === choice;
        const feedback = str(hit ? row.hit : row.miss,180);
        return { charId:id, index:choice, thought:str(row.thought || row.inner_thought), ...(feedback ? { feedback } : {}),
            reaction: [reaction,feedback].filter(Boolean).join('\n') };
    });
    const pick = picks[0];
    const storyDelta = obj.delta;
    if (kind==='story' && (typeof storyDelta !== 'number' || !Number.isFinite(storyDelta))) throw Error('缺少本回合好感度变化。');
    const change = kind === 'both' ? (selected === pick.index ? 10 : 0)
        : kind === 'user' ? (selected === turn.favorite ? 15 : -5)
        : kind === 'story' ? Math.max(-20, Math.min(20, Math.round(Number(storyDelta))))
        : turn.options[pick.index].affinity;
    const r: GuidebookRound = {
        id:guideId(),roundNumber:g.currentRound+1,scenario:turn.scene, options:turn.options,
        gmNarration:str(obj.narration ?? obj.gm_narration),charInnerThought:pick.thought,charChoice:pick.index,
        charReaction:pick.reaction, charExploration:isSolo(g)?str(obj.ask ?? obj.exploration):undefined,
        charInsight:isSolo(g)?str(obj.observation ?? obj.char_insight):undefined,
        playerChoice:selected, favorite:turn.favorite, picks, direction, affinityBefore:g.currentAffinity,
        affinityAfter:g.currentAffinity+change,timestamp:Date.now(),
    };
    const next: Game = { ...g, currentRound:r.roundNumber, rounds:[...g.rounds,r], currentAffinity:r.affinityAfter,
        lastPlayedAt:Date.now(),turn:undefined, status:'playing' };
    // A malformed optional follow-up must never erase a completed turn or cause an automatic retry.
    try { next.turn = parseTurn(obj.next || obj.next_options,next); } catch { /* editor or local starter */ }
    return next;
}
export function rewind(g: Game, i: number): Game {
    const r = g.rounds[i];
    if (g.status === 'ended' || !r) throw Error('这份存档不能回退。');
    return { ...g, currentRound:i, currentAffinity:r.affinityBefore, rounds:g.rounds.slice(0,i),
        turn:{scene:r.scenario, options:r.options, favorite:r.favorite}, lastPlayedAt:Date.now() };
}

export function closeGame(g: Game, raw: unknown, allowNote: boolean, history: Game[] = []): Game {
    if (g.status === 'ended') throw Error('该存档已结算。');
    const data = record(raw);
    const title = str(data.title,100), verdict = str(data.verdict || data.charVerdict);
    if (!title || !verdict || !g.rounds.length) throw Error('结局内容不完整，进度已保留。');
    const highlights = Array.isArray(data.highlights) ? data.highlights.map(x=>str(x,220)).filter(Boolean).slice(0,3) : [];
    const pts = standings(g)[0].points;
    const awards = settlementAwards(g, data, history);
    return { ...g, status:'ended', lastPlayedAt: Date.now(), turn:undefined,
        ending:pts >= 80 ? 'true' : pts < 30 ? 'bad' : 'normal',
        research:allowNote && isSolo(g) ? str(data.note,600) || undefined : undefined,
        endCard:{ finalAffinity:pts, title, charVerdict:verdict, highlights,
            ...(awards.length ? { awards } : {}),
            charNewInsight:isSolo(g) ? str(data.insight || data.charNewInsight,360) : undefined,
            charSummary:str(data.summary || data.charSummary) } };
}

export const badges = [
    ['开局即地狱','初始好感为 -100'],['反向天才','连续三回合选到唯一最低分'],
    ['命中注定','连续五回合选到唯一最高分'],['败给了水果捞','没有选中最高分的水果捞'],
    ['读档也要追到你','同一场景挑战至少两局'],
] as const;
export function trophies(list: Game[]) {
    const result = new Set<number>();
    const tried = new Set<string>();
    for (const g of list) {
        if (g.initialAffinity === -100) result.add(0);
        const scene = g.scenarioHint?.trim();
        if (scene && tried.has(scene)) result.add(4);
        if (scene) tried.add(scene);
        if (!['reverse','first','duet'].includes(g.playStyle || 'reverse')) continue;
        let best = 0, worst = 0;
        for (const r of g.rounds) {
            if (r.playerChoice !== undefined) continue;
            const score = r.options[r.charChoice]?.affinity;
            const others = r.options.filter((_,i)=>i!==r.charChoice);
            best = others.every(o => o.affinity < score) ? best+1 : 0;
            worst = others.every(o => o.affinity > score) ? worst+1 : 0;
            if (best >= 5) result.add(2);
            if (worst >= 3) result.add(1);
            if (others.some(o=> /水果捞/.test(o.text) && o.affinity>score &&
                r.options.every(v=>v.affinity<=o.affinity))) result.add(3);
        }
    }
    return result;
}

// Only the game rules award a fixed badge. The model may supply its speech.
// Repeating a badge never requires another request or replaces a saved speech.
export function fixedForSettlement(g: Game, history: Game[]) {
    const won = trophies([g]);
    const scene = g.scenarioHint?.trim();
    return castIds(g).flatMap((charId,i) => {
        const previous = history.filter(s => s.id !== g.id && s.status === 'ended' && castIds(s).includes(charId));
        const already = trophies(previous);
        const active = new Set(won);
        // Other games' scenes are private in first meetings and shared games.
        if (scene && isSolo(g) && g.playStyle !== 'first' &&
            previous.some(s => isSolo(s) && s.scenarioHint?.trim() === scene)) active.add(4);
        return [...active].filter(index => !already.has(index)).map(index => ({ seat:i+1, index }));
    });
}

const compact = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function awardText(value: unknown, max: number) {
    if (typeof value !== 'string' || value.length > max) return '';
    const line = value.trim().replace(/\s+/g,' ');
    return /^(?:无|暂无|没有|略|null|undefined|none|n\/a|获奖感言|感言|成就名|标题|原因|一句话)$/i.test(line) || !compact(line) ? '' : line;
}

function specialAward(g: Game, charId: string, row: Record<string,unknown>): GuideAward | undefined {
    const round = row.round;
    if (typeof round !== 'number' || !Number.isInteger(round) || round<1 || round>g.rounds.length) return;
    const r = g.rounds[round-1];
    const pick = r.picks?.find(p => p.charId === charId);
    if (!pick && (!isSolo(g) || g.charId !== charId)) return;
    const title = awardText(row.title,32), reason = awardText(row.reason,160);
    const speech = awardText(row.speech,180), anchor = awardText(row.anchor,32);
    if (!title || !speech || !reason || !anchor || speech===reason || compact(title).length<2 ||
        badges.some(([name]) => compact(name)===compact(title)) ||
        /^(?:首次?通关|初次见面|完成游戏|参与奖|默契十足|再接再厉|最佳玩家|初次尝试|普通结局|第一次游戏|谢谢参与|游戏达人|初次通关)$/.test(compact(title))) return;

    // Match a short quote against this seat's public turn, never memory, private
    // thoughts, another seat's line, an unchosen option or the hidden next question.
    const key = compact(anchor);
    const action = g.playStyle === 'story' ? '' : r.options[pick?.index ?? r.charChoice]?.text;
    if (key.length<2 || !/\p{L}/u.test(key) || !compact(reason).includes(key) ||
        ![action, pick?.reaction ?? r.charReaction].some(s => s && compact(s).includes(key))) return;
    return { charId, round, anchor, title, reason, speech };
}

function fixedAward(charId: string, index: number, speech: string): GuideAward {
    return { charId, fixedIndex:index, title:badges[index][0], reason:badges[index][1], speech };
}

function settlementAwards(g: Game, data: Record<string,unknown>, history: Game[]) {
    const ids = castIds(g);
    const allowed = fixedForSettlement(g,history);
    const awards: GuideAward[] = [];
    const lines = Array.isArray(data.fixed) ? data.fixed.slice(0,allowed.length) : [];
    for (const { seat, index } of allowed) {
        const line = lines.find(item => record(item).seat===seat && record(item).index===index);
        const speech = awardText(record(line).speech,180);
        if (speech) awards.push(fixedAward(ids[seat-1],index,speech));
    }

    // One optional moment for the whole game. An absent/invalid field must
    // not spoil the ending, make up a consolation prize or trigger a retry.
    const row = record(data.special);
    const charId = ids.find((_,i) => row.seat===i+1);
    if (charId) {
        const special = specialAward(g,charId,row);
        if (special && !awardAlbum(history,charId).some(({award}) =>
            compact(award.title)===compact(special.title) || compact(award.reason)===compact(special.reason))) {
            awards.push(special);
        }
    }
    return awards;
}

// Revalidate optional data on import without rejecting an otherwise valid old save.
export function gameAwards(g: Game): GuideAward[] {
    const source = g.endCard?.awards;
    if (g.status!=='ended' || !Array.isArray(source) || !g.rounds.length) return [];
    const ids = castIds(g);
    const awards: GuideAward[] = [];
    for (const item of source.slice(0,ids.length*badges.length+1)) {
        const row = record(item);
        const charId = ids.find(id => row.charId===id);
        if (!charId) continue;
        const index = row.fixedIndex;
        if (index===undefined) {
            const special = specialAward(g,charId,row);
            if (special && !awards.some(a=>a.fixedIndex===undefined)) awards.push(special);
        } else if (typeof index==='number' && Number.isInteger(index) && badges[index] &&
            !awards.some(a=>a.charId===charId && a.fixedIndex===index)) {
            const speech = awardText(row.speech,180);
            if (speech && (index===4 ? !!g.scenarioHint?.trim() : trophies([g]).has(index))) {
                awards.push(fixedAward(charId,index,speech));
            }
        }
    }
    return awards;
}

export function awardAlbum(items: Game[], charId: string) {
    const seen = new Set<string>();
    const results: { award:GuideAward; game:Game }[] = [];
    for (const game of items) {
        if (!castIds(game).includes(charId)) continue;
        for (const award of gameAwards(game)) {
            const key = compact(award.title);
            if (award.charId!==charId || seen.has(key)) continue;
            seen.add(key);
            results.push({award,game});
        }
    }
    return results;
}
