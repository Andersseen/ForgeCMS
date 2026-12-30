import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadChromium } from './ssr-consumer/shared.mjs';

/**
 * Reads the official site as a visitor does, through its public domain (spec 129).
 *
 *   node scripts/verify-public-site.mjs
 *   PUBLIC_SITE_ORIGIN=http://127.0.0.1:4173 node scripts/verify-public-site.mjs
 *
 * Cloudflare's "Email Address Obfuscation" took `@forge-cms/agent@1.11.0` for an e-mail address: without JavaScript
 * the command read "[email protected]" and with it the version came out twice. Only the public domain goes through
 * that rewriting, never `forge-cms.pages.dev`, so no build and no other check could see it. Every command below must
 * be in the page exactly as written, in the raw HTML, in a browser without JavaScript and in one with it.
 */

const { version } = JSON.parse(
  readFileSync(new URL('../packages/core/package.json', import.meta.url), 'utf8')
);

const INSTALL =
  'pnpm add @forge-cms/core @forge-cms/runtime @forge-cms/db @forge-cms/auth @forge-cms/storage';
const AGENT = `pnpm add -D @forge-cms/agent@${version}`;
const ACCOUNT = '"email":"admin@example.com"';

/** `commands` fill a whole `<code>` element; `texts` are part of one. */
export const PAGES = [
  { path: '/', commands: [INSTALL] },
  { path: '/es', commands: [INSTALL] },
  { path: '/agent-kit', commands: [AGENT] },
  { path: '/es/agent-kit', commands: [AGENT] },
  { path: '/docs/angular-quickstart', texts: [ACCOUNT] },
  { path: '/es/docs/angular-quickstart', texts: [ACCOUNT] }
];

/** What Cloudflare leaves in a page when it rewrites something it takes for an e-mail address. */
export function rewrittenEmails(html) {
  return ['__cf_email__', '/cdn-cgi/l/email-protection', 'email-decode.min.js'].filter((mark) =>
    html.includes(mark)
  );
}

/** The commands and texts of `page` that no `<code>` element shows exactly. `codes` are their text contents. */
export function missingCode(page, codes) {
  const shown = codes.map((code) => code.trim());
  return [
    ...(page.commands ?? []).filter((command) => !shown.includes(command)),
    ...(page.texts ?? []).filter((text) => !shown.some((code) => code.includes(text)))
  ];
}

async function problemsOf(page, origin, browser) {
  const url = new URL(page.path, origin).href;
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) return [`HTTP ${response.status}`];
  const problems = rewrittenEmails(await response.text()).map((mark) => `the HTML has ${mark}`);
  for (const javaScriptEnabled of [false, true]) {
    const context = await browser.newContext({ javaScriptEnabled });
    try {
      const tab = await context.newPage();
      await tab.goto(url, { waitUntil: 'load' });
      // Cloudflare's decoder and Angular's hydration both run right after load.
      if (javaScriptEnabled) await tab.waitForTimeout(1_500);
      const codes = await tab.locator('code').allTextContents();
      const how = javaScriptEnabled ? 'with' : 'without';
      problems.push(
        ...missingCode(page, codes).map((text) => `${how} JavaScript, no exact \`${text}\``)
      );
    } finally {
      await context.close();
    }
  }
  return problems;
}

async function main() {
  const origin = process.env.PUBLIC_SITE_ORIGIN || 'https://forgecms.dev';
  const attempts = Number(process.env.PUBLIC_SITE_ATTEMPTS || 8);
  const chromium = await loadChromium();
  const browser = await chromium.launch();
  let failed = false;
  try {
    for (const page of PAGES) {
      let problems = [];
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        problems = await problemsOf(page, origin, browser).catch((error) => [
          `request failed: ${error instanceof Error ? error.message.split('\n')[0] : 'unknown'}`
        ]);
        if (problems.length === 0) break;
        // A new deployment takes a moment to reach every edge.
        if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 15_000));
      }
      if (problems.length === 0) {
        console.log(`  ✓ ${page.path}`);
      } else {
        failed = true;
        for (const problem of problems) console.error(`  ✗ ${page.path}: ${problem}`);
      }
    }
  } finally {
    await browser.close();
  }
  if (failed) {
    console.error(`${origin} does not show its commands exactly. See docs/DEPLOYMENT-HEALTH.md.`);
    process.exit(1);
  }
  console.log(`${origin} shows its commands exactly.`);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
