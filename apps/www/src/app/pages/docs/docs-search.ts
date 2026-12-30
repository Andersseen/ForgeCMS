/** Searching the docs in the browser (spec 129): plain functions over the sections the build extracted. */

/** One `h2`/`h3` of an article, or its introduction (`heading` and `anchor` empty). */
export interface DocsSearchSection {
  readonly slug: string;
  /** The article's title. */
  readonly page: string;
  readonly heading: string;
  readonly anchor: string;
  readonly text: string;
}

export interface DocsSearchResult {
  readonly section: DocsSearchSection;
  /** The part of the text around the first word found. */
  readonly excerpt: string;
}

/** Lower case and without accents, so "coleccion" finds "Colección". Keeps the length of the text. */
export function fold(text: string): string {
  return Array.from(text, (char) => {
    const base = char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    return base.length === char.length ? base : char;
  }).join('');
}

const EXCERPT = 150;

function excerptAround(text: string, at: number): string {
  if (text.length <= EXCERPT) return text;
  const from = at <= 50 ? 0 : text.indexOf(' ', at - 50) + 1;
  const to = from + EXCERPT >= text.length ? text.length : text.lastIndexOf(' ', from + EXCERPT);
  return `${from > 0 ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`;
}

/**
 * The sections that contain every word of the query, best first: a word in the article's title or in the heading
 * counts more than one in the text. A one-letter query finds nothing.
 */
export function searchDocs(
  sections: readonly DocsSearchSection[],
  query: string,
  limit = 8
): DocsSearchResult[] {
  const words = fold(query)
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.join('').length < 2) return [];

  const found: { section: DocsSearchSection; score: number; at: number }[] = [];
  for (const section of sections) {
    const page = fold(section.page);
    const heading = fold(section.heading);
    const text = fold(section.text);
    let score = 0;
    let at = -1;
    const all = words.every((word) => {
      const inText = text.indexOf(word);
      if (at < 0) at = inText;
      // The title belongs to the whole article: only its introduction ranks for it.
      const inPage = page.includes(word);
      const inHeading = heading.includes(word);
      if (inHeading) score += heading === word ? 14 : 8;
      if (inPage) score += section.anchor === '' ? (page.startsWith(word) ? 16 : 10) : 1;
      if (inText >= 0) score += 2;
      return inText >= 0 || inPage || inHeading;
    });
    if (all && score > words.length) found.push({ section, score, at: Math.max(at, 0) });
  }
  return found
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ section, at }) => ({ section, excerpt: excerptAround(section.text, at) }));
}
