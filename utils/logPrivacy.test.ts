import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatSystemLogsForCopy, summarizeApplicationError } from './applicationConsole';
import {
    appendDevDebugApiLog, clearDevDebugLog, closeDevDebug, DEFAULT_DEV_DEBUG_FLAGS,
    DEV_DEBUG_LOG_STORAGE_KEY, formatDevDebugLog, readDevDebugLog, unlockDevDebug, writeDevDebugFlags,
} from './devDebug';
import { MemoryNodeDB } from './memoryPalace/db';
import { expandAndFormat } from './memoryPalace/formatter';
import { diagnosticError } from './logPrivacy';
import { buildFetchFailureDetail, summarizeFetchRequestBody } from './networkFailureDiagnosis';
import { extractJson, safeResponseJson } from './safeApi';

const url = 'https://PRIVATE:PRIVATE@host.test/PRIVATE/v1/chat/completions?key=PRIVATE#PRIVATE';
const requestBody = JSON.stringify({
    messages: [{ role: 'user', content: 'CHAT_PRIVATE' }], stream: true,
    tools: [{ function: { name: 'TOOL_PRIVATE' } }], apiKey: 'KEY_PRIVATE',
});
const response = {
    choices: [{ finish_reason: 'stop', message: { content: 'REPLY_PRIVATE', reasoning_content: 'THINK_PRIVATE' } }],
    usage: { total_tokens: 24, other: 'PRIVATE' },
};
const api = { url, requestBody, response, status: 200, durationMs: 400 };
const key = `${DEV_DEBUG_LOG_STORAGE_KEY}.test`;
const enable = (exposeLogDetail = false) => writeDevDebugFlags({
    ...DEFAULT_DEV_DEBUG_FLAGS, captureEnabled: true, captureLogs: ['api'], exposeLogDetail,
});

describe('日志隐私', () => {
    beforeEach(() => {
        vi.stubGlobal('window', { localStorage, dispatchEvent: vi.fn() });
        unlockDevDebug();
        clearDevDebugLog();
        writeDevDebugFlags(DEFAULT_DEV_DEBUG_FLAGS);
    });
    afterEach(() => {
        clearDevDebugLog();
        closeDevDebug();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('关掉捕获时不为日志解析或序列化请求', () => {
        const toJSON = vi.fn();
        appendDevDebugApiLog({ url, requestBody: { toJSON } });
        expect(toJSON).not.toHaveBeenCalled();
        expect(localStorage.getItem(key)).toBeNull();
    });

    it('默认只保存结构和用量，不改请求或响应', () => {
        enable();
        appendDevDebugApiLog(api);
        appendDevDebugApiLog({ url, requestBody: 'RAW_PRIVATE', error: new TypeError('ERR_PRIVATE') });
        expect(localStorage.getItem(key)).not.toContain('PRIVATE');
        expect(formatDevDebugLog()).not.toContain('PRIVATE');
        expect(readDevDebugLog()[0].data).toMatchObject({
            status: 200, durationMs: 400, request: { messageCount: 1, toolCount: 1, stream: true },
            response: { content_length: 13, total_tokens: 24, finish_reason: 'stop' },
        });
        expect(formatDevDebugLog()).toContain('TypeError');
        expect(response.choices[0].message.content).toBe('REPLY_PRIVATE');
        expect(api.requestBody).toContain('CHAT_PRIVATE');
    });

    it('完整模式需单独确认导出，关闭后旧明细仅可导出摘要', () => {
        enable(true);
        appendDevDebugApiLog(api);
        expect(formatDevDebugLog()).not.toContain('PRIVATE');
        const full = formatDevDebugLog(undefined, true);
        expect(full).toContain('CHAT_PRIVATE');
        expect(full).toContain('REPLY_PRIVATE');
        expect(full).not.toMatch(/KEY_PRIVATE|key=PRIVATE|PRIVATE@|PRIVATE\/v1/);
        enable(false);
        expect(formatDevDebugLog(undefined, true)).not.toContain('PRIVATE');
    });

    it('旧版仅折叠 messages 的日志不能通过复制泄漏响应或 URL', () => {
        localStorage.setItem(key, JSON.stringify([{ category: 'api', label: url, collapsed: true, data: api }]));
        unlockDevDebug();
        expect(formatDevDebugLog()).toContain('200');
        expect(formatDevDebugLog()).not.toContain('PRIVATE');
    });

    it('网络错误保留请求结构和错误类别，复制省略来源和服务域名', () => {
        const error = new TypeError('Failed to fetch PRIVATE');
        const detail = buildFetchFailureDetail({
            url, method: 'POST', requestSummary: summarizeFetchRequestBody(requestBody),
            error, requestPurpose: 'PRIVATE', pageOrigin: 'https://app.test', durationMs: 203,
        }, { startedAt: 0 });
        expect(detail).not.toContain('PRIVATE');
        expect(detail).toContain('TypeError');
        const json = formatSystemLogsForCopy([{
            id: 'id', source: 'Network', type: 'network', timestamp: 1, message: diagnosticError(error), detail,
        }]);
        expect(json).not.toMatch(/host\.test|app\.test|PRIVATE/);
        expect(json).toContain('203ms');
        expect(json).toContain('messages=1');
    });

    it('应用日志保留 IndexedDB 提示和 HTTP 状态，去掉异常消息与堆栈', () => {
        const summary = summarizeApplicationError(['[Embedding] API 400 PRIVATE', new TypeError('backing store PRIVATE')]);
        expect(summary).not.toContain('PRIVATE');
        expect(summary).toContain('HTTP 400');
        expect(summary).toContain('TypeError');
        expect(summary).toContain('IndexedDB.open');
    });

    it('召回正文和便利贴仍进入模型上下文，控制台只保留统计', async () => {
        const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
        const node = {
            id: 'm1', charId: 'c1', room: 'study' as const, content: 'MEMORY_PRIVATE', tags: [],
            importance: 5, mood: 'neutral', embedded: true, createdAt: 1, lastAccessedAt: 1, accessCount: 0,
        };
        const pin = { ...node, id: 'm2', content: 'PIN_PRIVATE', pinnedUntil: Number.MAX_SAFE_INTEGER };
        vi.spyOn(MemoryNodeDB, 'getByCharId').mockResolvedValue([node, pin]);
        const prompt = await expandAndFormat([{ node, similarity: 1, finalScore: 1, roomScore: 1, bm25Score: 1 }], node.charId);
        expect(prompt).toContain('MEMORY_PRIVATE');
        expect(prompt).toContain('PIN_PRIVATE');
        expect(JSON.stringify(spy.mock.calls)).not.toContain('PRIVATE');
    });

    it('无效 JSON 和 HTML 的错误提示及控制台均不打印原文', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(extractJson('PRIVATE')).toBeNull();
        expect(JSON.stringify(spy.mock.calls)).not.toContain('PRIVATE');
        for (const body of ['<title>PRIVATE</title>', 'PRIVATE', 'data: PRIVATE']) {
            const result = safeResponseJson(new Response(body, { status: 503 }));
            await expect(result).rejects.toThrow('503');
            await expect(result).rejects.not.toThrow('PRIVATE');
        }
    });
});
