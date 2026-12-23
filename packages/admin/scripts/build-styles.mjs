// Compiles `src/styles.css` into the stylesheet published as `@forge-cms/admin/styles.css` (spec 122).
//
// Two steps: Tailwind compiles the utilities the admin and Volt UI use, then every rule is scoped to the
// `forge-admin` class that every admin component puts on its own element. Without the second step Tailwind's reset, its `.hidden`/`.flex`
// utilities and theme names such as `--primary` or `--font-sans` would restyle the host's pages.
//
// The result has no cascade layers on purpose: a host's plain `button {}` rule would beat every layered
// rule. Unlayered and scoped, admin rules win inside the admin and match nothing outside it.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwind from '@tailwindcss/postcss';
import postcss from 'postcss';

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = join(packageDir, 'src');

/** The class every admin component puts on its own element. */
export const ADMIN_CLASS = 'forge-admin';

/** Components that fill the window: the host page's default body margin would shift them. */
const FULL_PAGE = ['forge-admin-layout', 'forge-sign-in', 'forge-sign-up'];

const INSIDE = `.${ADMIN_CLASS}`;
/** The outermost admin element, with no specificity: a host's `.forge-admin { --primary: … }` wins. */
const OUTERMOST = `:where(${INSIDE}):not(:where(${INSIDE}) *)`;

/**
 * Rewrites one selector so it only matches inside the admin.
 *
 * - page-level selectors (`:root`, `html`, `body`) move to the outermost admin element;
 * - theme switches (`.dark`, `[data-color]`, `[data-style]`, `[data-density]`) stay on whatever ancestor
 *   carries them (Volt sets them on `<html>`) and apply to the outermost admin element;
 * - everything else becomes a descendant of an admin element.
 */
export function scopeSelector(selector) {
  if (/^(:root|:host|html|body)$/.test(selector)) return [OUTERMOST];
  if (/^(:root|\.dark)?(\[data-(color|style|density)=[^\]]+\])?$/.test(selector)) {
    const nested = selector.startsWith('[') ? [`${INSIDE} ${selector}`] : [];
    return [`:where(${selector}) ${OUTERMOST}`, ...nested];
  }
  if (selector === '*') return [INSIDE, `${INSIDE} *`];
  // `.dark` is on `<html>`, above the admin element, not below it.
  if (selector.startsWith('.dark ')) return [`.dark ${INSIDE} ${selector.slice('.dark '.length)}`];
  return [`${INSIDE} ${selector}`];
}

/** PostCSS plugin: removes cascade layers, scopes every selector and prefixes every `@keyframes` name. */
export function scopeToAdmin() {
  return {
    postcssPlugin: 'forge-admin-scope',
    OnceExit(root, { Rule }) {
      root.walkAtRules('layer', (layer) => {
        if (layer.nodes === undefined) layer.remove();
        else layer.replaceWith(layer.nodes);
      });

      const keyframes = new Set();
      root.walkAtRules('keyframes', (rule) => {
        keyframes.add(rule.params);
        rule.params = `${ADMIN_CLASS}-${rule.params}`;
      });
      root.walkDecls(/^(animation|animation-name|--animate-.+)$/, (declaration) => {
        declaration.value = declaration.value.replace(/^[\w-]+/, (name) =>
          keyframes.has(name) ? `${ADMIN_CLASS}-${name}` : name
        );
      });

      root.walkRules((rule) => {
        const parent = rule.parent;
        if (parent?.type === 'atrule' && parent.name === 'keyframes') return;
        if (parent?.type === 'rule') throw rule.error('nested rules must be flattened first');
        rule.selectors = [...new Set(rule.selectors.flatMap(scopeSelector))];
      });

      root.prepend(
        new Rule({ selector: `:where(body:has(${FULL_PAGE.join(', ')}))` }).append({
          prop: 'margin',
          value: '0'
        })
      );
    }
  };
}

export async function buildAdminStyles() {
  const from = join(sourceDir, 'styles.css');
  const plugins = [
    // `optimize` also flattens the nesting Tailwind emits, which the scoping step relies on.
    tailwind({ base: sourceDir, optimize: { minify: true } }),
    scopeToAdmin()
  ];
  const { css } = await postcss(plugins).process(readFileSync(from, 'utf8'), { from });
  return css;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const css = await buildAdminStyles();
  mkdirSync(join(packageDir, 'dist'), { recursive: true });
  writeFileSync(join(packageDir, 'dist', 'styles.css'), css);
  console.log(`dist/styles.css: ${(css.length / 1024).toFixed(1)} KB`);
}
