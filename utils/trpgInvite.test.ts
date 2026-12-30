// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useChatAI } from '../hooks/useChatAI';
import { createFireSessionState, processLLMRound } from '../worker/amsg/src/agentic';
import { ActiveMsgClient, buildFirePack } from './activeMsgClient';
import { flushInboxToChat } from './activeMsgRuntime';
import { ActiveMsgStore } from './activeMsgStore';
import { DB } from './db';
import { safeFetchJson } from './safeApi';
import { computeStreamPreviewBubbles } from './streamPreview';
import { normalizeMessageContent } from './messageFormat';
import { STORIES } from './trpgStories';
import TrpgCard from '../components/chat/TrpgCard';
import {
    answerTrpgInvite, buildTrpgInvitePrompt, consumeTrpgLaunch, deliverTrpgInvitation, getInviteEnabled,
    getPendingTrpgInvites, setInviteEnabled, takeTrpgTicket,
} from './trpgInvite';

vi.mock('../context/MusicContext', () => ({ useMusic: () => ({}), loadMusicHooks: () => null }));
vi.mock('./keepAlive', () => ({ KeepAlive: { start: vi.fn(), stop: vi.fn() } }));
vi.mock('./safeApi', async original => ({ ...await original<typeof import('./safeApi')>(), safeFetchJson: vi.fn() }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    consumeTrpgLaunch();
});

const user = { name: '小梨' } as any;
const story = STORIES.find(s => s.id === 'mystery-1')!;
const ticket = '🎟️《' + story.title + '》';
const api = { baseUrl: 'https://mock.invalid/v1', apiKey: 'mock', model: 'demo', stream: false };
const character = (id: string) => ({ id, name: '阿森', emotionConfig: { enabled: false } } as any);
const read = (charId: string) => DB.getRecentMessagesByCharId(charId, 200);
const send = (charId: string) => deliverTrpgInvitation(charId, story, DB.saveMessage);

