import { describe, expect, it } from 'vitest';
import english from 'virtual:docs-search/en';
import spanish from 'virtual:docs-search/es';
import { sectionsOf } from '../../../../vite-plugins/docs-search-index';
import { fold, searchDocs } from './docs-search';

const first = (query: string, sections = english) => {
  const section = searchDocs(sections, query)[0]?.section;
  return section && `${section.slug}#${section.anchor}`;
};

describe('docs search index', () => {
  it('splits an article at its headings, with the ids the page has and readable text', () => {
    const source =
      '---\ntitle: Uploads\ndescription: Files.\n---\n\nIntro.\n\n## Limits & delivery\n\n`Promise<Post>` and **bold**.\n\n### Again\n\n```ts\nconst a = 1;\n```\n';
    expect(sectionsOf('uploads', source)).toEqual([
      { slug: 'uploads', page: 'Uploads', heading: '', anchor: '', text: 'Files. Intro.' },
      {
        slug: 'uploads',
        page: 'Uploads',
        heading: 'Limits & delivery',
        anchor: 'limits--delivery',
        text: 'Promise<Post> and bold.'
      },
      {
        slug: 'uploads',
        page: 'Uploads',
        heading: 'Again',
        anchor: 'again',
        text: 'const a = 1;'
      }
    ]);
  });

  it('covers every article', () => {
    expect(new Set(english.map((section) => section.slug)).size).toBeGreaterThan(25);
    expect(spanish.some((section) => section.slug === 'angular-quickstart')).toBe(true);
  });
});

describe('docs search', () => {
  it('puts the article or section named by the query first', () => {
    expect(first('version history')).toMatch(/#version-history$/);
    expect(first('uploads')).toBe('uploads#');
    expect(first('localization')).toBe('collections#localization');
  });

  it('finds an API name written in code', () => {
    expect(searchDocs(english, 'UPLOAD_PRESETS').length).toBeGreaterThan(0);
  });

  it('needs every word, ignores case and accents, and shows where the word is', () => {
    expect(searchDocs(english, 'drafts zzzznothing')).toEqual([]);
    expect(searchDocs(english, 'd')).toEqual([]);
    expect(searchDocs(english, '   ')).toEqual([]);
    expect(fold('Colección')).toBe('coleccion');
    expect(searchDocs(spanish, 'coleccion').length).toBeGreaterThan(0);
    const [result] = searchDocs(
      [{ slug: 'a', page: 'A', heading: '', anchor: '', text: `${'word '.repeat(60)}needle end` }],
      'needle'
    );
    expect(result?.excerpt).toContain('needle');
    expect(result?.excerpt.startsWith('…')).toBe(true);
  });
});
