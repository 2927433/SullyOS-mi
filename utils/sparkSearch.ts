import type {CharacterProfile} from '../types';
import {performSearch} from './realtimeFetchCore';
import type {SparkCitation, SparkConfig, SparkSearchForm} from './sparkTypes';
import {sparkPrivacy} from './sparkWorld';

// A deliberate ins search can reuse an existing key independently of news feeds.
// Neither this lookup nor a one-time key changes the stored credentials.
export function getSparkSearchKey(): string {
    try {
        const key = JSON.parse(localStorage.getItem('os_realtime_config') || '{}')?.newsApiKey;
        if (typeof key === 'string' && key.trim()) return key.trim();
    } catch { /* an older browser key may still be available */ }
    try { return localStorage.getItem('browser_brave_key')?.trim() || ''; }
    catch { return ''; }
}

const compact = (s:unknown) => typeof s === 'string' ? s.trim().replace(/\s+/gu,' ') : '';
const sensitive = /[<>@{}\p{Cf}\p{Cc}\p{Cs}]|https?:|api[ _-]?key|bearer\s|私聊|机主|用户|隐私|私人|不要公开|保密|秘密|代号|真实身份|马甲/iu;

export function suggestSparkSearch(char:CharacterProfile, config:SparkConfig):SparkSearchForm {
    const own = !config.scopeId || config.scopeId === char.id;
    const blocked = sparkPrivacy(own ? config : {});
    const safe = (raw:unknown, limit=80) => {
        const s = typeof raw === 'string' ? raw.trim() : '';
        return s.length <= limit && !sensitive.test(s) && !blocked(s) ? compact(s) : '';
    };
    if (own && config.searchForm) {
        const {work,name,version,scopes} = config.searchForm;
        return {work:safe(work),name:safe(name),version:safe(version),
            scopes:Array.isArray(scopes) ? scopes.slice(0,6).map(s=>safe(s,24)).filter(Boolean) : []};
    }
    // Only standalone labels qualify. Never guess from prose, chat, memory or book text.
    const fields = new Map<string,string>();
    const sources = [char.systemPrompt, char.worldview, own && config.world?.background, own && config.world?.timeline];
    for (const raw of sources) {
        if (typeof raw !== 'string') continue;
        for (const line of raw.split(/\r?\n/)) {
            const match = line.trim().match(/^(?:[-*]\s*)?(所属作品|作品名|原作名|原作|作品|角色原名|角色名|原作版本|作品版本|版本|franchise|series|character name|version)\s*[:：]\s*(.{1,80})$/i);
            if (!match) continue;
            const key = /版本|version/i.test(match[1]) ? 'version' : /角色|name/i.test(match[1]) ? 'name' : 'work';
            const value = safe(match[2]);
            if (value && !fields.has(key) && !/[，,。；;：:|]/.test(value)) fields.set(key,value);
        }
    }
    const scopes = ['家人','朋友','队友'].filter(s=>!blocked(s));
    const label = safe(char.name);
    return {work:fields.get('work') || '',name:fields.get('name') || (/[，,。；;：:|]/.test(label) ? '' : label),
        version:fields.get('version') || '',scopes};
}

// Exactly the same public text is used for the preview and the outgoing query.
export function sparkSearchQuery(form:SparkSearchForm):string {
    const work = compact(form.work), name = compact(form.name), version = compact(form.version);
    const scopes = Array.isArray(form.scopes) ? [...new Set(form.scopes.map(compact).filter(Boolean))] : [];
    if (!name || !work || !scopes.length || scopes.length > 6 || scopes.some(s=>s.length > 24)
        || [work,name,version].some(s=>s.length > 80)) return '';
    const query = [work,name,version,...scopes].filter(Boolean).join(' ');
    return sensitive.test(query) || sparkPrivacy({})(query) ? '' : query;
}

function publicUrl(raw:unknown):string {
    if (typeof raw !== 'string' || raw.length > 2048 || !/^https?:\/\//i.test(raw)) return '';
    try {
        const url = new URL(raw);
        if (url.username || url.password || !url.hostname.includes('.') || /(?:\.\d+|\.local|\.localhost|\.internal)\.?$/i.test(url.hostname)) return '';
        url.hash = '';
        for (const key of Array.from(url.searchParams.keys())) {
            if (/^(?:utm_.*|gclid|fbclid)$/i.test(key)) url.searchParams.delete(key);
            if (/(?:secret|token|password|api.?key|authorization)/i.test(key)) return '';
        }
        return url.href;
    } catch { return ''; }
}

function plain(raw:unknown, max:number):string {
    if (typeof raw !== 'string') return '';
    // Never render Brave's HTML snippets or load embedded content.
    return compact(raw.slice(0,4096).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
        .replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&')
        .replace(/&quot;/gi,'"').replace(/&#(?:39|x27);/gi,"'").replace(/[<>\p{Cf}\p{Cc}]/gu,' ')).slice(0,max);
}

export async function searchSparkSources(form:SparkSearchForm,key:string,signal?:AbortSignal):Promise<SparkCitation[]> {
    signal?.throwIfAborted();
    const query = sparkSearchQuery(form), token = key.trim();
    if (!query) throw new Error('请检查作品、角色原名和检索范围，只填写公开关键词');
    if (!token || !/^[!-~]+$/.test(token)) throw new Error('请填写有效的 Brave Search Key');
    const response = await performSearch(query,token,signal);
    signal?.throwIfAborted();
    if (!response.reached) throw new Error('联网检索未成功，请检查网络、代理和 Brave Search Key');
    const seen = new Set<string>();
    const citations:SparkCitation[] = [];
    for (const item of response.results) {
        const url = publicUrl(item.url), title = plain(item.title,140), description = plain(item.description,480);
        if (!url || seen.has(url) || !title || (token.length >= 8 && [url,title,description].some(s=>s.includes(token)))) continue;
        seen.add(url);
        citations.push({url,title,description});
    }
    if (!citations.length) throw new Error('没有找到可用的原作资料，请调整检索范围');
    return citations;
}
