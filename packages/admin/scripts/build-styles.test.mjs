// The published stylesheet (spec 122): complete enough to need no Tailwind in the host, and unable to
// match anything in the host's own pages.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';
import postcss from 'postcss';
import { ADMIN_CLASS, buildAdminStyles, scopeSelector } from './build-styles.mjs';

const sourceDir = join(import.meta.dirname, '..', 'src');
let root;

before(async () => {
  root = postcss.parse(await buildAdminStyles());
});

const isKeyframe = (rule) => rule.parent?.type === 'atrule' && rule.parent.name === 'keyframes';

describe('@forge-cms/admin/styles.css', () => {
  it('only matches elements of the admin, apart from the margin of a page it fills', () => {
    const leaks = [];
    root.walkRules((rule) => {
      if (isKeyframe(rule)) return;
      leaks.push(...rule.selectors.filter((s) => !/\.forge-admin(?![\w-])/.test(s)));
    });
    assert.deepEqual(leaks, [':where(body:has(forge-admin-layout, forge-sign-in, forge-sign-up))']);
  });

  it('has no cascade layer (an unlayered host rule would beat it) and no generic keyframes', () => {
    const names = [];
    root.walkAtRules((rule) => {
      if (rule.name === 'layer' || rule.name === 'import') names.push(rule.toString().slice(0, 60));
      if (rule.name === 'keyframes' && !rule.params.startsWith('forge-admin-'))
        names.push(rule.params);
    });
    assert.deepEqual(names, []);
  });

  it('carries the utilities of the admin and Volt, and every Volt palette and style', () => {
    const css = root.toString();
    for (const expected of [
      '.forge-admin .h-dvh',
      '.forge-admin .bg-primary',
      '.forge-admin .sr-only',
      '--primary:',
      ...['ember', 'sage', 'dusk', 'glacier'].map((name) => `[data-color=${name}]`),
      ...['soft', 'brutal', 'ghost', 'retro'].map((name) => `[data-style=${name}]`)
    ]) {
      assert.ok(css.includes(expected), `missing ${expected}`);
    }
  });

  it('every component carries the class the stylesheet is scoped to', () => {
    const missing = [];
    for (const name of readdirSync(sourceDir)) {
      if (!name.endsWith('.ts') || name.includes('.test')) continue;
      const source = readFileSync(join(sourceDir, name), 'utf8');
      if (!/^ {2}selector: 'forge-/m.test(source)) continue;
      if (!source.includes(`host: { class: '${ADMIN_CLASS}' }`)) missing.push(name);
    }
    assert.deepEqual(missing, []);
  });
});

describe('scopeSelector', () => {
  const outermost = ':where(.forge-admin):not(:where(.forge-admin) *)';

  const cases = [
    [':root', [outermost]],
    ['body', [outermost]],
    ['.dark', [`:where(.dark) ${outermost}`]],
    [':root[data-style=soft]', [`:where(:root[data-style=soft]) ${outermost}`]],
    [
      '[data-density=compact]',
      [`:where([data-density=compact]) ${outermost}`, '.forge-admin [data-density=compact]']
    ],
    ['.dark [data-volt-theme]', ['.dark .forge-admin [data-volt-theme]']],
    ['*', ['.forge-admin', '.forge-admin *']],
    ['.flex', ['.forge-admin .flex']]
  ];
  for (const [selector, expected] of cases) {
    it(selector, () => assert.deepEqual(scopeSelector(selector), expected));
  }
});
