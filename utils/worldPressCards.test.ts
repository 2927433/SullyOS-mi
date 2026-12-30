// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { ChatParser } from './chatParser';
import { DB } from './db';
import { defaultPress, publishEdition, readNewsroom, retractIssue, savePressConfig } from './worldPressStore';

afterEach(() => { vi.restoreAllMocks(); });

const title = '星桥开通夜间航线';
const fiction = '虚构·世界报';
const real = { title, source: '微博', desc: '现实新闻', url: 'https://example.invalid/real' };
const snapshot = () => vi.spyOn(DB, 'getLatestHotNewsSnapshot').mockResolvedValue({
    id: 'snapshot', date: '2026-08-02', slot: 0, slotLabel: '早间', fetchedAt: Date.now(),
    platforms: ['weibo'], items: [real],
});

async function publish(id: string, body: string, headline = title) {
    await DB.saveCharacter({ id, name: '阿星', avatar: '', description: '', systemPrompt: '', memories: [] });
    const room = await savePressConfig(await readNewsroom(id), {
        ...defaultPress, enabled: true, chat: true, apiId: 'mock', world: '星城',
    });
    return publishEdition({
        charId: id, revision: room.revision,
        articles: [{ section: '城事', title: headline, body, comments: ['读者留言'] }],
    });
}

async function share(id: string, source = fiction, headline = title, instant = false) {
    const result = await ChatParser.parseAndExecuteActions(
        '看看今天的报纸。\n[[NEWS_CARD: ' + source + '|' + headline + ']]', id, '阿星', vi.fn(),
        undefined, undefined, undefined,
        instant ? { source: 'active_msg_2', activeMsg2: { messageId: 'instant-1', taskId: null } } : undefined,
    );
    expect(result.trim()).toBe('看看今天的报纸。');
    return DB.getMessagesByCharId(id, true);
}

it('虚构与现实标题相同也只读取当前角色原文，即时对话卡片保留消息标记', async () => {
    const lookup = snapshot();
    await publish('paper-a', '甲城开通了航线。');
    await publish('paper-b', '乙城将新增渡轮。');
    const cards = await share('paper-a', fiction, title, true);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
        charId: 'paper-a', role: 'assistant', type: 'news_card',
        metadata: { title, source: fiction, desc: '甲城开通了航线。', activeMsg2: { messageId: 'instant-1' } },
    });
    expect(cards[0].metadata?.url).toBeUndefined();
    expect(cards[0].content).not.toMatch(/乙城|现实新闻|读者留言/);
    const [other] = await share('paper-b');
    expect(other.metadata?.desc).toBe('乙城将新增渡轮。');
    expect(lookup).not.toHaveBeenCalled();
    const both = await share('paper-a', '微博');
    expect(both).toHaveLength(2);
    expect(both[1].metadata).toMatchObject(real);
    expect(lookup).toHaveBeenCalledTimes(1);
});

it('虚构标题缺失、近似、来自其他角色或已撤稿均不落卡，不回退到同名现实链接', async () => {
    const lookup = snapshot();
    expect(await share('paper-unknown')).toEqual([]);
    const issue = await publish('paper-owner', '甲城的报纸');
    await publish('paper-other', '不同消息', '星桥开通夜间航线后续');
    expect(await share('paper-other')).toEqual([]);
    expect(await share('paper-owner', fiction, '星桥开通')).toEqual([]);
    await retractIssue(issue, issue.issues[0].id);
    expect(await share('paper-owner', fiction, title, true)).toEqual([]);
    expect(lookup).not.toHaveBeenCalled();
});

it('发出的回复送达时重新检查私聊权限和保密词', async () => {
    const lookup = snapshot();
    const room = await publish('paper-blocked', '航线通往北码头');
    const disabled = await savePressConfig(room, { ...room.config, chat: false });
    expect(await share(room.charId, fiction, title, true)).toEqual([]);
    await savePressConfig(disabled, { ...disabled.config, chat: true, secrets: '北码头' });
    expect(await share(room.charId, fiction, title, true)).toEqual([]);
    expect(lookup).not.toHaveBeenCalled();
});
