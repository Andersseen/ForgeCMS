// The documentation checks must fail on the defect they exist to catch (spec 091). `pnpm test:scripts`.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  INTERNAL_REFERENCES,
  anchorsOf,
  checkAgentKitDocs,
  mentionsWithoutLabel,
  registeredTools,
  checkLinks,
  checkReference,
  checkSnippets,
  checkStalePhrases,
  headingSlug
} from './docs/lib.mjs';
import { guideSteps } from './docs/guide-steps.mjs';

function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'forge-docs-test-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

test('heading slugs follow the GitHub rule', () => {
  assert.equal(headingSlug('`@forge-cms/core`'), 'forge-cmscore');
  assert.equal(headingSlug('Dates & times (v2)'), 'dates--times-v2');
  assert.deepEqual([...anchorsOf('# A\n## A\n```\n# no\n```\n<a id="x"></a>')].sort(), [
    'a',
    'a-1',
    'x'
  ]);
});

test('a broken relative link, a missing anchor and a missing website page are reported', () => {
  const root = tree({
    'README.md':
      '[ok](docs/a.md#real) [gone](docs/missing.md) [bad](docs/a.md#nope) [site](/docs/nope) [site-ok](/docs/page#top)',
    'docs/a.md': '# Real\n',
    'apps/www/src/content/docs/page.md': '---\ntitle: P\n---\n# Top\n'
  });
  const { failures } = checkLinks({ root, files: [join(root, 'README.md')] });
  assert.equal(failures.length, 3);
  assert.match(failures.join('\n'), /missing\.md/);
  assert.match(failures.join('\n'), /#nope/);
  assert.match(failures.join('\n'), /\/docs\/nope/);
});

test('a repository link to a deleted path fails and external links are only reported', () => {
  const root = tree({
    'README.md':
      '[x](https://github.com/Andersseen/ForgeCMS/blob/main/gone.ts) [e](https://example.com/a)\n```\n[skip](nowhere.md)\n```'
  });
  const result = checkLinks({ root, files: [join(root, 'README.md')] });
  assert.equal(result.failures.length, 1);
  assert.deepEqual(result.external, ['https://example.com/a']);
});

test('a drifted snippet is reported and an identical one passes', () => {
  const root = tree({
    'docs/examples/a.ts': 'export const a = 1;\n',
    'ok.md': '<!-- snippet: docs/examples/a.ts -->\n```ts\nexport const a = 1;\n```\n',
    'drift.md': '<!-- snippet: docs/examples/a.ts -->\n```ts\nexport const a = 2;\n```\n',
    'orphan.md': '<!-- snippet: docs/examples/a.ts -->\nno fence here\n'
  });
  assert.equal(checkSnippets({ root, files: [join(root, 'ok.md')] }).failures.length, 0);
  assert.match(checkSnippets({ root, files: [join(root, 'drift.md')] }).failures[0], /drifted/);
  assert.match(
    checkSnippets({ root, files: [join(root, 'orphan.md')] }).failures[0],
    /not followed/
  );
});

test('the reference must cover every entry point and not misattribute an export', () => {
  const baselines = {
    '@forge-cms/core': ['defineCollection'],
    '@forge-cms/runtime': ['handleList']
  };
  const good =
    '## `@forge-cms/core`\nUse `defineCollection`.\n## `@forge-cms/runtime`\nUse `handleList`.\n';
  assert.equal(checkReference({ markdown: good, baselines }).failures.length, 0);
  const missing = '## `@forge-cms/core`\nUse `defineCollection`.\n';
  assert.match(
    checkReference({ markdown: missing, baselines }).failures[0],
    /no section for @forge-cms\/runtime/
  );
  const wrong = '## `@forge-cms/core`\nUse `handleList`.\n## `@forge-cms/runtime`\n`handleList`\n';
  assert.match(checkReference({ markdown: wrong, baselines }).failures[0], /handleList/);
});

test('stale claims are caught', () => {
  const root = tree({ 'a.md': 'Early design phase\nfine line\nNothing published yet.' });
  assert.equal(checkStalePhrases({ root, files: [join(root, 'a.md')] }).failures.length, 2);
});

test('mentionsWithoutLabel flags an unlabelled mention of the agent kit', () => {
  const doc = '@forge-cms/agent is great.\n\nThe @forge-cms/agent package is experimental.';
  assert.equal(mentionsWithoutLabel(doc, '@forge-cms/agent').length, 1);
});

test('registeredTools reads the tool names from the server source', () => {
  assert.deepEqual(
    registeredTools("server.registerTool(\n    'forge_a',\n {});\nx.registerTool('forge_b', {})"),
    ['forge_a', 'forge_b']
  );
});

test('checkAgentKitDocs fails when a documented tool does not exist and when a skill is unlisted', () => {
  const root = tree({
    'packages/agent/src/server.ts': "server.registerTool('forge_real', {});",
    'packages/agent/skills/forgecms-x/SKILL.md':
      '---\nname: forgecms-x\ndescription: x\n---\nUse forge_fake and @forge-cms/core/src/x.',
    'packages/agent/package.json': '{"name":"@forge-cms/agent"}',
    'apps/www/src/content/docs/agent-kit.md': 'forge_real forge_ghost',
    'docs/REFERENCE.md': 'forge_real',
    'packages/agent/README.md': 'forge_real',
    'apps/www/src/content/docs/analytics.md': 'no banner'
  });
  const { failures } = checkAgentKitDocs({ root });
  const text = failures.join('\n');
  assert.match(text, /forge_ghost/);
  assert.match(text, /forge_fake/);
  assert.match(text, /does not list the skill|agent-kit\.md does not list/);
  assert.match(text, /src\/ or dist\/|not a public specifier/);
  assert.match(text, /Experimental banner/);
});

test('a guide becomes the steps a reader performs, in order (spec 124)', () => {
  const guide = [
    '```sh\nnpm install x\n```',
    '<!-- snippet: docs/examples/app/src/[...a].ts -->\n\n```ts\nexport {};\n```',
    '```json\n// tsconfig.json (add)\n{ "a": 1 }\n```',
    '```txt\nexpected output\n```',
    '```ts\n// only an illustration\n```'
  ].join('\n\ntext\n\n');
  assert.deepEqual(guideSteps(guide), [
    { kind: 'run', code: 'npm install x' },
    { kind: 'write', path: 'src/[...a].ts', code: 'export {};' },
    { kind: 'merge', path: 'tsconfig.json', code: '{ "a": 1 }' }
  ]);
});

test('public texts carry no spec number and no deployment hostname (spec 125)', () => {
  const root = tree({
    'README.md':
      'Uploads (spec 016)\nhttps://forge-cms.pages.dev/docs\nhttps://forgecms.dev/docs\n[design](docs/specs/016-x.md)'
  });
  const { failures } = checkStalePhrases({
    root,
    files: [join(root, 'README.md')],
    phrases: INTERNAL_REFERENCES
  });
  assert.equal(failures.length, 2);
});
