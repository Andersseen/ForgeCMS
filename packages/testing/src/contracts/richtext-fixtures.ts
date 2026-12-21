/**
 * Rich-text documents every layer is tested against (spec 119): core's profile parser and render model, the
 * admin editor's engine round trip, and the adapter round trips (InMemory, libSQL, D1). Pure data — no
 * test runner imports — so it can be loaded anywhere, including a host's own tests.
 *
 * `blocks` is the expected classification of each top-level block by `parseRichTextProfile`;
 * `canonical` (when present) is what the editor writes for the document once every block is edited.
 * Without `canonical`, the content is already canonical.
 */
export interface RichTextFixture {
  name: string;
  description: string;
  content: unknown;
  /** Structurally valid (spec 015 rule). */
  valid: boolean;
  blocks?: readonly ('profile' | 'preserved')[];
  canonical?: unknown;
}

const t = (text: string, marks: Record<string, true> = {}) => ({ type: 'text', text, ...marks });
const p = (...children: unknown[]) => ({ type: 'paragraph', children });

export const RICHTEXT_FIXTURES: readonly RichTextFixture[] = [
  {
    name: 'legacy-simple-blocks',
    description: '1.0–1.5 shapes: `text` directly on the block.',
    content: [
      { type: 'paragraph', text: 'Hello world' },
      { type: 'heading', level: 2, text: 'Title' },
      { type: 'quote', text: '' }
    ],
    valid: true,
    blocks: ['profile', 'profile', 'profile'],
    canonical: [
      p(t('Hello world')),
      { type: 'heading', level: 2, children: [t('Title')] },
      { type: 'quote', children: [t('')] }
    ]
  },
  {
    name: 'block-editor-1-6',
    description: 'What the 1.6–1.10 simple block editor wrote.',
    content: [
      p(t('First paragraph.')),
      { type: 'heading', level: 2, children: [t('A heading')] },
      { type: 'quote', children: [t('Quoted\nacross lines')] },
      p(t(''))
    ],
    valid: true,
    blocks: ['profile', 'profile', 'profile', 'profile']
  },
  {
    name: 'marked-inline',
    description: 'Every mark alone and combined, in canonical key order.',
    content: [
      p(
        t('plain '),
        t('bold', { bold: true }),
        t(' '),
        t('italic', { italic: true }),
        t(' '),
        t('under', { underline: true }),
        t(' '),
        t('code()', { code: true }),
        t(' '),
        t('all', { bold: true, italic: true, underline: true, code: true })
      ),
      { type: 'heading', level: 3, children: [t('Heading '), t('three', { italic: true })] },
      { type: 'heading', level: 4, children: [t('Four')] }
    ],
    valid: true,
    blocks: ['profile', 'profile', 'profile']
  },
  {
    name: 'non-canonical-runs',
    description: 'Adjacent equal runs and empty leaves: editable, merged when the block is edited.',
    content: [p(t('a'), t(''), t('b'), t('c', { bold: true }), t('d', { bold: true }))],
    valid: true,
    blocks: ['profile'],
    canonical: [p(t('ab'), t('cd', { bold: true }))]
  },
  {
    name: 'nested-lists',
    description: 'Bulleted list with a numbered list nested two levels deep.',
    content: [
      {
        type: 'list',
        listType: 'bullet',
        children: [
          { type: 'listItem', children: [p(t('One'))] },
          {
            type: 'listItem',
            children: [
              p(t('Two')),
              {
                type: 'list',
                listType: 'number',
                children: [
                  { type: 'listItem', children: [p(t('Two.1'))] },
                  {
                    type: 'listItem',
                    children: [
                      p(t('Two.2 '), t('bold', { bold: true })),
                      {
                        type: 'list',
                        listType: 'bullet',
                        children: [{ type: 'listItem', children: [p(t('Deep'))] }]
                      }
                    ]
                  }
                ]
              }
            ]
          }
        ]
      },
      {
        type: 'list',
        listType: 'number',
        children: [{ type: 'listItem', children: [p(t('Solo'))] }]
      }
    ],
    valid: true,
    blocks: ['profile', 'profile']
  },
  {
    name: 'links',
    description: 'Absolute, relative, mailto and new-tab links, with marks inside.',
    content: [
      p(
        t('See '),
        { type: 'link', href: 'https://example.com/docs?a=1#b', children: [t('the docs')] },
        t(', '),
        { type: 'link', href: '/about', children: [t('about '), t('us', { bold: true })] },
        t(', '),
        { type: 'link', href: 'mailto:team@example.com', children: [t('mail')] },
        t(' or '),
        {
          type: 'link',
          href: 'https://example.org',
          newTab: true,
          children: [t('a new tab')]
        },
        t('.')
      )
    ],
    valid: true,
    blocks: ['profile']
  },
  {
    name: 'media-references',
    description:
      'Images as references to upload documents: described, decorative, not yet described.',
    content: [
      { type: 'image', collection: 'media', id: 'img-1', alt: 'A clinic waiting room' },
      { type: 'image', collection: 'media', id: 'img-2', decorative: true },
      { type: 'image', collection: 'media', id: 'img-3' },
      p(t('After the images.'))
    ],
    valid: true,
    blocks: ['profile', 'profile', 'profile', 'profile']
  },
  {
    name: 'unknown-custom-nodes',
    description: 'Host node types the editor does not know: preserved byte for byte.',
    content: [
      {
        type: 'callout',
        tone: 'warning',
        children: [p(t('Careful'))],
        meta: { createdBy: 'another-editor', nested: [1, 2, { deep: true }] }
      },
      { type: 'divider' },
      { type: 'embed', provider: 'video', url: 'https://video.example/watch?v=1' }
    ],
    valid: true,
    blocks: ['preserved', 'preserved', 'preserved']
  },
  {
    name: 'unknown-mark-properties',
    description: 'Known types with unknown keys or values: the whole block is preserved.',
    content: [
      p(t('red', { color: 'red' } as unknown as Record<string, true>)),
      { type: 'paragraph', align: 'center', children: [t('centered')] },
      p({ type: 'text', text: 'falsy mark', bold: false }),
      { type: 'heading', level: 2, id: 'anchor-1', children: [t('With id')] }
    ],
    valid: true,
    blocks: ['preserved', 'preserved', 'preserved', 'preserved']
  },
  {
    name: 'mixed-supported-and-unsupported',
    description: 'Editable blocks interleaved with preserved ones; order is kept.',
    content: [
      p(t('Intro')),
      { type: 'heading', level: 1, children: [t('H1 is not authored')] },
      {
        type: 'list',
        listType: 'bullet',
        children: [{ type: 'listItem', children: [t('inline item')] }]
      },
      { type: 'heading', level: 3, children: [t('Fine')] },
      { type: 'table', children: [{ type: 'row', children: [{ type: 'cell', text: '1' }] }] },
      p(t('Outro'))
    ],
    valid: true,
    blocks: ['profile', 'preserved', 'preserved', 'profile', 'preserved', 'profile']
  },
  {
    name: 'unsafe-links',
    description:
      'Stored links with executable or ambiguous URLs: preserved, never rendered as links.',
    content: [
      p({ type: 'link', href: 'javascript:alert(1)', children: [t('js')] }),
      p({ type: 'link', href: ' JaVaScRiPt:alert(1)', children: [t('mixed case')] }),
      p({ type: 'link', href: 'java\tscript:alert(1)', children: [t('tab')] }),
      p({
        type: 'link',
        href: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
        children: [t('data')]
      }),
      p({ type: 'link', href: '//evil.example', children: [t('protocol-relative')] }),
      p({ type: 'link', href: '/\\evil.example', children: [t('backslash')] })
    ],
    valid: true,
    blocks: ['preserved', 'preserved', 'preserved', 'preserved', 'preserved', 'preserved']
  },
  {
    name: 'inert-markup-payloads',
    description:
      'Markup in text and attributes is data: it renders as visible text, never as HTML.',
    content: [
      p(t('<script>alert(1)</script>')),
      p(t('<img src=x onerror=alert(1)>', { bold: true })),
      { type: 'heading', level: 2, children: [t('"><svg onload=alert(1)>')] },
      {
        type: 'image',
        collection: 'media',
        id: '"><svg onload=alert(1)>',
        alt: '<b onmouseover=alert(1)>'
      }
    ],
    valid: true,
    blocks: ['profile', 'profile', 'profile', 'profile']
  },
  {
    name: 'whitespace',
    description: 'Leading, trailing, repeated spaces, tabs and line breaks are preserved exactly.',
    content: [p(t('  two  spaces\tand a tab  ')), p(t('line one\nline two\n')), p(t(' '))],
    valid: true,
    blocks: ['profile', 'profile', 'profile']
  },
  {
    name: 'empty-document',
    description: 'No blocks.',
    content: [],
    valid: true,
    blocks: []
  },
  {
    name: 'malformed-not-array',
    description: 'A single node instead of a document.',
    content: { type: 'paragraph', children: [] },
    valid: false
  },
  {
    name: 'malformed-missing-type',
    description: 'A node without a type.',
    content: [{ children: [] }],
    valid: false
  },
  {
    name: 'malformed-text',
    description: 'A text leaf whose text is not a string.',
    content: [p({ type: 'text', text: 42 })],
    valid: false
  }
];
