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
import { addLocalDays, getLocalDateKey } from './localDate';
import { safeFetchJson } from './safeApi';
import { computeStreamPreviewBubbles } from './streamPreview';
import { sanitizeForNotification, sanitizeForBubble } from './sanitize';
import { getPactNotes, setPactMode } from './timePact';
import { extractPactAction, pactRevision } from './timePactDirective';

vi.mock('../context/MusicContext', () => ({ useMusic: () => ({}), loadMusicHooks: () => null }));
vi.mock('./keepAlive', () => ({ KeepAlive: { start: vi.fn(), stop: vi.fn() } }));
vi.mock('./safeApi', async original => ({ ...await original<typeof import('./safeApi')>(), safeFetchJson: vi.fn() }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

const intention = '明天下午三点我要去面试';
const action = { title: '面试', date: addLocalDays(getLocalDateKey(), 1), time: '15:00' };
const tag = '[[PACT:' + JSON.stringify(action) + ']]';
const api = { baseUrl: 'https://mock.invalid/v1', apiKey: 'mock', model: 'demo', stream: false };
const user = { name: '小明' } as any;
const character = (id: string) => ({ id, name: '小鹿', emotionConfig: { enabled: false } } as any);
const messages = (id: string) => DB.getRecentMessagesByCharId(id, 200);

describe('时光契约同轮私聊代记', () => {
    it('只接收独立一行，预览、通知和正文都不露标签，内嵌指令不触发工具', () => {
        expect(extractPactAction('好啊。\n' + tag + '\n' + tag)).toEqual(action);
        for (const text of ['嗯。' + tag, '<think>\n' + tag + '\n</think>', '“' + tag + '”',
            '[html]\n' + tag + '\n[/html]', tag.slice(0, -1), tag.replace(action.date, '2025-02-29'),
            tag.replace('15:00', '25:00'), tag.replace('面试', '[[SEARCH:面试]]')]) {
            expect(extractPactAction(text)).toBeUndefined();
            expect(classifyLLMOutput(text)).toMatchObject({ kind: 'finish', directives: [] });
        }
        for (const text of [tag, '[[PACT:{\n"title":"面试"', tag.replace('面试', '[[SEARCH:面试]]')]) {
            expect(sanitizeForNotification('好啦\n' + text)).toBe('好啦');
            expect(sanitizeForBubble('好啦\n' + text)).toBe('好啦');
            expect(computeStreamPreviewBubbles('好啦\n' + text)).toEqual(['好啦']);
        }
        const resolve = buildMcpNameMap([{ id: 'test', name: '测试', url: 'https://mock.invalid',
            tools: [{ name: 'calendar', inputSchema: { type: 'object', properties: {} } }] }]);
        const scheduled = processLLMRound(createFireSessionState(), '在呢。\n' + tag.replace('面试', 'calendar({})'), {
            contactName: '小鹿', avatarUrl: null, taskId: 'test', messageType: 'auto',
            metadata: { charId: 'test' }, occurrenceMs: Date.now(),
        }, { resolve, nativeToolCalls: [] });
        expect(scheduled).toMatchObject({ decision: 'finish', pushPayloads: [{ message: '在呢。' }] });
        if (scheduled.decision === 'finish') expect(scheduled.pushPayloads[0].metadata).not.toHaveProperty('directives');
    });

    it('仅本人新私聊中的确定安排注入，独立开关、询问和直接记入都只用一次聊天请求', async () => {
        const char = character('pact-local-chat');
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
            return request.messages.some((m: any) => m.role === 'system' && m.content.includes('[[PACT:'));
        };
        try {
            setPactMode('someone-else', 'auto');
            expect(await send(intention)).toBe(false);
            setPactMode(char.id, 'ask');
            expect(await send(intention, false)).toBe(false);
            expect(await send(intention, true, true)).toBe(false);
            expect(await send('心情不错，想听点音乐。')).toBe(false);
            expect(await send('')).toBe(false);
            expect(await send(intention, true, false, tag.replace('面试', '[[SEARCH:面试]]'))).toBe(true);
            expect(await getPactNotes(char.id)).toEqual([]);
            expect(await send(intention)).toBe(true);
            expect(await getPactNotes(char.id)).toMatchObject([{ charId: char.id, ...action }]);
            expect((await DB.getAllTasks()).filter(t => t.supervisorId === char.id)).toHaveLength(0);
            setPactMode(char.id, 'auto');
            expect(await send(intention.replace('面试', '开会'), true, false, tag.replace('面试', '开会'))).toBe(true);
            expect((await DB.getAllTasks()).filter(t => t.supervisorId === char.id)).toMatchObject([
                { title: '开会', deadline: action.date, plannedTime: '15:00', kind: 'personal' },
            ]);
            expect((await messages(char.id)).every(m => !/PACT|SEARCH/.test(m.content))).toBe(true);
        } finally { act(() => root.unmount()); }
    }, 30000);

    it('即时云端仅末段带回动作，旧模式、旧原话、非即时、重复送达不误记，聊天不留代记参数', async () => {
        vi.spyOn(ActiveMsgClient, 'ackOutboxMessages').mockResolvedValue(undefined);
        const charId = 'pact-instant';
        await DB.saveCharacter(character(charId));
        await DB.saveMessage({ charId, role: 'user', type: 'text', content: intention });
        const [original] = await messages(charId);
        const pactTurn = { id: original.id, mode: 'ask', revision: pactRevision(original) };
        const turn = processLLMRound(createFireSessionState(), '嗯。\n会顺利的。\n' + tag, {
            contactName: '小鹿', avatarUrl: null, taskId: 't', messageType: 'instant',
            metadata: { charId, amsgInstantChat: true, pactTurn }, occurrenceMs: Date.now(),
        });
        expect(turn.decision).toBe('finish');
        if (turn.decision !== 'finish') return;
        expect(turn.pushPayloads.map(p => p.message)).toEqual(['嗯。', '会顺利的。']);
        expect(turn.pushPayloads[0].metadata).not.toHaveProperty('directives');
        expect(turn.pushPayloads[0].metadata).not.toHaveProperty('pactTurn');
        const last = turn.pushPayloads[1];
        expect(last.metadata).toMatchObject({ directives: [{ type: 'pact', action }], pactTurn });
        const deliver = async (id: string, extra = {}) => {
            await ActiveMsgStore.saveInboxMessage({
                messageId: 'msg-pact-' + id, charId, charName: '小鹿', body: last.message,
                messageType: 'instant', taskUuid: 'pact-' + id, receivedAt: Date.now(), sentAt: Date.now(),
                metadata: { ...(last.metadata as Record<string, unknown>), messageIndex: 1, totalMessages: 1, ...extra },
            } as any);
            await flushInboxToChat('SW通知');
        };
        setPactMode(charId, 'auto');
        await deliver('stale-mode');
        expect((await DB.getAllTasks()).filter(t => t.supervisorId === charId)).toHaveLength(0);
        setPactMode(charId, 'ask');
        await deliver('stale-text', { pactTurn: { ...pactTurn, revision: 0 } });
        await deliver('scheduled', { amsgInstantChat: false });
        expect(await getPactNotes(charId)).toEqual([]);
        await deliver('fresh');
        await deliver('duplicate');
        expect(await getPactNotes(charId)).toMatchObject([{ charId, ...action }]);
        expect((await messages(charId)).filter(m => m.role === 'assistant').every(m =>
            !m.metadata?.pactTurn && !m.metadata?.directives?.some((d: any) => d.type === 'pact'))).toBe(true);
        expect(safeFetchJson).not.toHaveBeenCalled();
    }, 20000);
});
