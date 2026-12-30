// 只摘取诊断所需的结构。不要在这里截取原文或序列化整个请求/响应。
const ERROR_TYPES = new Set([
    'Error', 'TypeError', 'RangeError', 'URIError', 'ReferenceError', 'SyntaxError', 'AggregateError',
    'AbortError', 'TimeoutError', 'NetworkError', 'SecurityError', 'NotAllowedError', 'QuotaExceededError',
    'DataError', 'DataCloneError', 'ConstraintError', 'InvalidStateError', 'NotFoundError', 'UnknownError',
    'TransactionInactiveError', 'VersionError', 'OperationError', 'NotSupportedError',
]);

/** 异常对象可能夹带服务商原文、请求地址、完整配置；仅提取已知类别与 HTTP 状态。 */
export function diagnosticError(error: unknown): string {
    try {
        const e = error as { name?: string; message?: string; status?: number } | null;
        const errorName = typeof error === 'string' ? error : e?.name;
        const name = errorName && ERROR_TYPES.has(errorName) ? errorName : 'Error';
        const text = typeof error === 'string' ? error : e?.message;
        const status = typeof e?.status === 'number' && Number.isInteger(e.status) && e.status >= 100 && e.status < 600
            ? e.status
            : typeof text === 'string' && text.slice(0, 120).match(/\b(?:HTTP|API(?: error)?)\s+([1-5]\d{2})\b/i)?.[1];
        return status ? `${name} (HTTP ${status})` : name;
    } catch {
        return 'Error';
    }
}

export function diagnosticMethod(method?: string): string {
    const value = typeof method === 'string' ? method.toUpperCase() : 'GET';
    return /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(value) ? value : 'OTHER';
}

/** 保留网络排障所需域名及已知接口，未知路径、用户凭据、查询、片段均不带出。 */
export function diagnosticUrl(url: string): string {
    try {
        const target = new URL(url, typeof location === 'undefined' ? undefined : location.href);
        if (!/^https?:$/.test(target.protocol)) return '<redacted>';
        const path = target.pathname.match(/\/(?:api\/health|(?:v1\/)?(?:chat\/completions|models|embeddings|rerank)|client-state)\/?$/)?.[0];
        return target.origin + (path || '');
    } catch {
        return '<redacted>';
    }
}

interface ChatResponse {
    choices?: Array<{ finish_reason?: string; message?: { content?: unknown; reasoning_content?: unknown; tool_calls?: unknown } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

export function summarizeChatResponse(value: unknown) {
    const data = value as ChatResponse | null;
    const choice = data?.choices?.[0];
    const reason = choice?.finish_reason;
    const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    const size = (value: unknown) => typeof value === 'string' || Array.isArray(value) ? value.length : undefined;
    return {
        finish_reason: ['stop', 'length', 'tool_calls', 'function_call', 'content_filter'].includes(reason ?? '') ? reason : undefined,
        content_length: size(choice?.message?.content),
        reasoning_content_length: size(choice?.message?.reasoning_content),
        tool_count: Array.isArray(choice?.message?.tool_calls) ? choice.message.tool_calls.length : undefined,
        prompt_tokens: count(data?.usage?.prompt_tokens),
        completion_tokens: count(data?.usage?.completion_tokens),
        total_tokens: count(data?.usage?.total_tokens),
    };
}
