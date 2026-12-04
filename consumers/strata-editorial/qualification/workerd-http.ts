// Starts the Cloudflare Pages build on local workerd + fresh local D1 and runs the HTTP security matrix
// against it, then restarts it with the PRODUCTION login budgets to qualify the throttle on D1.
// Usage (after `pnpm build:cloudflare`): node --experimental-strip-types qualification/workerd-http.ts
import { spawn } from 'node:child_process';

import { EDITORS } from '../scripts/fixture.ts';

// Same port as the e2e: the Cloudflare build embeds ONE trusted public origin (http://127.0.0.1:4610).
const PORT = '4610';
const BASE = `http://127.0.0.1:${PORT}`;
const root = new URL('..', import.meta.url).pathname;

async function start(env: Record<string, string> = {}) {
  const server = spawn(process.execPath, ['--experimental-strip-types', 'e2e/serve-workerd.ts'], {
    cwd: root,
    env: { ...process.env, E2E_PORT: PORT, ...env },
    stdio: 'inherit',
    detached: true
  });
  const stop = async () => {
    try {
      process.kill(-server.pid!, 'SIGTERM');
    } catch {
      /* already gone */
    }
    for (let i = 0; i < 100; i++) {
      try {
        await fetch(`${BASE}/api/health`);
        await new Promise((resolve) => setTimeout(resolve, 100));
      } catch {
        return;
      }
    }
    throw new Error('workerd did not stop');
  };
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return stop;
    } catch {
      /* not listening yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  await stop();
  throw new Error('workerd did not start');
}

const stopMatrix = await start();
try {
  const matrix = spawn(
    process.execPath,
    ['--experimental-strip-types', 'qualification/node-production.ts'],
    {
      cwd: root,
      env: { ...process.env, EXTERNAL_BASE: BASE, QUALIFICATION_TARGET: 'workerd' },
      stdio: 'inherit'
    }
  );
  process.exitCode = await new Promise<number>((resolve) =>
    matrix.on('exit', (code) => resolve(code ?? 1))
  );
} finally {
  await stopMatrix();
}

const stopThrottled = await start({ E2E_DEFAULT_LIMITS: '1' });
try {
  const attempt = (password: string) =>
    fetch(`${BASE}/api/account/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE },
      body: JSON.stringify({ email: EDITORS.ana.email, password })
    });
  const codes: number[] = [];
  for (let i = 0; i < 12; i++) codes.push((await attempt('wrong-password-123')).status);
  const correct = await attempt(EDITORS.ana.password);
  const ok =
    codes.slice(0, 10).every((code) => code === 401) &&
    codes.slice(10).every((code) => code === 429) &&
    correct.status === 429 &&
    Number(correct.headers.get('retry-after')) > 0 &&
    !correct.headers.get('set-cookie');
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  workerd + D1 login throttle at the default budgets (${codes.join(',')}; correct password → ${correct.status})`
  );
  if (!ok) process.exitCode = 1;
} finally {
  await stopThrottled();
}
