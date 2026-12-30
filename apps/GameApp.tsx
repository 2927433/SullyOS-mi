import React, { useState, useRef, useEffect } from 'react';
import { ArrowUp, ArrowsClockwise, BookOpen, CaretLeft, CaretRight, Check, Clock, DiceFive, DotsThree, EnvelopeSimple, FloppyDisk, GearSix, Heart, LockSimple, Backpack, Coins, ImageSquare, Moon, PencilSimple, Plus, Sparkle, Ticket, Trash, Users, X } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { fitEditorViewport } from '../utils/fitEditorViewport';
import { getLocalDateKey } from '../utils/localDate';
import { DB } from '../utils/db';
import { AppID, GameSession, GameAtmosphere, CharacterProfile, GameLog, Message } from '../types';
import { ContextBuilder } from '../utils/context';
import { loadCharacterContextMessages } from '../utils/chatContextRange';
import { trackEvent } from '../utils/analytics';
import { extractContent } from '../utils/safeApi';
import { fetchTrpgAPI, openTrpgPresets, trpgApiIssue, withTrpgLocalMemory } from '../utils/trpgAi';
import { API_KEY_REF, getTrpgPresetId, initialSession, gamePrompt, readScene, replayPoint, trimSession, sessionPlayers } from '../utils/trpgSession';
import { PLAY_KINDS, STORIES, makeSecretPlan, partySizeError, type PlayKind, type TRPGStory } from '../utils/trpgStories';
import { getInviteEnabled, setInviteEnabled, getPendingTrpgInvites, answerTrpgInvite, consumeTrpgLaunch } from '../utils/trpgInvite';
import { CharacterGroupFilterBar, filterCharactersByGroup, GROUP_FILTER_ALL } from '../components/character/CharacterGroupFilter';
import TokenImg from '../components/os/TokenImg';
import TrpgCard from '../components/chat/TrpgCard';
import { Usher } from '../components/trpg/PlayArt';
import { ActionCards, Attributes, Cover, SceneSelector } from '../components/trpg/PlayTable';
import { attributeNames, attributePoints, formatRoll, rollAction } from '../utils/trpgDice';
import { coverIdea, legacyTheme, loadScene, sceneFor, sceneName } from '../utils/trpgAtmosphere';
import './GameApp.css';

const kinds = Object.keys(PLAY_KINDS) as PlayKind[];
const storyScene=(s:TRPGStory)=>sceneFor({title:s.title,worldSetting:s.lore,playKind:s.kind,theme:s.theme});
const WORLD_STYLES = ['高奇幻', '赛博朋克', '克苏鲁恐怖', '武侠江湖', '末世废土', '校园日常', '悬疑推理', '蒸汽朋克', '西部拓荒', '宫廷权谋'];

