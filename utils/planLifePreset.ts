import type { ApiPreset } from '../types';
import { normalizeApiBaseUrl, normalizeApiCredential, normalizeApiModel } from './apiConfigNormalize';

export function planLifeApi(preset: ApiPreset | undefined) {
    const config = preset?.config;
    if (!preset?.id || !config || typeof config.apiKey !== 'string' || typeof config.model !== 'string'
        || typeof config.baseUrl !== 'string') return;
    const apiKey = normalizeApiCredential(config.apiKey).replace(/^Bearer(?:\s+|$)/i, '');
    const model = normalizeApiModel(config.model);
    const base = normalizeApiBaseUrl(config.baseUrl);
    if (!apiKey || !model || /\s/.test(apiKey) || !/^https?:\/\//i.test(base) || /[\s?#]/.test(base)) return;
    let url: URL;
    try { url = new URL(base); } catch { return; }
    if (url.username || url.password) return;
    const endpoint = url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '') + '/chat/completions';
    return { endpoint, apiKey, model, stream: config.stream === true, temperature: config.temperature ?? 0.65 };
}

export function isPlanLifePresetValid(preset: ApiPreset | undefined): boolean {
    return !!planLifeApi(preset);
}
