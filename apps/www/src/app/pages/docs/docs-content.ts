import { PendingTasks, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { injectContentFilesMap, parseRawContentFile } from '@analogjs/content';
import { distinctUntilChanged, map, of, switchMap, type Observable } from 'rxjs';
import type { DocsFrontmatter } from './docs-nav';

export interface DocsArticle {
  readonly slug: string;
  readonly attributes: Partial<DocsFrontmatter>;
  /** HTML: the markdown was rendered and highlighted at build time. */
  readonly content: string;
}

/**
 * The article named by the route's `:slug`, read from `src/content/<contentPath>/<slug>.md`.
 *
 * Used instead of Analog's `injectContent`, which (2.x) opens a pending task in the browser and never
 * closes it: the app then never becomes stable, and Angular's router does no scrolling at all until it
 * is, so "On this page" links and "back" did nothing on a docs page opened directly.
 */
export function injectDocsArticle(contentPath: string): Observable<DocsArticle> {
  const files = injectContentFilesMap();
  const tasks = inject(PendingTasks);

  return inject(ActivatedRoute).paramMap.pipe(
    map((params) => params.get('slug') ?? ''),
    distinctUntilChanged(),
    switchMap((slug) => {
      const suffix = `/content/${contentPath}/${slug}.md`;
      const load = Object.entries(files).find(([path]) => path.endsWith(suffix))?.[1];
      if (!load) return of({ slug, attributes: {}, content: '' });
      const done = tasks.add();
      return load()
        .then((file) => {
          const { attributes, content } = readFile(file);
          return { slug, attributes, content: pageAnchors(content, `/${contentPath}/${slug}`) };
        })
        .finally(done);
    })
  );
}

/**
 * Points an article's `[text](#section)` links at the article itself. The site has `<base href="/">`, so a bare
 * `#version-history` meant `/#version-history`: the link left the docs for the home page (spec 129).
 */
export function pageAnchors(html: string, path: string): string {
  return html.replaceAll(/(<a\b[^>]*\shref=")#/g, `$1${path}#`);
}

function readFile(
  file: string | { default: string; metadata: DocsFrontmatter }
): Omit<DocsArticle, 'slug'> {
  if (typeof file !== 'string') return { attributes: file.metadata, content: file.default };
  return parseRawContentFile<DocsFrontmatter>(file);
}
