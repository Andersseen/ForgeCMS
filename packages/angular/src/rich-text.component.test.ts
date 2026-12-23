// @vitest-environment jsdom
// Spec 119: `<forge-rich-text>` renders stored rich text with Angular bindings only.
import '@angular/compiler';
import { afterEach, describe, expect, it } from 'vitest';
import { Component, input, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { ForgeRichTextComponent, type ForgeRichTextImageResolver } from './rich-text.component.js';
import type { RichTextNodeLike } from './richtext.js';

const t = (text: string, marks: Record<string, true> = {}) => ({ type: 'text', text, ...marks });
const p = (...children: unknown[]) => ({ type: 'paragraph', children });

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
afterEach(() => TestBed.resetTestingModule());

async function render(
  content: unknown,
  inputs: Record<string, unknown> = {}
): Promise<HTMLElement> {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(ForgeRichTextComponent);
  fixture.componentRef.setInput('content', content);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('<forge-rich-text>', () => {
  it('renders the profile: headings, marks, line breaks, quotes and nested lists', async () => {
    const el = await render([
      { type: 'heading', level: 3, children: [t('Title')] },
      p(
        t('a '),
        t('b', { bold: true, italic: true }),
        t(' '),
        t('c()', { code: true }),
        t('\nnext', { underline: true })
      ),
      { type: 'quote', children: [t('Q')] },
      {
        type: 'list',
        listType: 'bullet',
        children: [
          {
            type: 'listItem',
            children: [
              p(t('one')),
              {
                type: 'list',
                listType: 'number',
                children: [{ type: 'listItem', children: [p(t('1.1'))] }]
              }
            ]
          }
        ]
      }
    ]);
    expect(el.querySelector('h3')?.textContent?.trim()).toBe('Title');
    expect(el.querySelector('p strong em')?.textContent?.trim()).toBe('b');
    expect(el.querySelector('p code')?.textContent?.trim()).toBe('c()');
    expect(el.querySelector('p u br')).not.toBeNull();
    expect(el.querySelector('blockquote')?.textContent?.trim()).toBe('Q');
    expect(el.querySelector('ul > li > ol > li')?.textContent?.trim()).toBe('1.1');
  });

  it('adds no whitespace around runs, marks, links or line breaks', async () => {
    const el = await render([
      p(
        t('Use '),
        t('signal()', { code: true }),
        t(', then '),
        t('re', { bold: true }),
        t('run ('),
        { type: 'link', href: '/docs', children: [t('docs')] },
        t(').\nNext')
      )
    ]);
    expect(el.querySelector('p')?.textContent).toBe('Use signal(), then rerun (docs).Next');
    expect(el.querySelector('code')?.textContent).toBe('signal()');
    expect(el.querySelector('a')?.textContent).toBe('docs');
    expect(el.querySelectorAll('p br')).toHaveLength(1);
  });

  it('keeps markup as text and never creates elements from it', async () => {
    const el = await render([
      p(t('<script>alert(1)</script>')),
      p(t('<img src=x onerror=alert(1)>', { bold: true })),
      { type: 'heading', level: 2, children: [t('"><svg onload=alert(1)>')] }
    ]);
    expect(el.querySelector('script, img, svg')).toBeNull();
    expect(el.textContent).toContain('<script>alert(1)</script>');
    expect(el.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(el.innerHTML).toContain('&lt;script&gt;');
  });

  it('links safe hrefs, makes new-tab explicit, and renders unsafe links as plain text', async () => {
    const el = await render([
      p(
        { type: 'link', href: '/about', children: [t('about')] },
        { type: 'link', href: 'https://example.org', newTab: true, children: [t('ext')] },
        { type: 'link', href: 'javascript:alert(1)', children: [t('js')] },
        { type: 'link', href: ' JaVaScRiPt:alert(1)', children: [t('js2')] },
        { type: 'link', href: 'data:text/html,x', children: [t('data')] }
      )
    ]);
    const anchors = Array.from(el.querySelectorAll('a'));
    expect(anchors.map((a) => a.getAttribute('href'))).toEqual(['/about', 'https://example.org']);
    expect(anchors[0]?.hasAttribute('target')).toBe(false);
    expect(anchors[1]?.getAttribute('target')).toBe('_blank');
    expect(anchors[1]?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(
      Array.from(el.querySelectorAll('[data-forge-unsafe-link]')).map((s) => s.textContent?.trim())
    ).toEqual(['js', 'js2', 'data']);
    expect(el.innerHTML).not.toMatch(/javascript:|data:text/i);
  });

  it('honours a host href policy', async () => {
    const el = await render([p({ type: 'link', href: '/about', children: [t('about')] })], {
      hrefPolicy: { allowRelative: false }
    });
    expect(el.querySelector('a')).toBeNull();
  });

  it('resolves images through the host, marks decorative ones and shows unavailable images honestly', async () => {
    const resolver: ForgeRichTextImageResolver = ({ id }) =>
      id === 'gone' ? null : { src: `https://cdn.example/${id}.png`, width: 10, height: 5 };
    const el = await render(
      [
        { type: 'image', collection: 'media', id: 'a', alt: 'A room' },
        { type: 'image', collection: 'media', id: 'b', decorative: true },
        { type: 'image', collection: 'media', id: 'gone', alt: 'Lost' }
      ],
      { resolveImage: resolver }
    );
    const images = Array.from(el.querySelectorAll('img'));
    expect(images.map((i) => [i.getAttribute('src'), i.getAttribute('alt')])).toEqual([
      ['https://cdn.example/a.png', 'A room'],
      ['https://cdn.example/b.png', '']
    ]);
    expect(images[0]?.getAttribute('width')).toBe('10');
    const missing = el.querySelector('[data-forge-image-unavailable]');
    expect(missing?.getAttribute('aria-label')).toBe('Image unavailable: Lost');
  });

  it('shows unknown nodes as text, or through a host renderer', async () => {
    const plain = await render([{ type: 'callout', tone: 'x', children: [p(t('Careful'))] }]);
    expect(plain.querySelector('[data-forge-unknown]')?.getAttribute('data-type')).toBe('callout');
    expect(plain.querySelector('[data-forge-unknown]')?.textContent?.trim()).toBe('Careful');

    @Component({
      selector: 'test-callout',
      standalone: true,
      template: `<aside data-host-callout>{{ node().type }}:{{ inline() }}</aside>`
    })
    class CalloutComponent {
      readonly node = input.required<RichTextNodeLike>();
      readonly inline = input(false);
    }
    TestBed.resetTestingModule();
    const custom = await render(
      [{ type: 'callout', children: [] }, p({ type: 'mention', id: 'u1', text: '@ana' })],
      { nodeRenderer: CalloutComponent }
    );
    expect(
      Array.from(custom.querySelectorAll('[data-host-callout]')).map((n) => n.textContent)
    ).toEqual(['callout:false', 'mention:true']);
  });

  it('renders nothing for a value that is not a document', async () => {
    const el = await render({ type: 'paragraph' });
    expect(el.textContent?.trim()).toBe('');
  });
});
