// Spec 119: `<forge-rich-text>` under real server rendering — no browser globals, markup stays text, unsafe
// links never reach the serialized HTML.
import '@angular/compiler';
import '@angular/platform-server/init';
import { describe, expect, it } from 'vitest';
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';
import { ForgeRichTextComponent } from './rich-text.component.js';

const t = (text: string, marks: Record<string, true> = {}) => ({ type: 'text', text, ...marks });
const CONTENT = [
  { type: 'heading', level: 2, children: [t('</h2><script>alert("ssr")</script>')] },
  {
    type: 'paragraph',
    children: [
      t('bold', { bold: true }),
      { type: 'link', href: 'javascript:alert(1)', children: [t('bad')] },
      { type: 'link', href: 'https://example.com/?a=1&b=2', newTab: true, children: [t('good')] }
    ]
  },
  { type: 'image', collection: 'media', id: '"><svg onload=alert(1)>', alt: '<b>alt</b>' },
  { type: 'callout', children: [t('<iframe src=x>')] }
];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [ForgeRichTextComponent],
  template: `<forge-rich-text [content]="content" [resolveImage]="resolve" />`
})
class Root {
  readonly content = CONTENT;
  readonly resolve = () => ({ src: '/files/a.png' });
}

describe('<forge-rich-text> on the server', () => {
  it('renders escaped, link-safe HTML', async () => {
    const html = await renderApplication(
      (context) =>
        bootstrapApplication(
          Root,
          { providers: [provideZonelessChangeDetection(), provideServerRendering()] },
          context
        ),
      { document: '<html><body><app-root></app-root></body></html>', url: '/' }
    );
    expect(html).toContain('<strong');
    expect(html).toContain('&lt;/h2&gt;&lt;script&gt;alert("ssr")&lt;/script&gt;');
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="https://example.com/?a=1&amp;b=2"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toMatch(/<svg|<iframe|<b>alt/);
    expect(html).toContain('alt="&lt;b&gt;alt&lt;/b&gt;"');
    expect(html).toContain('data-forge-unknown');
  });
});
