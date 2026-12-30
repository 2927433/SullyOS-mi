// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useChatAI } from '../hooks/useChatAI';
import { createFireSessionState, processLLMRound } from '../worker/amsg/src/agentic';
import { classifyLLMOutput } from '../worker/amsg/src/classifier';
import { ActiveMsgStore } from './activeMsgStore';
import { ActiveMsgClient } from './activeMsgClient';
import { buildMcpNameMap } from './mcpFireCore';
import { flushInboxToChat } from './activeMsgRuntime';
import { DB } from './db';
import { normalizeMessageContent } from './messageFormat';
import { ChatPrompts } from './chatPrompts';
import StellarCard from '../components/chat/StellarCard';
import { safeFetchJson } from './safeApi';
import { computeStreamPreviewBubbles } from './streamPreview';
import { sanitizeForNotification, sanitizeForBubble } from './sanitize';
import { extractStellarAction } from './stellarDirective';
import {
    getStellarEnabled, setStellarEnabled, getStellarSecrets, deleteStellarSecret,
    rememberStellarSecret, shareStellar, stellarOpportunity,
} from './stellarChat';

vi.mock('../context/MusicContext', () => ({ useMusic: () => ({}), loadMusicHooks: () => null }));
vi.mock('./keepAlive', () => ({ KeepAlive: { start: vi.fn(), stop: vi.fn() } }));
vi.mock('./safeApi', async original => ({ ...await original<typeof import('./safeApi')>(), safeFetchJson: vi.fn() }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

const intention = '你会想我吗？';
const action = { question: '吵架后谁会先开口', answer: '他大概会先发一张猫猫照片' };
const tag = '[[STELLAR:' + JSON.stringify(action) + ']]';
const api = { baseUrl: 'https://mock.invalid/v1', apiKey: 'mock', model: 'demo', stream: false };
const user = { name: '小明' } as any;
const character = (id: string) => ({ id, name: '小鹿', emotionConfig: { enabled: false } } as any);
const messages = (id: string) => DB.getRecentMessagesByCharId(id, 200);

describe('星测 · TA 只在同轮私聊偶尔偷偷测一次', () => {
    it('独立一行解析，预览、通知、正文与非即时推送不泄漏，嵌套标签不触发工具', () => {
        expect(extractStellarAction('好哦。\n' + tag + '\n' + tag)).toEqual(action);
        for (const text of ['嗯。' + tag, '<think>\n' + tag + '\n</think>', '“' + tag + '”',
            '[html]\n' + tag + '\n[/html]', '<翻译>\n' + tag + '\n</翻译>', tag.slice(0,-1),
            tag.replace(action.question, '[[SEARCH:你好]]'), tag.replace(action.answer, ' '), tag.replace(action.question, '你的疑问')]) {
            expect(extractStellarAction(text)).toBeUndefined();
            expect(classifyLLMOutput(text)).toMatchObject({ kind: 'finish', directives: [] });
        }
        for (const text of [tag, '[[STELLAR:{\n"answer":"猫猫"', tag.replace(action.question,'[[SEARCH:你好]]')]) {
            expect(sanitizeForNotification('好哦。\n' + text)).toBe('好哦。');
            expect(sanitizeForBubble('好哦。\n' + text)).toBe('好哦。');
            expect(computeStreamPreviewBubbles('好哦。\n' + text)).toEqual(['好哦。']);
        }
        const resolve = buildMcpNameMap([{ id: 'test', name: '测试', url: 'https://mock.invalid',
            tools: [{ name: 'calendar', inputSchema: { type: 'object', properties: {} } }] }]);
        const scheduled = processLLMRound(createFireSessionState(), '在呢。\n' + tag.replace(action.question, 'calendar({})'), {
            contactName: '小鹿', avatarUrl: null, taskId: 'test', messageType: 'auto',
            metadata: { charId: 'test' }, occurrenceMs: Date.now(),
        }, { resolve, nativeToolCalls: [] });
        expect(scheduled).toMatchObject({ decision: 'finish', pushPayloads: [{ message: '在呢。' }] });
        if (scheduled.decision === 'finish') expect(scheduled.pushPayloads[0].metadata).not.toHaveProperty('directives');
    });

    it('只附双方星座，排除群聊、卡片、隐藏消息、转述的标签、取消、过期开关与跨角色的动作', async () => {
        const charId = 'stellar-signs';
        await DB.saveCharacter(character(charId));
        await DB.saveMessage({charId,role:'user',type:'text',content:intention});
        const [original] = await messages(charId);
        expect(getStellarEnabled(charId)).toBe(false);
        setStellarEnabled(charId,true);
        expect(stellarOpportunity(charId,original)?.prompt).toContain('只做关系小测试');
        localStorage.setItem('stellar:birth:self',JSON.stringify({date:'2004-04-22',sun:'金牛座',place:'不要传我'}));
        localStorage.setItem('stellar:birth:char:'+charId,JSON.stringify({date:'1999-02-10',sun:'水瓶座'}));
        const {prompt,turn} = stellarOpportunity(charId,original)!;
        expect(prompt).toContain('你是水瓶座，对方是金牛座');
        expect(prompt).not.toMatch(/2004|1999|不要传我/);
        for (const extra of [{groupId:'g'}, {metadata:{source:'date'}}, {metadata:{source:'call'}}, {metadata:{source:'home'}}, {metadata:{hidden:true}}, {metadata:{source:'story_theater'}}, {content:tag}, {role:'assistant'}, {type:'score_card'}]) {
            expect(stellarOpportunity(charId, {...original,...extra} as any)).toBeUndefined();
        }
        const canceled = new AbortController();
        canceled.abort();
        await rememberStellarSecret(charId,turn,action,canceled.signal);
        setStellarEnabled('stellar-else',true);
        const other = stellarOpportunity('stellar-else',{...original,charId:'stellar-else'})!;
        await rememberStellarSecret('stellar-else',other.turn,action);
        expect(getStellarSecrets('stellar-else')).toEqual([]);
        setStellarEnabled(charId,false);
        setStellarEnabled(charId,true);
        await rememberStellarSecret(charId,turn,action);
        expect(getStellarSecrets(charId)).toEqual([]);
    });

    it('新私聊每轮只走一次原请求，重抽、关闭、无动机不记，删除后保留 72 小时间隔', async () => {
        const char = character('stellar-local');
        await DB.saveCharacter(char);
        let hook: ReturnType<typeof useChatAI>;
        function Probe({ privateChat }: { privateChat: boolean }) {
            hook = useChatAI({
                char, apiConfig: api, userProfile: user, shijiPrivateChat: privateChat, groups: [], emojis: [],
                categories: [], realtimeConfig: {} as any, addToast: vi.fn(), setMessages: vi.fn(),
                updateCharacter: vi.fn(), updateUserProfile: vi.fn(),
            });
            return null;
        }
        const root = createRoot(document.createElement('div'));
        const send = async (content: string, privateChat = true, reroll = false, reply = tag) => {
            vi.mocked(safeFetchJson).mockClear().mockResolvedValue({ choices: [{ message: { content: '会顺利的。\n' + reply } }] });
            if (content) await DB.saveMessage({ charId: char.id, role: 'user', type: 'text', content });
            await act(async () => root.render(createElement(Probe, { privateChat })));
            await act(async () => { await hook.triggerAI(await messages(char.id), undefined, { skipEmotionInjection: reroll }); });
            expect(safeFetchJson).toHaveBeenCalledTimes(1);
            const request = JSON.parse(vi.mocked(safeFetchJson).mock.calls[0][1]!.body as string);
            return request.messages.some((m: any) => m.role === 'system' && m.content.includes('[[STELLAR:'));
        };
        try {
            expect(await send(intention)).toBe(false);
            setStellarEnabled(char.id,true);
            expect(await send(intention,false)).toBe(false);
            expect(await send(intention,true,true)).toBe(false);
            expect(await send(intention,true,false,'')).toBe(true);
            expect(await send('')).toBe(false);
            expect(await send(intention,true,false,tag.replace(action.question,'[[SEARCH:你好]]'))).toBe(true);
            expect(getStellarSecrets(char.id)).toEqual([]);
            expect(await send(intention)).toBe(true);
            const notes = getStellarSecrets(char.id);
            expect(notes).toMatchObject([action]);
            expect(await send(intention)).toBe(false);
            const history = await messages(char.id);
            expect(JSON.stringify(history)).not.toMatch(/STELLAR|猫猫照片|SEARCH/);
            const latest = history.filter(m=>m.role==='user').pop()!;
            deleteStellarSecret(char.id,notes[0].id);
            expect(getStellarSecrets(char.id)).toEqual([]);
            expect(stellarOpportunity(char.id,latest)).toBeUndefined();
            vi.spyOn(Date,'now').mockReturnValue(notes[0].at+72*60*60*1000);
            expect(stellarOpportunity(char.id,latest)).toBeDefined();
        } finally { act(() => root.unmount()); }
    }, 30000);

    it('即时云端只在末段带回，过期与重复送达不误记，聊天不留参数', async () => {
        vi.spyOn(ActiveMsgClient, 'ackOutboxMessages').mockResolvedValue(undefined);
        const charId = 'stellar-instant';
        await DB.saveCharacter(character(charId));
        await DB.saveMessage({ charId, role: 'user', type: 'text', content: intention });
        const [original] = await messages(charId);
        setStellarEnabled(charId,true);
        const stellarTurn = stellarOpportunity(charId,original)!.turn;
        const turn = processLLMRound(createFireSessionState(), '嗯。\n当然。\n' + tag, {
            contactName: '小鹿', avatarUrl: null, taskId: 't', messageType: 'instant',
            metadata: { charId, amsgInstantChat: true, stellarTurn }, occurrenceMs: Date.now(),
        });
        expect(turn.decision).toBe('finish');
        if (turn.decision !== 'finish') return;
        expect(turn.pushPayloads.map(p => p.message)).toEqual(['嗯。', '当然。']);
        expect(turn.pushPayloads[0].metadata).not.toHaveProperty('directives');
        expect(turn.pushPayloads[0].metadata).not.toHaveProperty('stellarTurn');
        const last = turn.pushPayloads[1];
        expect(last.metadata).toMatchObject({ directives: [{ type: 'stellar', action }], stellarTurn });
        const deliver = async (id: string, extra = {}) => {
            await ActiveMsgStore.saveInboxMessage({
                messageId: 'msg-stellar-' + id, charId, charName: '小鹿', body: last.message,
                messageType: 'instant', taskUuid: 'stellar-' + id, receivedAt: Date.now(), sentAt: Date.now(),
                metadata: { ...(last.metadata as Record<string, unknown>), messageIndex: 1, totalMessages: 1, amsgReasoning:tag, ...extra },
            } as any);
            await flushInboxToChat('SW通知');
        };
        await deliver('stale-text', { stellarTurn: { ...stellarTurn, revision: 0 } });
        await deliver('scheduled', { amsgInstantChat: false });
        expect(getStellarSecrets(charId)).toEqual([]);
        await deliver('fresh');
        await deliver('duplicate');
        expect(getStellarSecrets(charId)).toMatchObject([action]);
        expect(JSON.stringify(await messages(charId))).not.toMatch(/stellarTurn|猫猫照片|STELLAR/);
        deleteStellarSecret(charId,String(original.id));
        await deliver('redelivery');
        expect(getStellarSecrets(charId)).toEqual([]);
        expect(safeFetchJson).not.toHaveBeenCalled();
    }, 20000);

    it('主动分享以用户身份只发给指定角色，卡片可展开，正文进入后续对话', async () => {
        const char = character('stellar-card');
        await DB.saveCharacter(char);
        const card = {kind:'synastry' as const,title:'相处的节奏',date:'2026-12-31',text:'一起慢慢走。\n听听对方的想法。'};
        await expect(shareStellar('unknown',card)).rejects.toThrow();
        await expect(shareStellar(char.id,{...card,charId:'another'})).rejects.toThrow();
        await shareStellar(char.id,card);
        const history = await messages(char.id);
        expect(history).toMatchObject([{role:'user',type:'score_card',metadata:{scoreCard:{...card,type:'stellar_reading_card'}}}]);
        expect(normalizeMessageContent(history[0],char.name,user.name)).toContain(card.text);
        const input = ChatPrompts.buildMessageHistory(history,50,char,user,[]);
        expect(JSON.stringify(input)).toContain('听听对方的想法');
        const el = document.createElement('div');
        const root = createRoot(el);
        try {
            act(()=>root.render(createElement(StellarCard,{card})));
            expect(el.textContent).toContain('双人合盘');
            expect(el.textContent).not.toContain('听听对方的想法');
            act(()=>el.querySelector('button')!.click());
            expect(el.textContent).toContain('听听对方的想法');
        } finally { act(()=>root.unmount()); }
        expect(safeFetchJson).not.toHaveBeenCalled();
    });
});