describe('剧本馆 · 邀请函', () => {
    it('只接收完整、在书架上的独立票根，流式隐藏半截和完整的票根', () => {
        const text = '来猜猜看？';
        expect(takeTrpgTicket(text + '\n' + ticket + '\n🎫《地铁没有终点》')).toEqual({ text, story });
        expect(takeTrpgTicket(text + '\r\n🎟 《第十三层》')).toEqual({ text, story });
        for (const content of ['《第十三层》', '“' + ticket + '”', '🎟️《不在书架》', ticket.slice(0, -1), '听说' + ticket]) {
            expect(takeTrpgTicket(content)).toEqual({ text: content });
        }
        for (const end of [ticket.slice(0, -2), ticket, ticket + '\n']) {
            expect(computeStreamPreviewBubbles(text + '\n' + end)).toEqual([text]);
        }
    });

    it('独立开关、单张在途、并发限制、改天再玩静默三天、停用与删除确认', async () => {
        const now = Date.now();
        const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
        const a = 'trpg-quiet-a', b = 'trpg-quiet-b';
        expect(getInviteEnabled(a)).toBe(false);
        setInviteEnabled(a, true);
        expect(await send(b)).toBe(false);
        expect(buildTrpgInvitePrompt(b)).toEqual('');
        expect((await Promise.all([send(a), send(a)])).filter(Boolean)).toHaveLength(1);
        const [inv] = await getPendingTrpgInvites([b, a, a]);
        expect(inv.charId).toBe(a);
        expect(await getPendingTrpgInvites([b])).toEqual([]);
        expect(buildTrpgInvitePrompt(a)).toEqual('');
        expect(await answerTrpgInvite({ ...inv, charId: b }, 'accepted')).toBe(false);
        setInviteEnabled(a, false);
        expect(await getPendingTrpgInvites([a])).toEqual([]);
        expect(await answerTrpgInvite(inv, 'accepted')).toBe(false);
        setInviteEnabled(a, true);
        expect(await answerTrpgInvite(inv, 'later')).toBe(true);
        expect(await answerTrpgInvite(inv, 'accepted')).toBe(false);
        expect(consumeTrpgLaunch()).toBeNull();
        expect(normalizeMessageContent((await read(a))[0], '阿森', '小梨')).toContain('改天再玩');
        clock.mockReturnValue(now + 2 * 86400000);
        expect(await send(a)).toBe(false);
        clock.mockReturnValue(now + 3 * 86400000);
        expect(await send(a)).toBe(true);
        const [newInvite] = await getPendingTrpgInvites([a]);
        expect(newInvite.id).not.toBe(inv.id);
        await DB.deleteMessage(newInvite.id);
        expect(await getPendingTrpgInvites([a])).toEqual([]);
        expect(await answerTrpgInvite(newInvite, 'accepted')).toBe(false);
        expect(await send(a)).toBe(false);
        expect(safeFetchJson).not.toHaveBeenCalled();
    });

    it('索引空间不足不重发已保存的聊天，未答复满七天自动失效', async () => {
        const id = 'trpg-index';
        setInviteEnabled(id, true);
        const storage = Storage.prototype.setItem;
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k, value) {
            if (k === 'sully:trpg-ticket:' + id) throw new DOMException('full', 'QuotaExceededError');
            storage.call(this, k, value);
        });
        const now = Date.now();
        const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
        expect(await send(id)).toBe(true);
        expect(await send(id)).toBe(false);
        const [inv] = await getPendingTrpgInvites([id]);
        expect(inv.charId).toBe(id);
        clock.mockReturnValue(now + 7 * 86400000);
        expect(await getPendingTrpgInvites([id])).toEqual([]);
        expect(await answerTrpgInvite(inv, 'accepted')).toBe(false);
        expect(await send(id)).toBe(true);
        expect((await read(id))).toHaveLength(2);
    });

    it('聊天与剧本馆共用一张卡，同意只交接一次角色和剧本，不自动开局或调用模型', async () => {
        const id = 'trpg-accept';
        setInviteEnabled(id, true);
        await send(id);
        const [message] = await getPendingTrpgInvites([id]);
        const rootEl = document.createElement('div');
        const root = createRoot(rootEl);
        const onAnswer = vi.fn();
        act(() => root.render(createElement(TrpgCard, { message, charName: '阿森', onAnswer })));
        expect(rootEl.textContent).toContain('第十三层');
        const buttons = rootEl.querySelectorAll('button');
        expect(buttons[1].textContent).toEqual('接受邀请');
        buttons[1].click();
        expect(onAnswer).toHaveBeenCalledWith(message, 'accepted');
        const launch = vi.fn();
        window.addEventListener('trpg-launch', launch);
        expect((await Promise.all([answerTrpgInvite(message, 'accepted'), answerTrpgInvite(message, 'accepted')])).filter(Boolean)).toHaveLength(1);
        window.removeEventListener('trpg-launch', launch);
        expect(launch).toHaveBeenCalledTimes(1);
        expect(consumeTrpgLaunch()).toEqual({ charId: id, storyId: story.id });
        expect(consumeTrpgLaunch()).toBeNull();
        expect(await getPendingTrpgInvites([id])).toEqual([]);
        expect(await send(id)).toBe(false);
        const [updated] = await read(id);
        expect(normalizeMessageContent(updated, '阿森', '小梨')).toContain('已接受');
        act(() => root.render(createElement(TrpgCard, { message: updated, charName: '阿森', onAnswer })));
        expect(rootEl.textContent).toContain('已接受邀请');
        expect(rootEl.querySelectorAll('button')).toHaveLength(0);
        act(() => root.unmount());
        expect(safeFetchJson).not.toHaveBeenCalled();
    });

    it('私聊一轮请求带回角色自主邀请，不影响双语、不额外调模型，忽略小屋/重试/关闭状态', async () => {
        const char = character('trpg-test-chat');
        await DB.saveCharacter(char);
        let hook: ReturnType<typeof useChatAI>;
        function Probe({ privateChat }: { privateChat: boolean }) {
            hook = useChatAI({
                char, apiConfig: api, userProfile: user, shijiPrivateChat: privateChat, groups: [], emojis: [], categories: [],
                realtimeConfig: {} as any, addToast: vi.fn(), setMessages: vi.fn(), updateCharacter: vi.fn(), updateUserProfile: vi.fn(),
            });
            return null;
        }
        const root = createRoot(document.createElement('div'));
        const turn = async (reply: string, privateChat = true, reroll = false) => {
            vi.mocked(safeFetchJson).mockClear().mockResolvedValue({ choices: [{ message: { content: reply } }] });
            await DB.saveMessage({ charId: char.id, role: 'user', type: 'text', content: '周末啦，今晚有空。' });
            await act(async () => root.render(createElement(Probe, { privateChat })));
            await act(async () => { await hook.triggerAI(await read(char.id), undefined, { skipEmotionInjection: reroll }); });
            expect(safeFetchJson).toHaveBeenCalledTimes(1);
            const req = JSON.parse(vi.mocked(safeFetchJson).mock.calls[0][1]!.body as string);
            return req.messages.some((m: any) => m.role === 'system' && m.content.includes('🎟️《剧名》'));
        };
        try {
            expect(await turn('晚上好')).toBe(false);
            setInviteEnabled(char.id, true);
            expect(await turn('晚上好', false)).toBe(false);
            expect(await turn('晚上好', true, true)).toBe(false);
            expect(await turn('<think>\n' + ticket + '\n</think>我们聊聊？')).toBe(true);
            expect(await getPendingTrpgInvites([char.id])).toEqual([]);
            expect(await turn('<翻译><原文>Join me?</原文><译文>一起来吗？</译文></翻译>\n' + ticket)).toBe(true);
            const history = await read(char.id);
            expect(history.at(-2)?.content).toContain('一起来吗？');
            expect(history.at(-1)).toMatchObject({ type: 'trpg_card', charId: char.id, metadata: { status: 'pending', trpgInvite: { storyId: story.id } } });
            expect(history.some(m => m.content.includes('🎟'))).toBe(false);
            expect(await turn('今晚见')).toBe(false);
        } finally { act(() => root.unmount()); }
    }, 30000);

    it('主动消息和即时消息沿用原有云端请求与收件箱，不用新增 Worker，停用后不再落邀请', async () => {
        vi.spyOn(ActiveMsgClient, 'ackOutboxMessages').mockResolvedValue(undefined);
        for (const type of ['instant', 'auto'] as const) {
            const charId = 'trpg-' + type;
            const char = character(charId);
            await DB.saveCharacter(char);
            setInviteEnabled(charId, true);
            const pack = await buildFirePack(char, user, [], undefined, { all: [], categories: [] });
            expect(pack.template).toContain('🎟️《剧名》');
            const turn = processLLMRound(createFireSessionState(), '试一局？\n' + ticket, {
                contactName: '阿森', avatarUrl: null, taskId: 'ticket', messageType: type,
                metadata: { charId, amsgInstantChat: type === 'instant' }, occurrenceMs: Date.now(),
            });
            expect(turn.decision).toBe('finish');
            if (turn.decision !== 'finish') return;
            const line = turn.pushPayloads.find(p => typeof p.message === 'string' && p.message.includes(ticket))!;
            const receive = async (suffix: string) => {
                await ActiveMsgStore.saveInboxMessage({
                    messageId: charId + suffix, charId, charName: '阿森', body: line.message, messageType: type,
                    taskUuid: charId + suffix, receivedAt: Date.now(), sentAt: Date.now(),
                    metadata: { ...(line.metadata as Record<string, unknown>), messageIndex: 1, totalMessages: 1 },
                } as any);
                await flushInboxToChat('SW通知');
            };
            setInviteEnabled(charId, false);
            await receive('-off');
            expect(await getPendingTrpgInvites([charId])).toEqual([]);
            setInviteEnabled(charId, true);
            await receive('-on');
            await receive('-duplicate');
            expect((await read(charId)).filter(m => m.type === 'trpg_card')).toHaveLength(1);
        }
        expect(safeFetchJson).not.toHaveBeenCalled();
    }, 20000);
});
