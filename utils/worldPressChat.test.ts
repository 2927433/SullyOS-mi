// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { CharacterProfile, Message } from '../types';
import { useChatAI } from '../hooks/useChatAI';
import { DB } from './db';
import { defaultRealtimeConfig, RealtimeContextManager } from './realtimeContext';
import { resolveInstantChatReadiness, sendInstantChatTurn } from './amsgInstantChat';
import { safeFetchJson } from './safeApi';
import * as press from './worldPressStore';
import * as moments from './momentChat';
import * as ins from './sparkSocial';
import * as kin from './kinCircle';
import { publishMoment, readMomentSettings, saveMomentSettings } from './moments';

vi.mock('../context/MusicContext', () => ({ useMusic: () => ({}), loadMusicHooks: () => null }));
vi.mock('./keepAlive', () => ({ KeepAlive: { start: vi.fn(), stop: vi.fn() } }));
vi.mock('./safeApi', async original => ({ ...await original<typeof import('./safeApi')>(), safeFetchJson: vi.fn() }));
vi.mock('./amsgInstantChat', async original => ({
    ...await original<typeof import('./amsgInstantChat')>(),
    resolveInstantChatReadiness: vi.fn(), sendInstantChatTurn: vi.fn(),
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

const article = '虚构公开版·星桥开通夜间航线';
const realNews = '现实热点·地铁延长运营';
const character = (id: string): CharacterProfile => ({
    id, name: '阿星', avatar: '', description: '', systemPrompt: '', memories: [], emotionConfig: { enabled: false },
});

async function chat(id: string, options: {
    instant?: boolean; privateChat?: boolean; real?: boolean; audience?: string[]; reroll?: boolean;
    changeVisibleTurn?: Partial<Message>; query?: string;
} = {}) {
    const char = character(id);
    await DB.saveCharacter(char);
    await DB.saveMessage({ charId: id, role: 'user', type: 'text', content: options.query || '有什么新鲜事？' });
    const history = await DB.getRecentMessagesByCharId(id, 200);
    if (options.changeVisibleTurn) Object.assign(history[history.length - 1], options.changeVisibleTurn);
    vi.mocked(resolveInstantChatReadiness).mockResolvedValue({ ready: !!options.instant, workerBundleCurrent: true });
    vi.mocked(sendInstantChatTurn).mockClear().mockResolvedValue({ ok: true, uuid: id });
    vi.mocked(safeFetchJson).mockClear().mockResolvedValue({ choices: [{ message: { content: '晚上好。' } }] });
    let hook!: ReturnType<typeof useChatAI>;
    function Probe() {
        hook = useChatAI({
            char, userProfile: { name: '小梨', avatar: '', bio: '' }, shijiPrivateChat: options.privateChat ?? true,
            apiConfig: { baseUrl: 'https://mock.invalid/v1', apiKey: 'mock', model: 'demo', stream: false },
            groups: [], emojis: [], categories: [],
            realtimeConfig: {
                ...defaultRealtimeConfig, newsEnabled: !!options.real, newsAudience: options.audience, xhsEnabled: false,
                feishuEnabled: false, feishuAppId: '', feishuAppSecret: '', feishuBaseId: '', feishuTableId: '',
            },
            addToast: vi.fn(), setMessages: vi.fn(), updateCharacter: vi.fn(), updateUserProfile: vi.fn(),
        });
        return null;
    }
    const root = createRoot(document.createElement('div'));
    try {
        await act(async () => { root.render(createElement(Probe)); });
        await act(async () => { await hook.triggerAI(history, undefined, { skipEmotionInjection: options.reroll }); });
        expect(safeFetchJson).toHaveBeenCalledTimes(options.instant ? 0 : 1);
        expect(sendInstantChatTurn).toHaveBeenCalledTimes(options.instant ? 1 : 0);
        if (options.instant) return JSON.stringify(vi.mocked(sendInstantChatTurn).mock.calls[0][0].chatMessages);
        return String(vi.mocked(safeFetchJson).mock.calls[0][1]?.body);
    } finally {
        act(() => root.unmount());
    }
}

it.each([false, true])('公开版只在当前角色本轮私聊附加一次，关闭后不复用（即时对话 %s）', async instant => {
    const id = 'press-chat-' + instant;
    const pressContext = vi.spyOn(press, 'pressContext');
    await DB.saveCharacter(character(id));
    const room = await press.savePressConfig(await press.readNewsroom(id), {
        ...press.defaultPress, enabled: true, chat: true, apiId: 'mock', world: '星城',
    });
    const published = await press.publishEdition({
        charId: id, revision: room.revision,
        articles: [{ section: '城事', title: article, body: '全文留在报社', comments: ['读者留言'] }],
    });
    const real = vi.spyOn(RealtimeContextManager, 'fetchNews').mockResolvedValue([]);
    const request = await chat(id, { instant });
    expect(request.split(article)).toHaveLength(2);
    expect(request).toContain('[[NEWS_CARD: 虚构·世界报|');
    expect(request).not.toMatch(/全文留在报社|读者留言/);
    expect(pressContext).toHaveBeenCalledTimes(1);
    expect(pressContext).toHaveBeenCalledWith(id, 'chat');
    await press.savePressConfig(published, { ...published.config, chat: false });
    expect(await chat(id, { instant })).not.toContain(article);
    expect(pressContext).toHaveBeenCalledTimes(2);
    expect(real).not.toHaveBeenCalled();
    expect(JSON.stringify(await DB.getRecentMessagesByCharId(id, 200))).not.toContain(article);
});

it('现实热点仍由原开关控制，报社读取失败也可回复', async () => {
    const real = vi.spyOn(RealtimeContextManager, 'fetchNews').mockResolvedValue([{ source: '微博', title: realNews }]);
    const pressContext = vi.spyOn(press, 'pressContext').mockResolvedValueOnce(article).mockRejectedValueOnce(new Error('读取失败'));
    const both = await chat('press-both', { real: true });
    expect(both).toContain(article);
    expect(both).toContain(realNews);
    expect(real).toHaveBeenCalledTimes(1);
    expect(await chat('press-failure')).not.toContain(article);
    expect(pressContext).toHaveBeenLastCalledWith('press-failure', 'chat');
});

it('指定现实热点角色，不给未选中的角色提供现实热榜', async () => {
    const real = vi.spyOn(RealtimeContextManager, 'fetchNews').mockResolvedValue([{source:'微博',title:realNews}]);
    const options = {real:true, audience:['city']};
    expect(await chat('classic', options)).not.toContain(realNews);
    expect(await chat('city', {...options, audience:[]})).not.toContain(realNews);
    expect(real).not.toHaveBeenCalled();
    expect(await chat('city', options)).toContain(realNews);
    expect(real).toHaveBeenCalledTimes(1);
});

it('外部桥接、重抽、群消息和切换角色后的残留消息均不读取报社', async () => {
    const pressContext = vi.spyOn(press, 'pressContext').mockResolvedValue(article);
    const momentHint = vi.spyOn(moments, 'momentChatHint');
    const insHint = vi.spyOn(ins, 'sparkChatHint');
    const kinHint = vi.spyOn(kin, 'kinOwnerHint');
    expect(await chat('press-bridge', { privateChat: false })).not.toContain(article);
    expect(await chat('press-reroll', { reroll: true })).not.toContain(article);
    expect(await chat('press-group', { changeVisibleTurn: { groupId: 'group' } })).not.toContain(article);
    expect(await chat('press-other', { changeVisibleTurn: { charId: 'different' } })).not.toContain(article);
    await chat('press-hidden', {changeVisibleTurn: { metadata: {hidden: true} }});
    await chat('press-forward', {changeVisibleTurn: { metadata: {source: 'qq'} }});
    expect(pressContext).not.toHaveBeenCalled();
    expect(momentHint).not.toHaveBeenCalled();
    expect(insHint).not.toHaveBeenCalled();
    expect(kinHint).not.toHaveBeenCalled();
});

it.each([false, true])('本轮私聊仅带可见动态和确认过的转告，独立容错且不追加请求（即时 %s）', async instant => {
    const id = 'circle-chat-' + instant;
    const query = '我发的朋友圈你看见了吗？';
    await DB.saveCharacter(character(id));
    const text = '广场边的风铃';
    await publishMoment({name: '小梨', avatar: '', bio: ''}, {text, audience: [id], images: []});
    await kin.saveKinCircle({ownerId: id, apiId: '', revision: 0, contacts: [{
        id: 'buddy', name: '小南', relation: '邻居', known: '', bio: '', knowledge: 'public',
        messages: [{id:'private', role:'user', text:'悄悄话原文', at: Date.now()}],
        memories: [{id:'one', kind:'chat', at: Date.now(), text:'还没授权的内容', relay:'带上桃花酥'}],
    }]});
    const sent = await chat(id, {instant, query});
    expect(sent.split(text)).toHaveLength(2);
    expect(sent.split('带上桃花酥')).toHaveLength(2);
    expect(sent).not.toMatch(/悄悄话原文|还没授权的内容/);
    vi.spyOn(kin,'kinOwnerHint').mockRejectedValueOnce(new Error('读取失败'));
    expect(await chat(id, {instant, query})).toContain(text);
    await saveMomentSettings(id, {...await readMomentSettings(id), chatRecall:false});
    const next = await chat(id, {instant, query});
    expect(next).not.toContain(text);
    expect(next).toContain('带上桃花酥');
    expect(JSON.stringify(await DB.getRecentMessagesByCharId(id, 200))).not.toMatch(/广场边的风铃|带上桃花酥/);
});

it.each([false,true])('当前私聊可想起 ins 互动，读取失败不影响正常聊天（即时 %s）', async instant => {
    const id = 'ins-dialogue-' + instant;
    const query = '记得 ins 上那次打赌吗？';
    const hint = vi.spyOn(ins, 'sparkChatHint').mockResolvedValueOnce('只在这一轮出现的咖啡')
        .mockRejectedValueOnce(new Error('读取失败'));
    expect(await chat(id, { instant, query })).toContain('只在这一轮出现的咖啡');
    expect(hint).toHaveBeenCalledWith(id, query);
    expect(await chat(id, { instant, query })).not.toContain('只在这一轮出现的咖啡');
    expect(JSON.stringify(await DB.getRecentMessagesByCharId(id, 100))).not.toContain('只在这一轮出现的咖啡');
});
