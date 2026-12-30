// Pure shared parser for the phone and instant-chat Worker. Never send a second
// request to interpret a malformed note or infer an action from ordinary speech.
export type StellarAction = { question: string; answer: string };
export type StellarTurn = { id: number; revision: number; optIn: string };

export function stripStellarTags(text: string): string {
    if (!/STELLAR/i.test(text)) return text;
    // Also hide incomplete or multiline output. Discard the rest of a malformed
    // directive line so embedded [[SEARCH:...]] etc. cannot reach tool scanners.
    return text.replace(/\[\[[ \t]*STELLAR\b[ \t]*[:：]?(?:[^\[\]]*?\]\]|[^\r\n]*(?:\r?\n[ \t]*["{}][^\r\n]*)*)/gi, '');
}

export function parseStellarAction(input:unknown): StellarAction | undefined {
    if (!input || typeof input !== 'object') return;
    const { question, answer } = input as StellarAction;
    if (typeof question !== 'string' || typeof answer !== 'string'
        || !question.trim() || !answer.trim() || question.length > 80 || answer.length > 180
        || question.trim() === '你的疑问' || answer.trim() === '一句有趣的解读'
        || /[\u0000-\u001f[\]<>]/.test(question+answer)) return;
    return {question:question.trim(),answer:answer.trim()};
}

export function extractStellarAction(text:string):StellarAction | undefined {
    if (!/\[\[\s*STELLAR\b/i.test(text)) return;
    const visible = text
        .replace(/<(think|thinking|thought|译文|字幕|翻译|原文|语音|語音)>[\s\S]*?(?:<\/\1>|$)/gi, '')
        .replace(/\[html\][\s\S]*?(?:\[\/html\]|$)/gi, '')
        .replace(/\[\[(?:FS_)?DIARY_START[\s\S]*?(?:\[\[(?:FS_)?DIARY_END\]\]|$)/gi, '')
        .replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g, '');
    const tag = /^[ \t]*\[\[[ \t]*STELLAR[ \t]*[:：][ \t]*([^\r\n[\]]{1,1024})\]\][ \t]*$/im.exec(visible);
    if (!tag) return;
    try { return parseStellarAction(JSON.parse(tag[1])); }
    catch { return; }
}
