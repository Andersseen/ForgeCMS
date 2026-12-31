import assert from 'node:assert/strict';
import test from 'node:test';
import { missingCode, rewrittenEmails } from './verify-public-site.mjs';

const page = { commands: ['pnpm add -D @forge-cms/agent@1.11.0'], texts: ['admin@example.com'] };
const guide = ' curl -d \'{"email":"admin@example.com"}\' ';

test('a page with its commands intact passes', () => {
  assert.deepEqual(rewrittenEmails('<code>pnpm add -D @forge-cms/agent@1.11.0</code>'), []);
  assert.deepEqual(missingCode(page, [' pnpm add -D @forge-cms/agent@1.11.0 ', guide]), []);
});

test('the command Cloudflare rewrote is caught in the HTML, without and with JavaScript', () => {
  const html =
    '<code>pnpm add -D @forge-cms/<a href="/cdn-cgi/l/email-protection" class="__cf_email__">[email&#160;protected]</a></code>';
  assert.deepEqual(rewrittenEmails(html), ['__cf_email__', '/cdn-cgi/l/email-protection']);
  for (const shown of [
    'pnpm add -D @forge-cms/[email protected]',
    'pnpm add -D @forge-cms/agent@1.11.0agent@1.11.0'
  ])
    assert.deepEqual(missingCode(page, [shown, guide]), ['pnpm add -D @forge-cms/agent@1.11.0']);
  assert.deepEqual(missingCode(page, [page.commands[0], 'curl [email protected]']), [
    'admin@example.com'
  ]);
});
