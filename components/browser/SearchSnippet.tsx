import React from 'react';

interface SearchResult {
  url: string;
  hostname: string;
  title: string;
  description: string;
  age: string;
  profile: { name: string; img: string };
  thumbnail: { src: string };
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === 'string' ? value : '';

function webUrl(value: unknown): URL | undefined {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return;
  try {
    const url = new URL(value);
    if (url.hostname) return url;
  } catch {
    // Skip malformed results without dropping the rest of the page.
  }
}

export function readSearchResults(data: unknown): SearchResult[] {
  const rows = record(record(data).web).results;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => {
    const result = record(row);
    const url = webUrl(result.url);
    if (!url) return [];
    const profile = record(result.profile);
    return [{
      url: url.href,
      hostname: url.hostname,
      title: text(result.title) || url.hostname,
      description: text(result.description),
      age: text(result.age),
      profile: { name: text(profile.name), img: webUrl(profile.img)?.href || '' },
      thumbnail: { src: webUrl(record(result.thumbnail).src)?.href || '' },
    }];
  });
}

const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: '\u00a0',
};

// Treat all provider text as text. Only exact, attribute-free highlights become React elements.
export function SearchSnippet({ description }: { description: string }) {
  let depth = 0;
  return <span>{description.split(/(<\/?(?:b|strong)>)/i).map((part, index) => {
    if (index % 2) {
      depth = part[1] === '/' ? Math.max(0, depth - 1) : depth + 1;
      return null;
    }
    const value = part.replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, name: string) => entities[name]);
    return depth ? <strong key={index}>{value}</strong> : value;
  })}</span>;
}
