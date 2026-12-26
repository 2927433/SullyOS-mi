import { describe, expect, it } from 'vitest';
import { parseMarkdownInline } from './markdownLite';

describe('markdownLite', () => {
    it('parses bold, italic and code without leaving markers', () => {
        expect(parseMarkdownInline('**粗体**、*斜体*、`代码`')).toEqual([
            { kind: 'bold', text: '粗体' },
            { kind: 'text', text: '、' },
            { kind: 'italic', text: '斜体' },
            { kind: 'text', text: '、' },
            { kind: 'code', text: '代码' },
        ]);
    });

    it('accepts escaped Markdown punctuation from model output', () => {
        expect(parseMarkdownInline('\\*\\*标题\\*\\*')).toEqual([{ kind: 'bold', text: '标题' }]);
    });

    it('removes incomplete bold markers instead of showing raw punctuation', () => {
        expect(parseMarkdownInline('结论 **')).toEqual([{ kind: 'text', text: '结论 ' }]);
    });
});