// 鲁棒解析 AI 世界观生成结果。
// 兼容三种情况：① 期望的「标题：xxx === 正文」分隔格式；② 模型不听话仍吐 JSON
// （含被截断的残缺 JSON）；③ 完全无结构的纯文本。任何情况都不把脏标记露给用户。
const parseWorldGen = (raw: string): { title: string; worldSetting: string } => {
    let text = raw.trim();
    // 去掉可能的代码块围栏
    text = text.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();

    let title = '';
    let worldSetting = '';

    // 情况②：看起来像 JSON（即使被截断）—— 用正则抠字段，不依赖 JSON.parse
    if (/"?worldSetting"?\s*:/.test(text) || /^\s*\{/.test(text)) {
        const tMatch = text.match(/"?title"?\s*:\s*"((?:[^"\\]|\\.)*)"/);
        // worldSetting 可能未闭合（被截断），所以允许匹配到结尾。失败兜底：从 worldSetting": " 之后切到末尾，剥掉可能的尾闭合符号。
        const wMatch = text.match(/"?worldSetting"?\s*:\s*"((?:[^"\\]|\\.)*?)(?:"\s*[},]|"\s*$|$)/);
        if (tMatch) title = tMatch[1];
        if (wMatch) {
            worldSetting = wMatch[1];
        } else {
            // 极端情况（尾部孤反斜杠等导致整段 wMatch 直接 null）：粗暴 slice 把 worldSetting": " 之后的尾巴当原文，杜绝 title 抠到但正文空的回归。
            const tailIdx = text.search(/"?worldSetting"?\s*:\s*"/);
            if (tailIdx >= 0) {
                worldSetting = text.slice(tailIdx).replace(/^"?worldSetting"?\s*:\s*"/, '').replace(/\\?"?\s*\}?\s*$/, '');
            }
        }
        // 还原被转义的字符：单次扫描，避免 `\\n`（被转义的反斜杠 + 字面 n）被先一步替换成 `\` + 换行。\\uXXXX 也顺手解码。
        const unescape = (s: string) => s
            .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/\\(["\\nt])/g, (_, c) => c === 'n' ? '\n' : c === 't' ? '\t' : c);
        title = unescape(title);
        worldSetting = unescape(worldSetting);
        // 只在 worldSetting 真抠到时早退，否则继续落到下面的原文 parser——避免 title 抠到、正文空时返回半截结果。
        if (worldSetting) return { title: title.trim(), worldSetting: worldSetting.trim() };
    }

    // 情况①：分隔符格式
    const titleMatch = text.match(/^\s*(?:标题|title)\s*[:：]\s*(.+)$/im);
    if (titleMatch) {
        title = titleMatch[1].trim().replace(/^[《"']|[》"']$/g, '');
        text = text.replace(titleMatch[0], '').trim();
    }
    // 去掉分隔线与可能的「世界观/正文」标签
    text = text.replace(/^\s*[=\-—]{2,}\s*$/m, '').trim();
    text = text.replace(/^\s*(?:世界观设定|世界观|正文|lore)\s*[:：]?\s*/i, '').trim();

    worldSetting = text;
    return { title: title.trim(), worldSetting: worldSetting.trim() };
};

const GameMarkdown: React.FC<{ content: string, theme: any, customStyle?: { fontSize: number, color: string } }> = ({ content, theme, customStyle }) => {
    // Helper: Parse Inline Styles (**bold**, *italic*, `code`)
    const parseInline = (text: string) => {
        const parts = text.split(/(\*\*.*?\*\*|\*.*?\*|`.*?`)/g);
        return parts.map((part, i) => {
            if (part.startsWith('**') && part.endsWith('**')) {
                return <strong key={i} className={`font-bold ${theme.accent}`}>{part.slice(2, -2)}</strong>;
            }
            if (part.startsWith('*') && part.endsWith('*')) {
                return <em key={i} className="italic opacity-70 text-[95%] mx-0.5">{part.slice(1, -1)}</em>;
            }
            if (part.startsWith('`') && part.endsWith('`')) {
                return <code key={i} className="bg-amber-100 px-1 py-0.5 rounded font-mono text-[0.9em] opacity-90 mx-0.5">{part.slice(1, -1)}</code>;
            }
            return <span key={i}>{part}</span>;
        });
    };

    // Split by newlines to handle blocks
    const lines = content.split('\n');
    
    // Dynamic Style Object
    const styleObj = {
        fontSize: customStyle ? `${customStyle.fontSize}px` : undefined,
        color: customStyle?.color || undefined
    };

    return (
        <div className="space-y-[0.5em] text-justify leading-relaxed" style={styleObj}>
            {lines.map((line, i) => {
                const trimmed = line.trim();
                if (!trimmed) return <div key={i} className="h-[0.5em]"></div>;
                
                // Headers (Relative sizing)
                if (trimmed.startsWith('### ')) return <h3 key={i} className={`text-[1.1em] font-bold uppercase tracking-wider mt-[0.5em] mb-[0.2em] opacity-90 ${theme.accent}`}>{trimmed.slice(4)}</h3>;
                if (trimmed.startsWith('## ')) return <h3 key={i} className="text-[1.25em] font-bold mt-[0.6em] mb-[0.3em] opacity-95">{trimmed.slice(3)}</h3>;
                if (trimmed.startsWith('# ')) return <h3 key={i} className="text-[1.5em] font-black mt-[0.8em] mb-[0.5em] text-center border-b border-current pb-2 opacity-90">{trimmed.slice(2)}</h3>;
                
                // Blockquotes
                if (trimmed.startsWith('> ')) return <div key={i} className="border-l-2 border-current pl-3 py-1 my-2 italic opacity-70 text-[0.9em] bg-amber-50 rounded-r">{parseInline(trimmed.slice(2))}</div>;
                
                // Lists
                if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
                    return <div key={i} className="flex gap-2 pl-1"><span className={`opacity-50 ${theme.accent}`}>•</span><span>{parseInline(trimmed.slice(2))}</span></div>;
                }

                // Numbered list
                const numMatch = trimmed.match(/^(\d+)\.\s+(.*)/);
                if (numMatch) {
                    return <div key={i} className="flex gap-2 pl-1"><span className={`font-mono opacity-60 ${theme.accent}`}>{numMatch[1]}.</span><span>{parseInline(numMatch[2])}</span></div>;
                }

                // Separator
                if (trimmed === '---' || trimmed === '***') {
                    return <div key={i} className="h-px bg-current opacity-20 my-[1em]"></div>;
                }

                // Standard Paragraph
                return <div key={i}>{parseInline(trimmed)}</div>;
            })}
        </div>
    );
};

function Recaps({activeGame}:{activeGame:GameSession}) {
    const theme={accent:'rp-accent',border:'rp-border',cardBg:'rp-white'};
    const [showArchived,setShowArchived]=useState(false);
    const [expandedSummaries,setExpandedSummaries]=useState(new Set<string>());
    return <>{/* 已归档剧情 (自动总结后折叠灰显，不删除) */}
                {(activeGame.logs.some(l => l.archived) || (activeGame.summaries && activeGame.summaries.length > 0)) && (() => {
                    const archivedLogs = activeGame.logs.filter(l => l.archived);
                    const summaries = activeGame.summaries || [];
                    // 把每段总结与它覆盖的原文对应起来：优先用 logIds，旧总结回退为按 logCount 顺序切分
                    let cursor = 0;
                    const groups = summaries.map((s, si) => {
                        let logs: GameLog[];
                        if (s.logIds && s.logIds.length) {
                            const idset = new Set(s.logIds);
                            logs = archivedLogs.filter(l => idset.has(l.id));
                        } else {
                            logs = archivedLogs.slice(cursor, cursor + s.logCount);
                        }
                        cursor += logs.length;
                        return { summary: s, logs, index: si };
                    });
                    const covered = new Set(groups.flatMap(g => g.logs.map(l => l.id)));
                    const orphanLogs = archivedLogs.filter(l => !covered.has(l.id));

                    const renderLogs = (logs: GameLog[]) => (
                        <div className={`pl-3 border-l-2 ${theme.border} space-y-1.5 mt-2`}>
                            {logs.map((log, li) => (
                                <div key={log.id || li} className="text-sm leading-relaxed break-words" data-game-archived-log={log.id}>
                                    <span className="font-bold opacity-70">{log.role === 'gm' ? 'GM' : (log.speakerName || 'System')}: </span>
                                    <GameMarkdown content={log.content} theme={theme} />
                                </div>
                            ))}
                        </div>
                    );

                    return (
                        <div className="my-2">
                            <button
                                onClick={() => setShowArchived(v => !v)}
                                className={`w-full text-[11px] py-2 px-3 rounded-lg border border-dashed ${theme.border} opacity-60 hover:opacity-100 transition-opacity flex items-center justify-center gap-2 font-mono`}
                            >
                                已归档 {archivedLogs.length} 条剧情 · {summaries.length} 段前情提要 {showArchived ? '（点击折叠）' : '（点击展开）'}
                            </button>
                            {showArchived && (
                                <div className="mt-3 space-y-4">
                                    {groups.map(g => {
                                        const open = expandedSummaries.has(g.summary.id);
                                        return (
                                            <div key={g.summary.id} className="space-y-2">
                                                {/* 该段原文（默认折叠，可展开） */}
                                                <button
                                                    onClick={() => setExpandedSummaries(prev => { const n = new Set(prev); n.has(g.summary.id) ? n.delete(g.summary.id) : n.add(g.summary.id); return n; })}
                                                    className={`w-full text-left text-[10px] font-mono opacity-50 hover:opacity-90 transition-opacity flex items-center gap-1.5`}
                                                >
                                                    <span>{open ? '▾' : '▸'}</span>
                                                    <span>第 {g.index + 1} 段 · 完整原文 {g.logs.length} 条 {open ? '' : '(点击展开)'}</span>
                                                </button>
                                                {open && <div>{renderLogs(g.logs)}</div>}
                                                {/* 原文下面就是这段的总结 */}
                                                <div className={`p-4 rounded-lg border ${theme.border} ${theme.cardBg} text-xs italic leading-relaxed opacity-80`}>
                                                    <div className="text-[10px] font-bold uppercase tracking-widest mb-1 not-italic opacity-70">前情提要 · 第 {g.index + 1} 段</div>
                                                    <GameMarkdown content={g.summary.content} theme={theme} />
                                                </div>
                                            </div>
                                        );
                                    })}
                                    {/* 尚未被总结覆盖的归档原文（极少见，做个兜底） */}
                                    {orphanLogs.length > 0 && (
                                        <div className="opacity-50">{renderLogs(orphanLogs)}</div>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })()} </>;
}

type Tab = 'lobby'|'shelf'|'post'|'saves';
type Sheet = 'settings'|'world'|'menu'|'crew'|'rewind'|'restart'|'archive'|'cover'|null;
const TAB_INFO = { lobby:['剧本馆',Ticket],shelf:['挑剧本',BookOpen],post:['邀请函',EnvelopeSimple],saves:['存档',FloppyDisk] } as const;
const theme = {accent:'rp-accent',border:'rp-border',cardBg:'rp-white'};
function Portrait({person}:{person:{name:string;avatar?:string}}) {
    const [broken,setBroken]=useState<string>();
    return <span className="rp-face">{person.avatar && broken!==person.avatar ? <TokenImg value={person.avatar} alt="" onError={()=>setBroken(person.avatar)}/>:person.name.slice(0,1)}</span>;
}

export default function GameApp() {
    const { closeApp, openApp, characters, userProfile, apiPresets, addToast, updateCharacter, characterGroups } = useOS();
    const [tab,setTab]=useState<Tab>('lobby');
    const [view,setView]=useState<'browse'|'create'|'play'>('browse');
    const [sheet,setSheet]=useState<Sheet>(null);
    const [apiId,setApiId]=useState(getTrpgPresetId);
    const [presetChar,setPresetChar]=useState('');
    const [games,setGames]=useState<GameSession[]>([]);
    const [activeGame,setActiveGame]=useState<GameSession|null>(null);
    const [deleteConfirmId,setDeleteConfirmId]=useState<string|null>(null);
    const [limit,setLimit]=useState(6);
    const [kind,setKind]=useState<PlayKind|'all'>('all');
    const [story,setStory]=useState<TRPGStory>();
    const [draftKind,setDraftKind]=useState<PlayKind>();
    const [newTitle,setNewTitle]=useState('');
    const [newWorld,setNewWorld]=useState('');
    const [previousWorld,setPreviousWorld]=useState('');
    const [worldStyle,setWorldStyle]=useState(WORLD_STYLES[0]);
    const [worldIdea,setWorldIdea]=useState('');
    const [artOverride,setArtOverride]=useState<GameAtmosphere|''>('');
    const [drawnStyle,setDrawnStyle]=useState('');
    const [previousStyle,setPreviousStyle]=useState('');
    const [drawing,setDrawing]=useState('');
    const [draftCover,setDraftCover]=useState<string>();
    const [points,setPoints]=useState(()=>attributePoints());
    const [attribute,setAttribute]=useState<number>();
    const [choice,setChoice]=useState<number>();
    const [expanded,setExpanded]=useState(true);
    const autoScene=sceneFor({title:drawnStyle+' '+newTitle,worldSetting:newWorld,playKind:draftKind,theme:drawnStyle?undefined:story?.theme});
    const draftScene=artOverride||autoScene;
    const newTheme=legacyTheme(draftScene);
    const [newDiceDisabled,setNewDiceDisabled]=useState(true);
    const [newArchiveMode,setNewArchiveMode]=useState<'manual'|'auto'>('auto');
    const [selectedPlayers,setSelectedPlayers]=useState(new Set<string>());
    const [playerGroupId,setPlayerGroupId]=useState(GROUP_FILTER_ALL);
    const [invites,setInvites]=useState<Message[]>([]);
    const [revision,refresh]=useState(0);
    const [search,setSearch]=useState('');
    const [userInput,setUserInput]=useState('');
    const [isGeneratingWorld,setIsGeneratingWorld]=useState(false);
    const [working,setWorking]=useState('');
    const [error,setError]=useState('');
    const [selectMode,setSelectMode]=useState(false);
    const [selectedLogIds,setSelectedLogIds]=useState(new Set<string>());
    const [isForwarding,setIsForwarding]=useState(false);
    const [rewind,setRewind]=useState<number>(0);
    const [showTools,setShowTools]=useState(false);
    const [uiSettings,setUiSettings]=useState({fontSize:16,color:''});
    const [lastTokenUsage,setUsage]=useState<{prompt?:number;completion?:number;total:number}>();
    const [totalTokensUsed,setTotal]=useState(0);
    const longPressTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
    const longPressFired=useRef(false);
    const suppressLogClick=useRef(false);
    const logPressTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
    const scroll=useRef<HTMLDivElement>(null);
    const lock=useRef(false);
    const busy=!!working||isGeneratingWorld||isForwarding;
    const apiIssue=trpgApiIssue(apiId,apiPresets);
    const chosen=characters.filter(c=>selectedPlayers.has(c.id));
    const partyIssue=draftKind?partySizeError(draftKind,chosen.length):chosen.length?'':'请先邀请一位队友';
    const activePlayers=activeGame?sessionPlayers(activeGame,characters):[];
    const cardTitle=deleteConfirmId?'删除存档':({settings:'剧本馆设置',world:'让 AI 写世界观',cover:'剧本封面',menu:'场内设置',crew:'同行与行囊',rewind:'回到这一页',restart:'从头开始',archive:'留下回忆'} as const)[sheet||'menu'];
    function ensureApi() {
        if (!apiIssue) return true;
        setSheet('settings');
        return false;
    }
    function go(target:Tab) {
        setTab(target);
        setView('browse');
        setActiveGame(null);
        setError('');
        setSheet(null);
        setSearch('');
        setShowTools(false);
        setPlayerGroupId(GROUP_FILTER_ALL);
        exitSelectMode();
        setLimit(6);
    }
    function startDraft(s?:TRPGStory,inviter?:string) {
        const mode=s?.kind || (tab==='shelf' && kind!=='all'?kind:undefined);
        setStory(s);
        setDraftKind(mode);
        setSelectedPlayers(new Set(inviter?[inviter]:[]));
        setNewTitle(s?.title||'');
        setNewWorld(s?.lore||'');
        setPreviousWorld('');
        setWorldIdea('');
        setWorldStyle(mode?({romance:'校园日常',life:'校园日常',mystery:'悬疑推理',murder:'悬疑推理',party:'校园日常',infinite:'末世废土'})[mode]:WORLD_STYLES[0]);
        setArtOverride('');
        setDrawnStyle('');
        setPreviousStyle('');
        setDraftCover(undefined);
        setPoints(attributePoints());
        setNewDiceDisabled(mode?!PLAY_KINDS[mode].dice:false);
        setNewArchiveMode('auto');
        setPlayerGroupId(GROUP_FILTER_ALL);
        setSearch('');
        setError('');
        setSheet(null);
        setView('create');
        setPresetChar(inviter||'');
    }
    function changeKind(k:PlayKind|undefined) {
        setDraftKind(k);
        setNewDiceDisabled(k?!PLAY_KINDS[k].dice:false);
        if(k==='romance' && chosen.length>1) setSelectedPlayers(new Set([chosen[0].id]));
    }
    function back() {
        if (busy) return true;
        if (deleteConfirmId) setDeleteConfirmId(null);
        else if (sheet) {if(sheet==='world'||sheet==='cover')setError('');setSheet(null)}
        else if (selectMode) exitSelectMode();
        else if (view!=='browse') go(tab);
        else if (tab!=='lobby') go('lobby');
        else return false;
        return true;
    }
    useLocalBackHandler(back,30);
    useEffect(()=>{
        let ignore=false;
        DB.getAllGames().then(rows=>{if(!ignore)setGames(rows.sort((a,b)=>b.lastPlayedAt-a.lastPlayedAt))})
          .catch(()=>addToast('存档暂时没能打开','error'));
        const redraw=()=>refresh(n=>n+1);
        window.addEventListener('trpg-invites-changed',redraw);
        window.addEventListener('storage',redraw);
        return ()=>{ignore=true;window.removeEventListener('trpg-invites-changed',redraw);window.removeEventListener('storage',redraw);cancelLongPress();cancelLogPress()};
    },[]);
    useEffect(()=>{
        let ignore=false;
        getPendingTrpgInvites(characters.map(c=>c.id)).then(rows=>{if(!ignore)setInvites(rows)})
          .catch(()=>{if(!ignore)setInvites([])});
        return ()=>{ignore=true};
    },[characters,revision]);
    useEffect(()=>{
        const launch=()=>{
            if (busy) return;
            const next=consumeTrpgLaunch();
            if(!next) return;
            const s=STORIES.find(s=>s.id===next.storyId);
            if(s) {setTab('post'); startDraft(s,next.charId)}
        };
        launch();
        window.addEventListener('trpg-launch',launch);
        return ()=>window.removeEventListener('trpg-launch',launch);
    },[busy]);
    useEffect(()=>{
        if(view!=='play')return;
        // Start at the beginning of the latest turn, including its check. A long
        // opening should never drop a small screen into the middle of the scene.
        const frame=requestAnimationFrame(()=>{
            const pane=scroll.current;
            if(!pane)return;
            const last=pane.querySelectorAll<HTMLElement>('.rp-player');
            const anchor=last[last.length-1];
            pane.scrollTop=anchor
                ? pane.scrollTop+anchor.getBoundingClientRect().top-pane.getBoundingClientRect().top-12
                : 0;
        });
        return ()=>cancelAnimationFrame(frame);
    },[activeGame?.logs,view]);
    const fetchGameAPI=async (prompt:string,maxTokens:number,players:CharacterProfile[],purpose:string)=>{
        const data=await fetchTrpgAPI({apiPresetId:apiId,apiPresets,user:userProfile},prompt,maxTokens,players,purpose);
        if (data.usage?.total_tokens) {
            setUsage({prompt:data.usage.prompt_tokens,completion:data.usage.completion_tokens,total:data.usage.total_tokens});
            setTotal(n=>n+data.usage.total_tokens);
        }
        return data;
    };
    const buildSyncContext=async(players:CharacterProfile[],topic:string)=>{
        const sharedScene=ContextBuilder.buildGroupSharedScene(players.map(p=>({...p,mountedWorldbooks:[]})),userProfile);
        const blocks=[sharedScene.text];
        for(const member of players) {
            const p=await withTrpgLocalMemory(member,topic,userProfile.name);
            const core=await ContextBuilder.buildCoreContext({...p,mountedWorldbooks:[]},userProfile,false,undefined,{
                skipUserProfile:true,skipWorldview:sharedScene.worldviewIsShared,skipWorldbookIds:sharedScene.sharedWorldbookIds,
            });
            const msgs=(await loadCharacterContextMessages(p).catch(()=>[])).filter(m=>!m.groupId && !m.metadata?.hidden && !m.metadata?.trpgInvite).slice(-8);
            const last=msgs.at(-1);
            const interval=last&&p.timeAwarenessEnabled!==false?Math.max(0,Math.floor((Date.now()-last.timestamp)/60000)):null;
            const recent=msgs.map(m=>(m.role==='user'?userProfile.name:m.role==='assistant'?p.name:'记录')+'·'+m.content.slice(0,60)).join('\n');
            blocks.push(['【仅'+p.name+'知道的档案 '+p.id+'】',core, recent&&'私聊片段，仅影响默契，不要照搬。'+(interval===null?'':'上次相隔约'+interval+'分钟。'),recent,'【档案结束】'].filter(Boolean).join('\n'));
        }
        return blocks.join('\n');
    };
    const handleGenerateWorld = async () => {
        if (lock.current || busy || !ensureApi()) return;
        lock.current=true;setError('');setIsGeneratingWorld(true);
        // 只报白名单里的固定风格；用户额外填的灵感是自由文本，一个字都不带
        trackEvent('用 AI 生成世界观', { style: WORLD_STYLES.includes(worldStyle) ? worldStyle : '其他' });
        try {
            // [鲁棒性] 改用带分隔符的纯文本格式而非 JSON——即使被截断也能干净解析；
            // 不再限制字数，给足 token 防止半路砍断。
            const prompt = `你是一位资深的 TRPG（桌面跑团）剧本设计师。请按照指定风格，原创一个适合开团的世界观设定。
**风格基调**: ${worldStyle}，玩法为${draftKind?PLAY_KINDS[draftKind].label:"自由冒险"}。
${newWorld.trim()?"围绕这份已有设定展开："+newWorld.trim():""}
${worldIdea.trim() ? `**玩家的灵感/想法（请务必围绕它发挥）**: ${worldIdea.trim()}` : ''}

请严格按下面的纯文本格式输出，**不要用 JSON，不要代码块，不要额外说明**：

标题：<一个有吸引力的剧本标题>
===
<世界观正文。请写充分、生动，篇幅自由不设上限，包含：时代/地点背景与基调氛围、当前世界的核心矛盾或危机、玩家小队的处境与初始目标钩子、一两个可探索的悬念或势力。留足玩家发挥空间，不要写死结局。>`;

            const data = await fetchGameAPI(prompt, 6000, chosen, "生成世界观");
            const raw = (extractContent(data) || '').trim();
            if (!raw) throw new Error('AI 返回了空响应');

            const parsed = parseWorldGen(raw);
            if (!parsed.worldSetting) throw new Error("请换一条灵感再试");
            setPreviousWorld(newWorld);
            setPreviousStyle(drawnStyle);
            setDrawnStyle(worldStyle);
            setNewWorld(parsed.worldSetting);
            setSheet(null);
            if (parsed.title && !newTitle.trim()) setNewTitle(parsed.title);
            addToast('世界观已生成，可继续编辑', 'success');
        } catch (e: any) {
            setError(e.message || '世界观暂时没能写好，请再试一次。');
        } finally {
            lock.current=false;setIsGeneratingWorld(false);
        }
    };


    // 长按卡片删除：按住约 550ms 触发删除确认，并抑制随后的点击进入
    const startLongPress = (id: string) => {
        longPressFired.current = false;
        cancelLongPress();
        longPressTimer.current = setTimeout(() => {
            longPressFired.current = true;
            if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(30);
            setDeleteConfirmId(id);
        }, 550);
    };
    const cancelLongPress = () => {
        if (longPressTimer.current) {
            clearTimeout(longPressTimer.current);
            longPressTimer.current = null;
        }
    };

    const startLogPress = (logId: string) => {
        suppressLogClick.current=false;
        if (selectMode || busy) return;
        cancelLogPress();
        logPressTimer.current = setTimeout(() => {
            if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(30);
            suppressLogClick.current=true;
            setSelectMode(true);
            setSelectedLogIds(new Set([logId]));
        }, 500);
    };
    const cancelLogPress = () => {
        if (logPressTimer.current) { clearTimeout(logPressTimer.current); logPressTimer.current = null; }
    };
    const toggleSelectLog = (logId: string) => {
        setSelectedLogIds(prev => {
            const n = new Set(prev);
            n.has(logId) ? n.delete(logId) : n.add(logId);
            return n;
        });
    };
    const exitSelectMode = () => {
        setSelectMode(false);
        setSelectedLogIds(new Set());
    };

    // 把选中的剧情打包成 trpg_card，转发进每个参与角色的聊天上下文
    const handleForwardToChat = async () => {
        if (!activeGame || selectedLogIds.size === 0) return;
        setIsForwarding(true);
        try {
            const players = characters.filter(c => activeGame.playerCharIds.includes(c.id));
            // 按剧情原顺序取选中的日志（排除纯系统占位）
            const selected = activeGame.logs.filter(l => selectedLogIds.has(l.id) && l.role !== 'system');
            const excerpt = selected.map(l => ({
                role: l.role,
                speaker: l.role === 'gm' ? 'GM' : (l.speakerName || (l.role === 'player' ? userProfile.name : '')),
                text: l.content,
            }));
            const trpg = {
                gameTitle: activeGame.title,
                theme: activeGame.theme,
                userName: userProfile.name,
                partyNames: players.map(p => p.name),
                excerpt,
                count: excerpt.length,
            };
            for (const p of players) {
                await DB.saveMessage({
                    charId: p.id,
                    role: 'user',
                    type: 'trpg_card',
                    content: `[TRPG游戏片段]《${activeGame.title}》`,
                    metadata: { trpg },
                });
            }
            addToast(`已转发到 ${players.length} 位角色的聊天`, 'success');
            trackEvent('转发剧情片段到聊天');
            exitSelectMode();
        } catch (e: any) {
            addToast(`转发失败: ${e.message}`, 'error');
        } finally {
            setIsForwarding(false);
        }
    };


    function enter(game:GameSession) {
        setUiSettings(old=>({...old,color:''}));
        setExpanded(game.logs.every(l=>l.role!=='player'));
        setAttribute(undefined);setChoice(undefined);
        setView('play'); setActiveGame(loadScene(game));setSheet(null);setError('');
        setUserInput('');setShowTools(false);exitSelectMode();
    }
    async function save(game:GameSession) {
        await DB.saveGame(game);
        setGames(old=>[game,...old.filter(g=>g.id!==game.id)].sort((a,b)=>b.lastPlayedAt-a.lastPlayedAt));
        setActiveGame(game);
    }
    async function runTask(label:string,task:()=>Promise<void>) {
        if(lock.current||busy) return;
        lock.current=true;setWorking(label);setError('');
        try { await task() }
        catch(e) {setError(e instanceof Error?e.message:'这一页没能保存，请重试。')}
        finally {lock.current=false;setWorking('')}
    }
    function startGame() {
        if(partyIssue || !newWorld.trim() || !newTitle.trim() || !ensureApi()) return;
        void runTask('正在拉开帷幕…', async()=>{
            const plan=draftKind && makeSecretPlan(draftKind,chosen,userProfile.name);
            const game:GameSession={...initialSession(newTitle.trim(),newWorld.trim(),newTheme,chosen,newDiceDisabled,newArchiveMode,draftKind,story?.id,plan),
                atmosphere:draftScene,attributes:[...points],coverToken:draftCover};
            const context=await buildSyncContext(chosen,game.title+' '+game.worldSetting.slice(0,120));
            const prompt=gamePrompt({setup:game,players:chosen,name:userProfile.name,context,disableDice:newDiceDisabled});
            const data=await fetchGameAPI(prompt,8000,chosen,'生成序章');
            const {next}=readScene(extractContent(data)||'',chosen,game,true);
            await save(next);
            enter(next);
            trackEvent('创建冒险开团',{theme:newTheme,dice:newDiceDisabled?'关':'开',archiveMode:newArchiveMode});
        });
    }
    async function syncMemory(game:GameSession,content:string,auto:boolean) {
        const players=sessionPlayers(game,characters);
        const names=[userProfile.name,...players.map(c=>c.name)].join('、');
        const heading='【'+names+'】一起玩了《'+game.title+'》。';
        const now=Date.now();
        for(const p of players) {
            const mem={id:'mem-'+game.id+'-'+now+'-'+p.id,date:getLocalDateKey(),summary:heading+content,mood:'fun'};
            await DB.saveMessage({charId:p.id,role:'system',type:'text',content:'[TRPG '+(auto?'进度卡':'归档提醒')+' · '+heading+content+']'});
            updateCharacter(p.id,prev=>({memories:[...(prev.memories||[]),mem]}));
        }
    }
    function act(value:string,reroll=false) {
        if(!activeGame || (!reroll && !value.trim()) || !ensureApi())return;
        if(!activePlayers.length || activePlayers.length!==activeGame.playerCharIds.length) {
            setError('有队友已不在通讯录中。旧故事仍可阅读，找回队友后再继续。');return;
        }
        let base=activeGame;
        if(reroll) {
            const restored=replayPoint(activeGame);
            if(!restored)return;
            base=restored;
        } else {
            const now=Date.now();
            const log:GameLog={id:'log-'+now,role:'player',speakerName:userProfile.name,content:value.trim(),timestamp:now,
                diceRoll:rollAction(base,attribute)};
            base={...base,previousTurn:{from:log.id,status:base.status},logs:[...base.logs,log]};
        }
        void runTask('主持人正在接着讲…',async()=>{
            const roll=base.logs.at(-1)?.diceRoll?.result;
            const context=await buildSyncContext(activePlayers,base.title+' '+base.logs.at(-1)?.content.slice(0,120));
            const prompt=gamePrompt({setup:base,players:activePlayers,name:userProfile.name,context,
                disableDice:!!base.diceDisabled,turn:{game:base,logs:base.logs,roll}});
            const data=await fetchGameAPI(prompt,8000,activePlayers,reroll?'重新推演':'继续剧情');
            const {next,summary}=readScene(extractContent(data)||'',activePlayers,base);
            await save(next);
            if(!reroll){setUserInput('');setAttribute(undefined);setChoice(undefined)}
            setExpanded(false);
            setShowTools(false);
            if(summary && next.archiveMode==='auto') {
                try { await syncMemory(next,summary.content,true);addToast('前情已存好，队友也记住了。','success') }
                catch {setError('故事已保存，有队友的回忆没能同步。')}
            }
        });
    }
    function archive() {
        if(!activeGame || !ensureApi())return;
        setSheet(null);
        void runTask('正在留下回忆…',async()=>{
            const lines=activeGame.logs.filter(l=>!l.archived).slice(-30).map(l=>(l.speakerName||'主持人')+' · '+l.content);
            const prompt=['请用一两句中文写出大家一起玩《'+activeGame.title+'》时的特别片段。只写发生过的游戏情节，不添加新事件、私聊或未公开信息。只返回正文。',
                ...(activeGame.summaries||[]).map(s=>s.content),...lines].join('\n');
            const data=await fetchGameAPI(prompt,900,activePlayers,'归档回忆');
            await syncMemory(activeGame,extractContent(data).trim(),false);
            addToast('已经留在队友的记忆里了。','success');
            go('saves');
        });
    }
    const onAnswer=async (m:Message,a:'accepted'|'later')=>{
        try {
            if(!await answerTrpgInvite(m,a)) addToast('邀请状态已经变化。','info');
            refresh(n=>n+1);
        } catch {addToast('没能回复，请再试一次。','error')}
    };
    const switchInvite=(id:string)=>{
        try {setInviteEnabled(id,!getInviteEnabled(id))} catch {addToast('无法保存邀请偏好','error')}
    };
    const filtered=filterCharactersByGroup(characters,characterGroups,playerGroupId)
        .filter(p=>p.name.toLowerCase().includes(search.trim().toLowerCase()));
    const companionList=(manage:boolean)=><>
        {characters.length>6 && <input className="rp-field" aria-label="找队友" value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索角色名字"/>}
        <CharacterGroupFilterBar characters={characters} groups={characterGroups} value={playerGroupId} onChange={setPlayerGroupId}/>
        {!characters.length?<p>先在神经链接里添加一位角色吧。</p>:!filtered.length?<p>没有找到对应的角色。</p>:null}
        <div className={manage?'rp-toggles':'rp-roster'}>{filtered.map(p=>{
            const on=manage?getInviteEnabled(p.id):selectedPlayers.has(p.id);
            return <button key={p.id} className="rp-person" role={manage?'switch':'checkbox'} aria-checked={on} aria-label={p.name}
              onClick={()=>manage?switchInvite(p.id):setSelectedPlayers(prev=>{
                const next=new Set(prev);
                if(next.has(p.id)) next.delete(p.id);
                else {if (draftKind==='romance') next.clear();next.add(p.id)}
                return next;
              })}><Portrait person={p}/><b>{p.name}</b>
                {manage?<i className="rp-toggle"/>:<i>{on && <Check size={12} weight="bold"/>}</i>}
            </button>
        })}</div>
    </>;
    const settings=<>
        <section className="rp-box">
            <label className="rp-label">剧本馆独立 API
                <select className="rp-field" value={apiId} onChange={e=>{
                    try {localStorage.setItem(API_KEY_REF,e.target.value);setApiId(e.target.value);setError('')}
                    catch {addToast('设置保存失败','error')}
                }}>
                    <option value="">选择已保存的方案</option>
                    {apiPresets.map(p=><option value={p.id} key={p.id}>{p.group?p.group+' / ':''}{p.name} · {p.config.model}</option>)}
                </select>
            </label>
            <p>{!apiPresets.length?'请在系统设置中先保存一套 API 方案。':apiIssue||'世界观、开场、续写和归档都用这套方案。'}</p>
        </section>
        <section className="rp-box">
            <label className="rp-label">写作预设
                <select className="rp-field" value={presetChar} onChange={e=>setPresetChar(e.target.value)}>
                  <option value="">剧本馆全局</option>{characters.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
                </select>
            </label>
            <p>全局文风会和本场队友各自的预设一起生效。</p>
            <button className="rp-row" onClick={()=>{openTrpgPresets(presetChar);setSheet(null);openApp(AppID.Preset)}}>打开 TRPG 预设<CaretRight/></button>
        </section>
        <button className="rp-row rp-box" onClick={()=>go('post')}>谁可以主动邀请我<CaretRight/></button>
    </>;
    const worldEditor=<>
        <div className="rp-tags">{WORLD_STYLES.map(s=><button key={s} aria-pressed={worldStyle===s} onClick={()=>setWorldStyle(s)}>{s}</button>)}</div>
        <label className="rp-label">再加一点灵感
            <textarea rows={3} className="rp-field" value={worldIdea} placeholder="比如，只有雨天才会开门的书店…" onChange={e=>setWorldIdea(e.target.value)}/>
        </label>
        <p>{newWorld.trim()?'会根据现在的设定改写，生成后可以撤回。':'生成后可以编辑标题和设定，准备好再开场。'}</p>
        <button className="rp-primary" onClick={handleGenerateWorld} disabled={busy}><Sparkle weight="fill"/>{isGeneratingWorld?'正在写世界观…':apiIssue?'选择独立 API':'生成世界观'}</button>
    </>;
    const activeSheetGame=activeGame;
    const coverToken=activeGame?activeGame.coverToken:draftCover;
    const currentScene=activeGame?sceneFor(activeGame):draftScene;
    function editCover() {
        setDrawing(coverIdea(currentScene,activeGame?.title??newTitle,activeGame?.worldSetting??newWorld));
        setError('');
        setSheet('cover');
    }
    async function applyCover(token?:string) {
        if(activeGame) {
            await save({...activeGame,coverToken:token});
            setExpanded(true);
        } else setDraftCover(token);
        setSheet(null);
    }
    const coverEditor=sheet==='cover'?<>
        <Cover scene={currentScene} token={coverToken} title={activeGame?.title||newTitle||'未命名剧本'} chapter={sceneName(currentScene)}/>
        <label className="rp-label">画面描述
            <textarea rows={5} className="rp-field" value={drawing} disabled={busy} onChange={e=>setDrawing(e.target.value)}/>
        </label>
        <p>使用系统已选的 NAI 或 GPT 生图配置和默认画师组合。每次画一张，读档时沿用。</p>
        <button className="rp-primary" disabled={busy||!drawing.trim()} onClick={()=>runTask('正在绘制封面…',async()=>{
            const {paintCover}=await import('../utils/trpgCover');
            await applyCover(await paintCover(drawing));
        })}>{working||(coverToken?'重画一张':'画一张封面')}</button>
        {coverToken&&<button className="rp-soft" disabled={busy} onClick={()=>runTask('恢复中…',()=>applyCover())}>恢复本地插画</button>}
    </>:null;
    const content=sheet==='cover'?coverEditor:sheet==='settings'?settings:sheet==='world'?worldEditor:deleteConfirmId?<>
        <p>确定删除《{games.find(g=>g.id===deleteConfirmId)?.title}》的故事和进度吗？删除后无法恢复。</p>
        <button className="rp-primary" onClick={()=>runTask('正在删除…',async()=>{
            await DB.deleteGame(deleteConfirmId);
            setGames(old=>old.filter(g=>g.id!==deleteConfirmId));
            setDeleteConfirmId(null);trackEvent('删除跑团存档');
        })}>确认删除</button>
    </>:activeSheetGame && (sheet==='crew'?<>
        <div className="rp-toggles">{[userProfile,...activePlayers].map((p,i)=><div className="rp-person" key={i}><Portrait person={p}/>{p.name}</div>)}</div>
        <h3>随身物品</h3><p>{activeSheetGame.status.inventory.join('、')||'背包还空着。'}</p>
        {activeSheetGame.playKind==='murder'&&<p>你的身份是受邀记录人。你可以向每人追问一次不在场证明，负责搜证和指认。</p>}
        <h3>剧本设定</h3><p>{activeSheetGame.worldSetting}</p>
    </>:sheet==='restart'||sheet==='rewind'?<>
        <p>{sheet==='restart'?'故事会回到开场，清除这次游戏的进度和前情。':'这页之后的剧情会删除。较早的回退点保留当前数值和道具。'}</p>
        <button className="rp-primary" onClick={()=>runTask('翻页中…',async()=>{
            if(sheet==='restart'){
                const g=activeSheetGame;
                await save({...g,logs:[{id:'init',role:'gm',content:g.worldSetting,timestamp:Date.now()}],summaries:[],
                    status:{location:'序章',health:100,sanity:100,gold:0,inventory:[]},lastPlayedAt:Date.now(),previousTurn:undefined,suggestedActions:[]});
            } else await save(trimSession(activeSheetGame,rewind));
            setSheet(null);exitSelectMode();setUserInput('');setChoice(undefined);setAttribute(undefined);setExpanded(sheet==='restart');
        })}>确认{sheet==='restart'?'重置':'回退'}</button>
    </>:sheet==='archive'?<>
        <p>用剧本馆方案整理一次，把一起玩过的故事留给{activePlayers.map(c=>c.name).join('、')}，同步到各自的记忆和私聊。</p>
        <button className="rp-primary" onClick={archive} disabled={!activePlayers.length}>归档记忆并退出</button>
    </>:<>
        <button className="rp-row" onClick={editCover}><ImageSquare/>剧本封面<CaretRight/></button>
        <SceneSelector value={activeSheetGame.atmosphere||''} auto={sceneFor({...activeSheetGame,atmosphere:undefined})}
          onChange={k=>runTask('',async()=>{
            const atmosphere=k||sceneFor({...activeSheetGame,atmosphere:undefined});
            await save({...activeSheetGame,atmosphere});
            setChoice(undefined);setAttribute(undefined);setExpanded(true);
            setUiSettings(old=>({...old,color:''}));
          })}/>
        <button className="rp-row" onClick={()=>setSheet('settings')}>独立 API 与写作预设<CaretRight/></button>
        <button className="rp-row" role="switch" aria-checked={!activeSheetGame.diceDisabled}
            onClick={()=>runTask('',()=>save({...activeSheetGame,diceDisabled:!activeSheetGame.diceDisabled}))}>骰子判定 (D20)<i className="rp-toggle"/></button>
        {!activeSheetGame.diceDisabled&&<Attributes scene={currentScene} points={activeSheetGame.attributes}/>}
        <button className="rp-row" role="switch" aria-checked={activeSheetGame.archiveMode==='auto'}
            onClick={()=>runTask('',()=>save({...activeSheetGame,archiveMode:activeSheetGame.archiveMode==='auto'?'manual':'auto'}))}>自动归档到队友的记忆<i className="rp-toggle"/></button>
        <label className="rp-row">字号 {uiSettings.fontSize}<input type="range" min="12" max="24" value={uiSettings.fontSize} onChange={e=>setUiSettings({...uiSettings,fontSize:+e.target.value})}/></label>
        <div className="rp-row"><label>文字颜色 <input type="color" value={uiSettings.color||'#543832'} onChange={e=>setUiSettings({...uiSettings,color:e.target.value})}/></label>
          <button className="rp-accent" onClick={()=>setUiSettings({fontSize:16,color:''})}>恢复默认</button></div>
        {lastTokenUsage&&<p>本轮用量 {lastTokenUsage.total} · 输入 {lastTokenUsage.prompt??'—'} · 输出 {lastTokenUsage.completion??'—'} · 本次共 {totalTokensUsed} tokens</p>}
        <button className="rp-row" onClick={()=>setSheet('restart')}>重置当前游戏<CaretRight/></button>
        <button className="rp-soft" onClick={()=>go('saves')}>暂时离开（不归档）</button>
        <button className="rp-primary" onClick={()=>setSheet('archive')}>归档记忆并退出</button>
    </>);

    const alertLine=error && <div role="alert" className="rp-error">{error}<button onClick={()=>setError('')} aria-label="关闭提示"><X/></button></div>;
    const saves=games.slice(0,tab==='saves'?limit:1).map(g=>{
        const players=sessionPlayers(g,characters);
        const date=new Date(g.lastPlayedAt);
        return <div className="rp-save" key={g.id}>
            <button className="rp-save-body" onClick={()=>{
                if(longPressFired.current){longPressFired.current=false;return}
                enter(g);trackEvent('打开存档继续冒险');
            }} onPointerDown={()=>startLongPress(g.id)} onPointerUp={cancelLongPress} onPointerCancel={cancelLongPress} onPointerLeave={cancelLongPress}
             onContextMenu={e=>e.preventDefault()}>
              <span className="rp-stamp"><Cover scene={sceneFor(g)} token={g.coverToken} title="" chapter=""/></span>
              <span className="rp-save-info"><b>{g.title}</b><small>{players.map(p=>p.name).join('、')||'冒险小队'} · {g.status.location}</small>
              {tab==='saves'&&<small>{date.getMonth()+1} 月 {date.getDate()} 日 · 第 {g.logs.filter(l=>l.role==='player').length+1} 回</small>}</span>
              {tab==='lobby'?<span className="rp-next">续玩<CaretRight weight="bold"/></span>:<CaretRight/>}
            </button>
            {tab==='saves'&&<button className="rp-icon" aria-label={'删除'+g.title} onClick={()=>setDeleteConfirmId(g.id)}><Trash/></button>}
        </div>
    });
    function browseKind(k:PlayKind|'all') {setKind(k);go('shelf')}
    const featured=STORIES.find(s=>s.id==='mystery-lantern')!;
    const poster=<button className="rp-stage" onClick={()=>startDraft(featured)}>
        <Cover scene={storyScene(featured)} title={featured.title} chapter="今夜选本　·　悬疑" place="关外驿道"/>
        <span className="rp-bottom"><span>山门落雪，灯影先行。</span><b>翻开剧本 <CaretRight/></b></span>
    </button>;
    const lobby=<>
        {poster}
        <div className="rp-section"><h2>挑个玩法</h2><button onClick={()=>startDraft()}><PencilSimple weight="bold"/>自写剧本</button></div>
        <div className="rp-modes">{kinds.map(k=><button key={k} data-kind={k} onClick={()=>browseKind(k)}><i>0{kinds.indexOf(k)+1}</i><b>{PLAY_KINDS[k].label}</b><CaretRight/></button>)}</div>
        {invites.length>0&&<button className="rp-letter" onClick={()=>go('post')}><EnvelopeSimple weight="duotone" size={22}/><b>{characters.find(c=>c.id===invites[0].charId)?.name} 送来了一封邀请函</b><CaretRight/></button>}
        {games.length?<><div className="rp-section"><h2>上次演到</h2><button onClick={()=>go('saves')}>全部存档 <CaretRight/></button></div>{saves}</>
          :<><div className="rp-section"><h2>第一次开场</h2><button onClick={()=>startDraft(STORIES.find(s=>s.id==='party-2'))}>轻松玩一局 <CaretRight/></button></div>
          <button className="rp-begin" data-kind="party" onClick={()=>startDraft(STORIES.find(s=>s.id==='party-2'))}><DiceFive size={28}/><span><b>禁止说喜欢</b><small>夸夸接力 · 约 10 分钟</small></span><CaretRight/></button></>}
        {apiIssue && <button className="rp-row rp-setup" onClick={()=>setSheet('settings')}><GearSix/>选择剧本馆的独立 API<CaretRight/></button>}
    </>;
    const shelf=<>
        <div className="rp-tags rp-genres">
            {(['all',...kinds] as const).map(k=><button key={k} aria-pressed={kind===k} onClick={()=>{setKind(k);if(scroll.current)scroll.current.scrollTop=0}}>
              {k==='all'?'全部':PLAY_KINDS[k].label}</button>)}
        </div>
        <div className="rp-section"><h2>{kind==='all'?'全部剧本':PLAY_KINDS[kind].subtitle}</h2><button onClick={()=>startDraft()}><Plus/>自写剧本</button></div>
        <div className="rp-catalog">{STORIES.filter(s=>kind==='all'||s.kind===kind).map(s=><button className="rp-ticket" key={s.id} data-kind={s.kind} onClick={()=>startDraft(s)}>
            <span className="rp-stub"><Cover scene={storyScene(s)} title="" chapter=""/><small>{PLAY_KINDS[s.kind].label}</small></span>
            <span className="rp-ticket-main"><b>{s.title}</b><span>{s.hook}</span>
            <small><Users/>{s.kind==='romance'?'2':s.kind==='murder'?'3+':'2+'} 人<Clock/>约 {s.minutes} 分钟</small></span><CaretRight weight="bold"/></button>)}</div>
    </>;
    const post=<>
        <div className="rp-section"><h2>等你回信</h2><span>{invites.length} 封</span></div>
        <div className="rp-mail">{invites.length?invites.map(m=><TrpgCard key={m.id} message={m} charName={characters.find(c=>c.id===m.charId)?.name||'队友'} onAnswer={onAnswer}/>)
          :<div className="rp-empty"><Usher/><b>信箱里还没有新邀请</b></div>}</div>
        <div className="rp-section"><h2>允许 TA 主动邀请</h2></div>
        <p>开启后，TA 在私聊或发主动消息时，兴致来了就能约你玩。选「改天再玩」，这三天 TA 就先不约了。</p>
        <section className="rp-box">{companionList(true)}</section>
    </>;
    const savePage=<><div className="rp-section"><h2>未完待续</h2><span>共 {games.length} 本</span></div>
      {games.length?saves:<div className="rp-empty"><Usher/><b>你的第一幕还没开场</b><button className="rp-primary" onClick={()=>browseKind('all')}>去挑一本</button></div>}
      {games.length>limit && <button className="rp-soft" onClick={()=>setLimit(n=>n+6)}>再看一些</button>}</>;
    const create=<>
        <button className="rp-stage" onClick={editCover}>
           <Cover scene={draftScene} token={draftCover} title={newTitle||'未命名剧本'} chapter={draftKind?PLAY_KINDS[draftKind].label:'自由冒险'} place={sceneName(draftScene)}/>
           <span className="rp-bottom"><span>{story?'约 '+story.minutes+' 分钟':'自写剧本'}</span><b><ImageSquare/>剧本封面</b></span>
        </button>
        <div className="rp-section"><h2>和谁一起玩</h2><span>{draftKind==='romance'?'只选 1 位':draftKind==='murder'?'至少选 2 位':'可选多位'}</span></div>
        <section className="rp-box">
          {companionList(false)}
          {chosen.length>0 && <p className="rp-accent">已邀请 {chosen.map(c=>c.name).join('、')}</p>}
        </section>
        <div className="rp-section"><h2>剧本设定</h2><button onClick={()=>{setError('');setSheet('world')}}><Sparkle weight="fill"/>AI 写世界观</button></div>
        <section className="rp-box">
          <label className="rp-label">剧本标题<input className="rp-field" placeholder="给故事起个名字" value={newTitle} onChange={e=>setNewTitle(e.target.value)}/></label>
          <label className="rp-label">世界观设定<textarea className="rp-field" placeholder="故事发生在哪里？也可以点上方让 AI 来写。" rows={story?5:4} value={newWorld} onChange={e=>setNewWorld(e.target.value)}/></label>
          {previousWorld&&<button className="rp-accent" onClick={()=>{setNewWorld(previousWorld);setDrawnStyle(previousStyle);setPreviousWorld('')}}>撤回改写</button>}
          <label className="rp-row">玩法<select value={draftKind||''} onChange={e=>changeKind((e.target.value||undefined) as PlayKind|undefined)}>
            <option value="">自由冒险</option>{kinds.map(k=><option key={k} value={k}>{PLAY_KINDS[k].label}</option>)}</select></label>
          <SceneSelector value={artOverride} auto={autoScene} onChange={setArtOverride}/>
          <button className="rp-row" onClick={editCover}>{draftCover?'更换剧本封面':'画一张封面'}<CaretRight/></button>
        </section>
        <section className="rp-box">
          <button className="rp-row" role="switch" aria-checked={!newDiceDisabled} onClick={()=>setNewDiceDisabled(!newDiceDisabled)}>骰子判定 (D20)<i className="rp-toggle"/></button>
          {newDiceDisabled?<p>合理行动默认成功，按你的节奏推进。</p>:<Attributes scene={draftScene} points={points} change={setPoints}/>}

          <div className="rp-tags">{(['auto','manual'] as const).map(m=><button key={m} aria-pressed={m===newArchiveMode} onClick={()=>setNewArchiveMode(m)}>{m==='auto'?'自动归档':'手动归档'}</button>)}</div>
          <p>满 20 条整理前情。{newArchiveMode==='auto'?'同步到队友的记忆和私聊。':'留在本局，手动归档时才同步给队友。'}</p>
          <button className="rp-row" onClick={()=>setSheet('settings')}>独立 API 与写作预设<CaretRight/></button>
        </section>
    </>;
    const blocked=partyIssue||(!newTitle.trim()?'请填写剧本标题':!newWorld.trim()?'请先写一段世界观':'');
    const game=activeGame;
    const stage=game && <>
        {expanded&&<button className="rp-scene" onClick={()=>setExpanded(false)} aria-label="收起场景">
            <Cover scene={currentScene} token={game.coverToken} title={game.title}
              chapter={(game.playKind?PLAY_KINDS[game.playKind].label:'自由冒险')+'　·　第 '+(game.logs.filter(l=>l.role==='player').length+1)+' 幕'} place={game.status.location}/>
        </button>}
        <div className="rp-stats">
            <span><Heart/>生命 <b>{game.status.health}</b></span>
            <button aria-label="锁定理智" aria-pressed={!!game.sanityLocked} disabled={busy} onClick={()=>runTask('保存中…',()=>save({...game,sanityLocked:!game.sanityLocked}))}>
              {game.sanityLocked?<LockSimple weight="fill"/>:<Moon/>}理智 <b>{game.status.sanity}</b></button>
            <span><Coins/>金币 <b>{game.status.gold}</b></span>
        </div>
        <div className="rp-scroll rp-story" ref={scroll} key={game.id}>
            <Recaps activeGame={game}/>
            {game.logs.map((l,i)=>{
                if(l.archived)return null;
                const member=activePlayers.find(p=>p.name===l.speakerName);
                const selected=selectedLogIds.has(l.id);
                return <div key={l.id} className={'rp-log rp-'+l.role+(selected?' rp-selected':'')}
                    onPointerDown={()=>startLogPress(l.id)} onPointerUp={cancelLogPress} onPointerCancel={cancelLogPress} onPointerLeave={cancelLogPress}
                    onContextMenu={e=>e.preventDefault()} onClick={()=>{if(selectMode && !suppressLogClick.current)toggleSelectLog(l.id);suppressLogClick.current=false}}>
                    <div className="rp-byline">
                        {selectMode&&<span>{selected?'✓':'○'}</span>}
                        {l.role==='gm'?<><Sparkle weight="fill"/>{i===0?'序章':'旁白'}</>:<>
                            {(l.role==='player'||member)&&<Portrait person={l.role==='player'?userProfile:member!}/>}{l.speakerName||'场记'}</>}
                        {l.diceRoll&&<small>{formatRoll(l.diceRoll)}</small>}
                        {!selectMode&&<button aria-label="回退到此处" onClick={()=>{setRewind(i);setSheet('rewind')}}><ArrowsClockwise/></button>}
                    </div>
                    <GameMarkdown content={l.content} customStyle={uiSettings} theme={theme}/>
                </div>;
            })}
            {working&&<p role="status">{working}</p>}
        </div>
        {!sheet&&alertLine}
        <footer className="rp-compose">
          {selectMode?<div className="rp-row"><button onClick={exitSelectMode}>取消</button>
            <button className="rp-primary" disabled={!selectedLogIds.size||busy||!activePlayers.length} onClick={handleForwardToChat}>转发 {selectedLogIds.size} 条给所有队友</button></div>:<>
          {!busy&&<div className="rp-actions">
            {!showTools&&!!game.suggestedActions?.length&&<ActionCards game={game} selected={choice} onPick={(label,slot,index)=>{
                const clear=choice===index;
                setUserInput(clear?'':label);setChoice(clear?undefined:index);
                setAttribute(clear?undefined:slot);
            }}/>}
            {showTools&&<div className="rp-tags">
                {['调查','交涉','潜行','攻击','逃跑'].map(s=><button key={s} onClick={()=>{setUserInput(s);setAttribute(undefined);setChoice(undefined);setShowTools(false)}}>{s}</button>)}
                <button onClick={()=>{setSelectMode(true);setShowTools(false)}}>转发片段</button>
            </div>}
            {!game.diceDisabled&&<label className="rp-check">
               <DiceFive/>D20
               <select aria-label="本次行动属性" value={attribute??''} onChange={e=>{
                 setAttribute(e.target.value===''?undefined:Number(e.target.value));setChoice(undefined);
               }}>
                <option value="">自由行动 · 无加值</option>
                {attributeNames(currentScene).map((name,i)=><option key={name} value={i}>{name} +{attributePoints(game.attributes)[i]}</option>)}
               </select>
            </label>}
          </div>}
          <div className="rp-line">
            <button aria-label="更多行动" onClick={()=>setShowTools(v=>!v)}><DiceFive size={24} weight="duotone"/></button>
            <button aria-label="重新推演" disabled={busy||!replayPoint(game)} onClick={()=>act('',true)}><ArrowsClockwise size={20}/></button>
            <textarea className="rp-field" value={userInput} rows={userInput.length>14?2:1} disabled={busy} onChange={e=>{
                setUserInput(e.target.value);if(!e.target.value.trim()){setChoice(undefined);setAttribute(undefined)}
            }} placeholder="你打算做什么…"/>
            <button aria-label="发送行动" className="rp-send" disabled={busy||!userInput.trim()} onClick={()=>act(userInput)}><ArrowUp size={21} weight="bold"/></button>
          </div></>}
        </footer>
    </>;
    return <div className="rp-app" data-theme={view==='play'?currentScene:undefined}>
        <header className="rp-head">
            <button className="rp-icon" disabled={busy} aria-label="返回" onClick={()=>{if(!back())closeApp()}}><CaretLeft weight="bold"/></button>
            {view==='play'&&game?<div className="rp-crew">
                <button className="rp-run" aria-label={expanded?'收起封面':'展开封面'} onClick={()=>setExpanded(!expanded)}>
                  <span className="rp-faces"><Portrait person={userProfile}/>{activePlayers.slice(0,2).map(p=><Portrait person={p} key={p.id}/>)}</span>
                  <span>{expanded?'我与'+(activePlayers.map(c=>c.name).join('、')||'同行者'):game.title}
                  {!expanded&&<small>{game.status.location}</small>}</span>
                </button>
                <button className="rp-icon" aria-label="同行与行囊" disabled={busy} onClick={()=>setSheet('crew')}><Backpack/></button>
            </div>:<div><h1>{view==='create'?story?'开场准备':'自写剧本':TAB_INFO[tab][0]}</h1></div>}
            <button className="rp-icon" disabled={busy} aria-label={view==='play'?'场内设置':'剧本馆设置'} onClick={()=>setSheet(view==='play'?'menu':'settings')}>
                {view==='play'?<DotsThree weight="bold"/>:<GearSix/>}
            </button>
        </header>
        {view==='play'?stage:<>
            <div key={view+tab} ref={scroll} className="rp-scroll">{view==='create'?create:tab==='lobby'?lobby:tab==='post'?post:tab==='saves'?savePage:shelf}</div>
            {!sheet&&alertLine}
            {view==='create'?<footer className="rp-foot">
              <button className="rp-primary" disabled={busy||!!blocked} onClick={startGame}><Ticket weight="fill"/>
                {working||blocked||(apiIssue?'先选择独立 API':'开始冒险')}</button>
            </footer>:<nav className="rp-nav">
                {Object.entries(TAB_INFO).map(([key,[label,Icon]])=><button key={key} aria-pressed={tab===key} onClick={()=>key==='shelf'?browseKind('all'):go(key as Tab)}>
                   <span><Icon weight={tab===key?'fill':'regular'}/>{key==='post'&&!!invites.length&&<i/>}</span>{label}</button>)}
            </nav>}
        </>}
        {(sheet||deleteConfirmId)&&<PaperSheet title={cardTitle} close={back} locked={busy}>{content}{alertLine}</PaperSheet>}
    </div>;
}

function PaperSheet({title,close,locked,children}:{title:string;close:()=>void;locked:boolean;children:React.ReactNode}) {
    const ref=useRef<HTMLDialogElement>(null);
    const body=useRef<HTMLDivElement>(null);
    useEffect(()=>{
        const dialog=ref.current!;
        dialog.showModal();
        const cleanup=fitEditorViewport(dialog,body.current!,'rp');
        return ()=>{cleanup();dialog.close()};
    },[]);
    return <dialog ref={ref} className="rp-paper" aria-label={title} onCancel={e=>{e.preventDefault();close()}}>
        <div className="rp-section"><h2>{title}</h2><button className="rp-icon" aria-label="关闭" disabled={locked} onClick={close}><X/></button></div>
        <div className="rp-scroll" ref={body}>{children}</div>
    </dialog>;
}
