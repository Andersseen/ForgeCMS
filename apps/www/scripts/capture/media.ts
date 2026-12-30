import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../../../../', import.meta.url));
export const OUTPUT = `${repository}apps/www/public/product/`;
export const DEMO = 'http://127.0.0.1:5174';

/** PNG from the browser, WebP for the site. Needs `ffmpeg` on the machine that takes the pictures. */
export function saveWebp(png: Buffer, name: string): void {
  const target = `${OUTPUT}${name}`;
  mkdirSync(dirname(target), { recursive: true });
  rmSync(target, { force: true });
  execFileSync(
    'ffmpeg',
    ['-loglevel', 'error', '-i', 'pipe:0', '-c:v', 'libwebp', '-quality', '88', '-y', target],
    { input: png }
  );
}

export async function startDemo(): Promise<() => Promise<void>> {
  const child = spawn('node_modules/.bin/vite', ['--host', '127.0.0.1', '--port', '5174'], {
    cwd: `${repository}apps/demo-aesthetics`,
    stdio: ['ignore', 'ignore', 'inherit'],
    detached: true
  });
  const stop = async (): Promise<void> => {
    if (child.pid === undefined || child.exitCode !== null) return;
    const ended = new Promise((resolve) => child.once('exit', resolve));
    process.kill(-child.pid, 'SIGTERM');
    await ended;
  };
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const up = await fetch(`${DEMO}/api/status`).then(
      (response) => response.ok,
      () => false
    );
    if (up) return stop;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  await stop();
  throw new Error('The clinic demo did not start.');
}
