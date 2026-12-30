// 唯一标记授权热榜请求。不要把自建服务地址、账号或标签写进网络诊断，也不要自动探测。
const overseasRequests = new WeakSet<Request>();

export function fetchPressDirect(request: Request): Promise<Response> {
    overseasRequests.add(request);
    return fetch(request);
}

export function isPressOverseasRequest(resource: RequestInfo | URL): boolean {
    return typeof Request !== 'undefined' && resource instanceof Request && overseasRequests.has(resource);
}
