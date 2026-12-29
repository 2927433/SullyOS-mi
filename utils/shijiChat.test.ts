// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useChatAI } from '../hooks/useChatAI';
import { createFireSessionState, processLLMRound } from '../worker/amsg/src/agentic';
import { classifyLLMOutput } from '../worker/amsg/src/classifier';
import { applyAssistantPostProcessing, type PostProcessCtx } from './applyAssistantPostProcessing';
import { DB } from './db';
import { safeFetchJson } from './safeApi';
import { extractShijiAction, stripShijiTags } from './shijiDirective';
import { setShijiGiftingEnabled } from './shijiActions';
import { commitShijiOrder, loadShijiOrders, makeShijiOrder, parseShijiCatalog } from './shiji';
import { computeStreamPreviewBubbles } from './streamPreview';
import { sanitizeForNotification, sanitizeForBubble } from './sanitize';

vi.mock('../context/MusicContext', () => ({ useMusic: () => ({}), loadMusicHooks: () => null }));
vi.mock('./keepAlive', () => ({ KeepAlive: { start: vi.fn(), stop: vi.fn() } }));
vi.mock('./safeApi', async original => ({ ...await original<typeof import('./safeApi')>(), safeFetchJson: vi.fn() }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

const gift = { action: 'gift', mode: 'food', name: '芒果捞', price: 18.5, note: '记得趁凉吃。' };
const tag = '[[SHIJI:' + JSON.stringify(gift) + ']]';
const api = { baseUrl: 'https://mock.invalid/v1', apiKey: 'mock', model: 'demo', stream: false };
const user = { name: '小明' } as any;
const character = (id: string) => ({ id, name: '小鹿', emotionConfig: { enabled: false } } as any);
const visible = (id: string) => DB.getRecentMessagesByCharId(id, 200);

async function chatContext(id: string): Promise<PostProcessCtx> {
    const char = character(id);
    await DB.saveCharacter(char);
    const shijiTurnId = await DB.saveMessage({ charId: id, role: 'user', type: 'text', content: '有点热。' });
    return {
        shijiTurnId, char, userProfile: user, emojis: [], contextMsgs: await visible(id), fullMessages: [],
        initialData: {}, historyMsgCount: 0, instantRender: true,
        xhsCaches: { xsecTokenCache: new Map(), noteTitleCache: new Map(), commentUserIdCache: new Map(),
            commentAuthorNameCache: new Map(), commentParentIdCache: new Map() },
        api: { baseUrl: api.baseUrl, headers: {}, effectiveApi: api },
        hooks: { setMessages: vi.fn(), addToast: vi.fn() },
    };
}

describe('拾集私聊同轮动作', () => {
    it('只接收一条完整动作，正文、思考、引用和残缺动作都不下单', () => {
        expect(extractShijiAction('吃点凉的吧。\n' + tag + '\n' + tag)).toEqual(gift);
        for (const text of ['给你点了芒果捞', '<think>\n' + tag + '\n</think>', '“' + tag + '”',
            '[html]\n' + tag + '\n[/html]', tag.slice(0, -1), '[[SHIJI:{bad}]]', tag.replace('18.5', '-3')]) {
            expect(extractShijiAction(text)).toBeUndefined();
        }
        expect(stripShijiTags('好啦' + tag)).toBe('好啦');
        expect(sanitizeForNotification('好啦\n' + tag)).toBe('好啦');
        expect(sanitizeForBubble('好啦\n' + tag)).toBe('好啦');
        expect(computeStreamPreviewBubbles('好啦\n[[SHIJI:{\n"action":"gift"')).toEqual(['好啦']);
        expect(sanitizeForNotification('好啦\n[[SHIJI:{\n"action":"gift"')).toBe('好啦');
    });

    it('异常订单内嵌的命令不触发其他工具，也不创建礼物', async () => {
        const ctx = await chatContext('shiji-nested');
        setShijiGiftingEnabled(ctx.char.id, true);
        const malformed = '有点热。\n' + tag.replace('芒果捞', '[[SEARCH:水果]]');
        expect(classifyLLMOutput(malformed)).toMatchObject({ kind: 'finish', directives: [] });
        await applyAssistantPostProcessing(malformed, ctx);
        expect(safeFetchJson).not.toHaveBeenCalled();
        expect((await visible(ctx.char.id)).map(m => m.content)).toEqual(['有点热。', '有点热。']);
    });

    it('真实私聊入口默认不注入，开启后只发一次聊天请求并在原窗口展示礼物卡', async () => {
        const char = character('shiji-local-chat');
        await DB.saveCharacter(char);
        let hook: ReturnType<typeof useChatAI>;
        const setMessages = vi.fn();
        function Probe({ privateChat }: { privateChat: boolean }) {
            hook = useChatAI({
                char, apiConfig: api, userProfile: user, shijiPrivateChat: privateChat, groups: [], emojis: [],
                categories: [], realtimeConfig: {} as any, addToast: vi.fn(), setMessages,
                updateCharacter: vi.fn(), updateUserProfile: vi.fn(),
            });
            return null;
        }
        const root = createRoot(document.createElement('div'));
        const send = async (privateChat: boolean) => {
            vi.mocked(safeFetchJson).mockClear().mockResolvedValue({ choices: [{ message: { content: '给你。\n' + tag } }] });
            await DB.saveMessage({ charId: char.id, role: 'user', type: 'text', content: '有点热。' });
            await act(async () => root.render(createElement(Probe, { privateChat })));
            await act(async () => { await hook.triggerAI(await visible(char.id)); });
            expect(safeFetchJson).toHaveBeenCalledTimes(1);
            const request = JSON.parse(vi.mocked(safeFetchJson).mock.calls[0][1]!.body as string);
            return request.messages.some((m: any) => m.role === 'system' && m.content.includes('[[SHIJI:'));
        };
        try {
            expect(await send(true)).toBe(false);
            setShijiGiftingEnabled(char.id, true);
            expect(await send(false)).toBe(false);
            expect((await visible(char.id)).some(m => m.metadata?.shijiOrder)).toBe(false);
            expect(await send(true)).toBe(true);
            const shown = setMessages.mock.calls.at(-1)?.[0];
            expect(shown).toContainEqual(expect.objectContaining({
                role: 'assistant', metadata: expect.objectContaining({ shijiOrder: expect.objectContaining({ senderId: char.id }) }),
            }));
            expect(shown.every((m: any) => !m.content.includes('SHIJI'))).toBe(true);
        } finally { act(() => root.unmount()); }
    }, 15000);

    it('云端只在末段带回动作，客户端沿用同轮标记、原发送时间，重放不重复送', async () => {
        const ctx = await chatContext('shiji-instant');
        const charId = ctx.char.id;
        setShijiGiftingEnabled(charId, true);
        const turn = processLLMRound(createFireSessionState(), '嗯。\n吃点凉的吧。\n' + tag, {
            contactName: ctx.char.name, avatarUrl: null, taskId: 't', messageType: 'instant',
            metadata: { charId, amsgInstantChat: true, shijiTurnId: ctx.shijiTurnId }, occurrenceMs: Date.now(),
        });
        expect(turn.decision).toBe('finish');
        if (turn.decision !== 'finish') return;
        expect(turn.pushPayloads.map(p => p.message)).toEqual(['嗯。', '吃点凉的吧。']);
        expect(turn.pushPayloads[0].metadata).not.toHaveProperty('directives');
        const last = turn.pushPayloads[1];
        const meta = last.metadata as any;
        expect(meta.directives).toEqual([{ type: 'shiji', action: gift }]);
        const delivery = {
            ...ctx, skipSecondPassLLM: true, directives: meta.directives, shijiTurnId: meta.shijiTurnId,
            messageTimestamp: Date.now() - 60_000, mcdInheritMeta: { activeMsg2: { messageId: 'test-delivery' } },
        };
        await applyAssistantPostProcessing(String(last.message), delivery);
        await applyAssistantPostProcessing(String(last.message), delivery);
        const cards = (await visible(charId)).filter(m => m.metadata?.shijiOrder);
        expect(cards).toHaveLength(1);
        expect(cards[0]).toMatchObject({ role: 'assistant', timestamp: delivery.messageTimestamp,
            metadata: { activeMsg2: { messageId: 'test-delivery' }, shijiOrder: { senderId: charId, totalCents: 1850 } } });
    });

    it('没有主动送礼权限也能接住分享，其他角色和不可见的旧订单不能被误改', async () => {
        const ctx = await chatContext('shiji-accept');
        const item = parseShijiCatalog('[{"name":"小台灯","price":32}]', 'goods')[0];
        const order = await commitShijiOrder({
            ...makeShijiOrder([{ item, quantity: 1 }], 'goods', undefined),
            paymentRequest: { payerId: ctx.char.id, payerName: ctx.char.name },
        }, true);
        const reply = '好呀。\n[[SHIJI:{"action":"accept","orderId":"' + order.id + '"}]]';
        const decision = async () => (await loadShijiOrders()).find(o => o.id === order.id)?.paymentRequest?.decision;
        await applyAssistantPostProcessing(reply, ctx);
        expect(await decision()).toBeUndefined();
        ctx.contextMsgs = await visible(ctx.char.id);
        await applyAssistantPostProcessing(reply, { ...ctx,
            contextMsgs: ctx.contextMsgs.map(m => ({ ...m, charId: 'someone-else' })),
        });
        expect(await decision()).toBeUndefined();
        await applyAssistantPostProcessing(reply, ctx);
        expect(await decision()).toBe('accept');
        expect((await visible(ctx.char.id)).find(m => m.id === order.sharedMessageId)?.metadata.shijiOrder.paymentRequest.decision).toBe('accept');
    });
});
