// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { CharacterProfile, Message, RealtimeConfig, UserProfile } from '../types';
import { useChatAI } from '../hooks/useChatAI';
import { createFireSessionState, processLLMRound } from '../worker/amsg/src/agentic';
import { ActiveMsgClient } from './activeMsgClient';
import { flushInboxToChat } from './activeMsgRuntime';
import { ActiveMsgStore } from './activeMsgStore';
import { DB } from './db';
import { safeFetchJson } from './safeApi';
import { setInviteEnabled } from './trpgInvite';
import {
    dismissGuideInvite, getGuideInvite, getGuideInviteEnabled, guideInviteOpportunity,
    isGuideInviteLine, rememberGuideInvite, setGuideInviteEnabled,
} from './guideInvite';

vi.mock('../context/MusicContext', () => ({ useMusic: () => ({}), loadMusicHooks: () => null }));
vi.mock('./keepAlive', () => ({ KeepAlive: { start: vi.fn(), stop: vi.fn() } }));
vi.mock('./safeApi', async original => ({ ...await original<typeof import('./safeApi')>(), safeFetchJson: vi.fn() }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.useRealTimers(); });

const user = { name: '小梨' } as UserProfile;
const api = { baseUrl: 'https://mock.invalid/v1', apiKey: 'mock', model: 'demo', stream: false };
const character = (id: string) => ({ id, name: '阿森', emotionConfig: { enabled: false } } as CharacterProfile);
const read = (charId: string) => DB.getRecentMessagesByCharId(charId, 200);
const line = '🎮 周末来一局《攻略本》吗？';
const source = async (charId: string): Promise<Message> => {
    const id = await DB.saveMessage({ charId, role: 'user', type: 'text', content: '周末啦。你了解我吗？' });
    return (await DB.getMessageById(id))!;
};

