// Qualifies the production first-admin provisioning on an ISOLATED durable libSQL database (never a real one):
// stdin credentials, no credential in argv or output, refusal on a second run, refusal without --confirm, and the
// resulting account signs in through the real HTTP stack with the Node work factor.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CANARIES } from '../scripts/fixture.ts';

const ROOT = new URL('..', import.meta.url).pathname;
const work = mkdtempSync(join(tmpdir(), 'editorial-provision-'));
const databaseUrl = `file:${join(work, 'editorial.db')}`;
const ORIGIN = 'http://127.0.0.1:4531';
const SECRET = CANARIES.authSecret;
const EMAIL = 'owner@editorial-prod.example';
const NAME = 'Real Owner';
const PASSWORD = 'correct-horse-battery-staple-91';
const results: { name: string; ok: boolean }[] = [];
const check = (name: string, ok: boolean) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
};

const env = {
  PATH: process.env['PATH'] ?? '',
  DATABASE_URL: databaseUrl,
  AUTH_SECRET: SECRET,
  EDITORIAL_PUBLIC_ORIGIN: ORIGIN
};
const run = (args: string[], input: string, extraEnv: Record<string, string> = {}) =>
  spawnSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/provision-admin.ts', ...args],
    {
      cwd: ROOT,
      env: { ...env, ...extraEnv },
      input,
      encoding: 'utf8'
    }
  );
const leaks = (r: { stdout: string; stderr: string }) =>
  [EMAIL, PASSWORD, SECRET, 'pbkdf2'].filter((s) => (r.stdout + r.stderr).includes(s));

try {
  const noConfirm = run(['--stdin'], `${EMAIL}\n${NAME}\n${PASSWORD}\n`);
  check(
    'refuses without --confirm of the deployment origin',
    noConfirm.status !== 0 && leaks(noConfirm).length === 0
  );
  const wrongConfirm = run(
    ['--stdin', '--confirm', 'https://other.example'],
    `${EMAIL}\n${NAME}\n${PASSWORD}\n`
  );
  check('refuses a --confirm that is not EDITORIAL_PUBLIC_ORIGIN', wrongConfirm.status !== 0);
  const argv = run(
    ['--stdin', '--confirm', ORIGIN, '--password', PASSWORD],
    `${EMAIL}\n${NAME}\n${PASSWORD}\n`
  );
  check('refuses credentials passed as arguments', argv.status !== 0 && leaks(argv).length === 0);
  const noTty = run(['--confirm', ORIGIN], '');
  check('refuses without a terminal or --stdin', noTty.status !== 0);
  const short = run(['--stdin', '--confirm', ORIGIN], `${EMAIL}\n${NAME}\nshort\n`, {});
  check(
    'a password below the ForgeCMS policy is refused (no account created)',
    short.status !== 0 && leaks(short).length === 0
  );

  const first = run(['--stdin', '--confirm', ORIGIN], `${EMAIL}\n${NAME}\n${PASSWORD}\n`);
  check(
    'provisions exactly one administrator and prints no credential',
    first.status === 0 && leaks(first).length === 0
  );
  const second = run(
    ['--stdin', '--confirm', ORIGIN],
    `other@editorial-prod.example\nOther\n${PASSWORD}-2\n`
  );
  check(
    'a second run refuses (bootstrap runs once)',
    second.status !== 0 && /already has users/.test(second.stderr)
  );

  const rows = spawnSync(
    'sqlite3',
    [join(work, 'editorial.db'), 'select count(*), min(role) from users;'],
    { encoding: 'utf8' }
  );
  check('exactly one user, an admin; no synthetic fixture user', rows.stdout.trim() === '1|admin');

  // The account signs in through the real production server (Node profile: 600 000 iterations).
  const server = spawn(process.execPath, ['dist/analog/server/index.mjs'], {
    cwd: ROOT,
    env: { ...env, PORT: '4531', HOST: '127.0.0.1', NODE_ENV: 'production' },
    stdio: 'ignore'
  });
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    try {
      up = (await fetch(`${ORIGIN}/api/health`)).ok;
    } catch {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  const login = up
    ? await fetch(`${ORIGIN}/api/account/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({ email: EMAIL, password: PASSWORD })
      })
    : undefined;
  check(
    'the provisioned administrator signs in through the production server',
    login?.status === 200
  );
  const hash = spawnSync(
    'sqlite3',
    [join(work, 'editorial.db'), 'select passwordHash from users;'],
    { encoding: 'utf8' }
  );
  check(
    'the stored hash uses the Node work factor (v2, 600 000 iterations)',
    hash.stdout.startsWith('$pbkdf2-sha256$i=600000$')
  );
  server.kill('SIGTERM');
} finally {
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  mkdirSync(join(ROOT, 'qualification/artifacts'), { recursive: true });
  writeFileSync(
    join(ROOT, 'qualification/artifacts/provision.json'),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        verdict: failed.length === 0 ? 'PASS' : 'FAIL',
        checks: results
      },
      null,
      2
    )
  );
  console.log(
    `\n${results.length - failed.length}/${results.length} passed → ${failed.length === 0 ? 'PASS' : 'FAIL'}`
  );
  if (failed.length > 0) process.exitCode = 1;
}
