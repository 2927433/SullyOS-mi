import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { readSearchResults, SearchSnippet } from '../components/browser/SearchSnippet';

const render = (description: string) => renderToStaticMarkup(React.createElement(SearchSnippet, { description }));

describe('浏览器搜索摘要', () => {
  it('只把无属性的加粗标记转换成元素，实体只解码一次', () => {
    expect(render('A &amp; <B>星空</B> &lt;b&gt;<strong>abc</strong>')).toBe(
      '<span>A &amp; <strong>星空</strong> &lt;b&gt;<strong>abc</strong></span>',
    );
    expect(render('<em>文字</em><b class="x">词</b>')).toBe(
      '<span>&lt;em&gt;文字&lt;/em&gt;&lt;b class=&quot;x&quot;&gt;词</span>',
    );
  });
  it('逐项过滤不完整的搜索结果和不适用的网址', () => {
    const rows = readSearchResults({ web: { results: [
      null, {}, { url: 'relative' }, { url: 'file:///tmp/test' },
      { url: 'https://example.org/a', description: {}, profile: { name: 1, img: 'data:,' } },
      { url: 'https://example.org/b', title: 'B', description: '摘要' },
    ] } });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ hostname: 'example.org', description: '', profile: { name: '', img: '' } });
    expect(rows[1].description).toBe('摘要');
    expect(readSearchResults(null)).toEqual([]);
  });
});