describe('攻略本 · 自主邀请', () => {
    it('只在本人可见的私聊、合适的话题出现，禁用、切换与编辑不会误收旧邀请', async () => {
        const id = 'guide-a';
        const msg = await source(id);
        expect(getGuideInviteEnabled(id)).toBe(false);
        expect(guideInviteOpportunity(id, msg, false)).toBeUndefined();
        setGuideInviteEnabled(id, true);
        setGuideInviteEnabled('guide-b', true);
        expect(guideInviteOpportunity('guide-b', msg, false)).toBeUndefined();
        for (const patch of [
            { groupId: 'g' }, { metadata: { hidden: true } }, { metadata: { source: 'home' } },
            { content: '我不想玩' }, { content: '想玩跑团' }, { type: 'image' as const },
        ]) {
            expect(guideInviteOpportunity(id, { ...msg, ...patch }, false)).toBeUndefined();
        }
        const first = guideInviteOpportunity(id, msg, false)!;
        await rememberGuideInvite('guide-b', first.turn);
        expect(getGuideInvite('guide-b')).toBeUndefined();
        setGuideInviteEnabled(id, false);
        setGuideInviteEnabled(id, true);
        await rememberGuideInvite(id, first.turn);
        const second = guideInviteOpportunity(id, msg, false)!;
        await DB.updateMessage(msg.id, '改过主意啦');
        await rememberGuideInvite(id, second.turn);
        expect(getGuideInvite(id)).toBeUndefined();
        expect(safeFetchJson).not.toHaveBeenCalled();
    });

    it('只登记真实可见邀请，保留私聊原文在聊天内；冷却、去重、过期都不需要定时器', async () => {
        const id = 'guide-due';
        const m = await source(id);
        setGuideInviteEnabled(id, true);
        expect(isGuideInviteLine(line)).toBe(true);
        for (const input of ['《攻略本》', '🎮 《攻略本》', '“' + line + '”', '🎮 周末跑团吗？']) {
            expect(isGuideInviteLine(input)).toBe(false);
        }
        const { turn } = guideInviteOpportunity(id, m, false)!;
        const at = Date.now();
        await Promise.all([rememberGuideInvite(id, turn, at), rememberGuideInvite(id, turn, at + 1)]);
        expect(getGuideInvite(id)).toEqual({ text: '想邀你玩一局《攻略本》', timestamp: at });
        const next = await source(id);
        expect(guideInviteOpportunity(id, next, false)).toBeUndefined();
        dismissGuideInvite(id);
        expect(getGuideInvite(id)).toBeUndefined();
        expect(guideInviteOpportunity(id, next, false)).toBeUndefined();
        vi.spyOn(Date, 'now').mockReturnValue(at + 3 * 86400000);
        expect(guideInviteOpportunity(id, next, false)).toBeTruthy();
        expect(guideInviteOpportunity(id, m, false)).toBeUndefined();
        await rememberGuideInvite(id, guideInviteOpportunity(id, next, false)!.turn);
        vi.mocked(Date.now).mockReturnValue(at + 10 * 86400000);
        expect(getGuideInvite(id)).toBeUndefined();
    });

    it('复用原有私聊请求，不主动写入思考内容、不重复邀两款游戏，普通私聊和双语都可收到', async () => {
        const char = character('guide-chat');
        await DB.saveCharacter(char);
        let hook!: ReturnType<typeof useChatAI>;
        function Probe({ privateChat }: { privateChat: boolean }) {
            hook = useChatAI({
                char, apiConfig: api, userProfile: user, shijiPrivateChat: privateChat, groups: [], emojis: [], categories: [],
                realtimeConfig: {} as RealtimeConfig, addToast: vi.fn(), setMessages: vi.fn(), updateCharacter: vi.fn(), updateUserProfile: vi.fn(),
            });
            return null;
        }
        const root = createRoot(document.createElement('div'));
        const turn = async (reply: string, privateChat = true, reroll = false) => {
            vi.mocked(safeFetchJson).mockClear().mockResolvedValue({ choices: [{ message: { content: reply } }] });
            await DB.saveMessage({ charId: char.id, role: 'user', type: 'text', content: '周末啦！来试试默契？' });
            await act(async () => root.render(createElement(Probe, { privateChat })));
            await act(async () => { await hook.triggerAI(await read(char.id), undefined, { skipEmotionInjection: reroll }); });
            expect(safeFetchJson).toHaveBeenCalledTimes(1);
            const req: { messages: { role: string; content: string }[] } = JSON.parse(vi.mocked(safeFetchJson).mock.calls[0][1]!.body as string);
            const guide = req.messages.some(m => m.role === 'system' && m.content.includes('邀请那句用 🎮'));
            if (guide) expect(req.messages.some(m => m.role === 'system' && m.content.includes('🎟️《剧名》'))).toBe(false);
            return guide;
        };
        try {
            expect(await turn('晚上好')).toBe(false);
            setGuideInviteEnabled(char.id, true);
            setInviteEnabled(char.id, true);
            expect(await turn('晚上好', false)).toBe(false);
            expect(await turn('晚上好', true, true)).toBe(false);
            expect(await turn('<think>\n' + line + '\n</think>我们聊聊？')).toBe(true);
            expect(getGuideInvite(char.id)).toBeUndefined();
            expect(await turn('<翻译><原文>How about this?</原文><译文>' + line + '</译文></翻译>')).toBe(true);
            expect((await read(char.id)).at(-1)?.content).toContain(line);
            expect(getGuideInvite(char.id)).toBeTruthy();
            expect(await turn('今晚见')).toBe(false);
        } finally { act(() => root.unmount()); }
    }, 30000);

    it('即时聊天复用原推送；元数据只限对应请求，不污染聊天气泡', async () => {
        vi.spyOn(ActiveMsgClient, 'ackOutboxMessages').mockResolvedValue(undefined);
        const charId = 'guide-instant';
        const char = character(charId);
        await DB.saveCharacter(char);
        setGuideInviteEnabled(charId, true);
        const { turn } = guideInviteOpportunity(charId, await source(charId), false)!;
        const res = processLLMRound(createFireSessionState(), line, {
            contactName: char.name, avatarUrl: null, taskId: 'ticket', messageType: 'instant',
            metadata: { charId, amsgInstantChat: true, guideTurn: turn }, occurrenceMs: Date.now(),
        });
        expect(res.decision).toBe('finish');
        if (res.decision !== 'finish') return;
        const item = res.pushPayloads[0];
        await ActiveMsgStore.saveInboxMessage({
            messageId: charId, charId, charName: char.name, body: String(item.message), messageType: 'instant',
            taskUuid: charId, receivedAt: Date.now(), sentAt: Date.now(),
            metadata: { ...(item.metadata as Record<string, unknown>), messageIndex: 1, totalMessages: 1 },
        });
        await flushInboxToChat('SW通知');
        const msg = (await read(charId)).at(-1)!;
        expect(msg.content).toEqual(line);
        expect(msg.metadata?.guideTurn).toBeUndefined();
        expect(getGuideInvite(charId)).toBeTruthy();
        expect(safeFetchJson).not.toHaveBeenCalled();
    }, 20000);
});
