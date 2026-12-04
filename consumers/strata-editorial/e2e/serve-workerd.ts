// Playwright web server for the Cloudflare profile: local workerd (`wrangler pages dev`) on the BUILT Pages
// output, with a FRESH local D1 seeded with the same synthetic fixture. Nothing remote is created or touched.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CANARIES } from '../scripts/fixture.ts';

const root = new URL('..', import.meta.url).pathname;
const port = process.env['E2E_PORT'] ?? '4610';
const work = mkdtempSync(join(tmpdir(), 'editorial-d1-'));
const run = (command: string, args: string[], env: NodeJS.ProcessEnv = process.env) => {
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
};

// The Pages build embeds its trusted public origin; the local run must be served from exactly that origin.
const built = spawnSync(
  'sh',
  ['-c', `grep -rl "http://127.0.0.1:${port}" dist/analog/public/_worker.js | head -1`],
  { cwd: root, encoding: 'utf8' }
);
if (!built.stdout.trim())
  throw new Error(`dist was not built with EDITORIAL_PUBLIC_ORIGIN=http://127.0.0.1:${port}`);

// 1. The fixture through the ForgeCMS Local API (libSQL), dumped to SQL for D1.
run(process.execPath, ['--experimental-strip-types', 'scripts/seed.ts'], {
  ...process.env,
  DATABASE_URL: `file:${join(work, 'seed.db')}`,
  AUTH_SECRET: CANARIES.authSecret
});
const dump = spawnSync('sqlite3', [join(work, 'seed.db'), '.dump'], { encoding: 'utf8' });
if (dump.status !== 0) throw new Error('sqlite3 .dump failed');
const sql = dump.stdout
  .split('\n')
  .filter((line) => !/^(PRAGMA|BEGIN TRANSACTION|COMMIT)|sqlite_sequence/.test(line))
  .join('\n');
spawnSync('sh', ['-c', `cat > ${join(work, 'seed.sql')}`], { input: sql });

// 2. A fresh LOCAL D1 state.
rmSync(join(root, '.wrangler'), { recursive: true, force: true });
run('pnpm', [
  'exec',
  'wrangler',
  'd1',
  'execute',
  'forge-strata-editorial-local',
  '--local',
  '--file',
  join(work, 'seed.sql')
]);

// 3. workerd. The secret is a local binding for this run only.
const server = spawn(
  'pnpm',
  [
    'exec',
    'wrangler',
    'pages',
    'dev',
    'dist/analog/public',
    '--port',
    port,
    '--ip',
    '127.0.0.1',
    '--binding',
    `AUTH_SECRET=${CANARIES.authSecret}`,
    // Dozens of test sign-ins from one local address, so the budgets are raised. `E2E_DEFAULT_LIMITS=1`
    // keeps the production defaults: the run that qualifies the throttle itself on D1.
    ...(process.env['E2E_DEFAULT_LIMITS'] === '1'
      ? []
      : [
          '--binding',
          'EDITORIAL_LOGIN_CLIENT_LIMIT=1000',
          '--binding',
          'EDITORIAL_LOGIN_ACCOUNT_LIMIT=1000'
        ])
  ],
  { cwd: root, stdio: 'inherit' }
);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));
