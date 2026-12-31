import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Marked } from 'marked';
import { gfmHeadingId } from 'marked-gfm-heading-id';
import type { Plugin } from 'vite';
import type { DocsSearchSection } from '../src/app/pages/docs/docs-search';

/**
 * `virtual:docs-search/<locale>`: every section of that locale's docs articles as plain text (spec 129). It is a
 * lazy chunk that the browser loads when the reader first uses the search, so a page costs nothing more until then,
 * and no search service is involved.
 */
const PREFIX = 'virtual:docs-search/';

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', amp: '&', '#39': "'" };

function plainText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?(?:code|strong|em|a|del)\b[^>]*>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(lt|gt|quot|amp|#39);/g, (_, name: string) => ENTITIES[name] ?? ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Splits one article at its `h2`/`h3`, with the same heading ids the rendered page has. */
export function sectionsOf(slug: string, source: string): DocsSearchSection[] {
  const [, head = '', body = ''] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source) ?? [];
  const page = /^title: (.*)$/m.exec(head)?.[1]?.replace(/^(['"])(.*)\1$/, '$2') ?? slug;
  const description = /^description: (.*)$/m.exec(head)?.[1] ?? '';
  const html = new Marked(gfmHeadingId()).parse(body, { async: false });
  const parts = html.split(/<h[23] id="([^"]+)">([\s\S]*?)<\/h[23]>/);
  const sections: DocsSearchSection[] = [
    { slug, page, heading: '', anchor: '', text: plainText(`${description} ${parts[0] ?? ''}`) }
  ];
  for (let i = 1; i < parts.length; i += 3) {
    sections.push({
      slug,
      page,
      heading: plainText(parts[i + 1] ?? ''),
      anchor: parts[i] ?? '',
      text: plainText(parts[i + 2] ?? '')
    });
  }
  return sections;
}

export function docsSearchIndex(): Plugin {
  let root = '';
  return {
    name: 'forge-docs-search-index',
    configResolved(config) {
      root = config.root;
    },
    resolveId: (id) => (id.startsWith(PREFIX) ? `\0${id}` : undefined),
    load(id) {
      if (!id.startsWith(`\0${PREFIX}`)) return undefined;
      const locale = id.slice(PREFIX.length + 1);
      const directory = resolve(root, 'src/content', locale === 'en' ? 'docs' : `${locale}/docs`);
      const files = existsSync(directory)
        ? readdirSync(directory).filter((name) => name.endsWith('.md'))
        : [];
      const sections = files.flatMap((name) => {
        const path = resolve(directory, name);
        this.addWatchFile(path);
        return sectionsOf(name.slice(0, -3), readFileSync(path, 'utf8'));
      });
      return `export default ${JSON.stringify(sections)};`;
    }
  };
}
