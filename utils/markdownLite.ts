/**
 * Small, safe Markdown subset for model-generated reading notes.
 *
 * This deliberately returns tokens instead of HTML. The caller can render the
 * tokens with React elements, so model text never becomes executable markup.
 */
export type MarkdownInlineToken = {
    kind: 'text' | 'bold' | 'italic' | 'code';
    text: string;
};

/** Models sometimes escape Markdown punctuation as \\*\\* or \\_. */
export function normalizeMarkdownEscapes(value: string): string {
    return value.replace(/\\([\\*_`])/g, '$1');
}

function plainText(value: string): string {
    // A dangling marker should not leak into the reading when the model emits
    // an incomplete Markdown pair at the end of a response.
    return value.replace(/\*\*/g, '').replace(/__/g, '');
}

/** Parse the inline subset used by AstrologyApp without injecting HTML. */
export function parseMarkdownInline(value: string): MarkdownInlineToken[] {
    let rest = normalizeMarkdownEscapes(value);
    const tokens: MarkdownInlineToken[] = [];
    let safety = 0;

    while (rest.length > 0 && safety++ < 200) {
        const candidates: Array<{ kind: MarkdownInlineToken['kind']; index: number; length: number; text: string }> = [];
        const code = rest.match(/`([^`\n]+)`/);
        if (code?.index !== undefined) candidates.push({ kind: 'code', index: code.index, length: code[0].length, text: code[1] });

        const boldStar = rest.match(/\*\*([^*\n]+)\*\*/);
        if (boldStar?.index !== undefined) candidates.push({ kind: 'bold', index: boldStar.index, length: boldStar[0].length, text: boldStar[1] });
        const boldUnderscore = rest.match(/__([^_\n]+)__/);
        if (boldUnderscore?.index !== undefined) candidates.push({ kind: 'bold', index: boldUnderscore.index, length: boldUnderscore[0].length, text: boldUnderscore[1] });

        // Avoid lookbehind so this also works in older mobile WebViews.
        const italicStar = rest.match(/(^|[^*])\*([^*\n]+)\*(?!\*)/);
        if (italicStar?.index !== undefined) {
            const offset = italicStar[1].length;
            candidates.push({ kind: 'italic', index: italicStar.index + offset, length: italicStar[0].length - offset, text: italicStar[2] });
        }
        const italicUnderscore = rest.match(/(^|[^_])_([^_\n]+)_(?!_)/);
        if (italicUnderscore?.index !== undefined) {
            const offset = italicUnderscore[1].length;
            candidates.push({ kind: 'italic', index: italicUnderscore.index + offset, length: italicUnderscore[0].length - offset, text: italicUnderscore[2] });
        }

        if (candidates.length === 0) {
            const text = plainText(rest);
            if (text) tokens.push({ kind: 'text', text });
            break;
        }

        candidates.sort((a, b) => a.index - b.index);
        const first = candidates[0];
        if (first.index > 0) {
            const text = plainText(rest.slice(0, first.index));
            if (text) tokens.push({ kind: 'text', text });
        }
        tokens.push({ kind: first.kind, text: first.text });
        rest = rest.slice(first.index + first.length);
    }

    return tokens;
}
