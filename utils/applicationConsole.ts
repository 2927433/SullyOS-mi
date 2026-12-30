import type { SystemLog } from '../types';
import { diagnosticError } from './logPrivacy';

const TFLITE_XNNPACK_INFO = /^INFO:\s*Created TensorFlow Lite XNNPACK delegate for CPU\.?\s*$/i;

/** Native/WASM runtimes sometimes send informational stderr through console.error. */
export const isBenignApplicationConsoleMessage = (message: string): boolean => (
  TFLITE_XNNPACK_INFO.test(String(message || '').trim())
);

// 仅接纳已知模块名，与固定的存储、向量化诊断。错误消息和堆栈常会回显请求正文。
const MODULE = /\[(Embedding|Pipeline|Retrieve|MemoryPalace|MemoryNodeDB|MemoryVectorDB|Extraction|Migration|Compression|Search|Diary|ReadDiary|ReadNote|Feishu|XHS|HTML|Proactive\/Global|ActiveMsg|SafeAPI|extractJson|TTS|Schedule|Theater|Backup|chat-stop)\]/;
export function summarizeApplicationError(args: unknown[]): string {
    const labels = new Set<string>();
    for (const arg of args) {
        const text = (typeof arg === 'string' ? arg : arg instanceof Error ? arg.message : '')?.slice(0, 256);
        if (text) {
            const tag = text.match(MODULE)?.[0];
            if (tag) labels.add(tag);
            if (/backing store|indexeddb\.open/i.test(text)) labels.add('IndexedDB.open');
            if (tag === '[Embedding]') {
                if (text.includes('已截断')) labels.add('输入过长，已截断');
                if (text.includes('全部成功')) labels.add('批量 400，逐条重试全部成功');
                const count = text.match(/batch=(\d+) 条/)?.[1];
                if (count) labels.add(`batch=${count}`);
            }
            if (tag === '[extractJson]') labels.add('JSON 解析失败');
            if (typeof arg === 'string') {
                const type = text.match(/^(?:Type|Syntax|Reference|Range|Abort|Timeout|Network|QuotaExceeded)Error\b/)?.[0];
                if (type) labels.add(type);
            }
        }
        if (typeof arg === 'number' && Number.isInteger(arg) && arg >= 400 && arg < 600) {
            labels.add(`HTTP ${arg}`);
        }
        const reason = diagnosticError(arg);
        if (reason !== 'Error') labels.add(reason);
    }
    return [...labels].join(' · ') || 'Application Error';
}

// 系统日志只在内存保留。复制时进一步省略服务商域名、本页来源和任何额外属性。
export function formatSystemLogsForCopy(entries: SystemLog[]): string {
    return JSON.stringify(entries.map(({ timestamp, type, source, message, detail }) => {
        const host = detail?.match(/^目标域名: ([^（\s]+)/m)?.[1];
        const lines = detail?.split('\n').filter(line => !/^(?:URL|目标域名|本页来源):/.test(line));
        const summary = lines?.join('\n');
        return {
            timestamp, type, source, message,
            detail: host ? summary?.replaceAll(host, '<host>') : summary,
        };
    }), null, 2);
}
