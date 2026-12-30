import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext } from '@playwright/test';
import { liveModelCode, type LiveModelOptions } from '../../src/app/live-model.ts';

/**
 * A throwaway copy of `apps/tiny-project` (the external-style consumer) with the home page's collection in
 * it. Everything in the pictures is that project running: its API, its database and the packaged admin.
 */
const apps = fileURLToPath(new URL('../../../', import.meta.url));
export const PROJECT = `${apps}.forge-capture`;
export const ORIGIN = 'http://127.0.0.1:5188';
export const ADMIN = {
  email: 'ana@clinic.example',
  name: 'Ana',
  password: 'correct-horse-battery'
};

export function writeModel(options: LiveModelOptions): void {
  writeFileSync(`${PROJECT}/src/server/api/services.ts`, `${liveModelCode(options)}\n`);
}

export function createProject(options: LiveModelOptions): void {
  rmSync(PROJECT, { recursive: true, force: true });
  const skip = /\/(dist|\.analog|test-results|e2e|test|\.wrangler)(\/|$)/;
  cpSync(`${apps}tiny-project`, PROJECT, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (source) => !skip.test(source.slice(apps.length + 'tiny-project'.length))
  });
  const from = fileURLToPath(new URL('./project/', import.meta.url));
  copyFileSync(`${from}collections.ts`, `${PROJECT}/src/server/api/collections.ts`);
  copyFileSync(`${from}app.routes.ts`, `${PROJECT}/src/app/app.routes.ts`);
  copyFileSync(`${from}home.page.ts`, `${PROJECT}/src/app/pages/home.page.ts`);
  rmSync(`${PROJECT}/src/tests`, { recursive: true, force: true });
  writeFileSync(
    `${PROJECT}/src/styles.css`,
    `@import '@forge-cms/admin/styles.css';\nbody { margin: 0; background: #f4f8f6; }\n`
  );
  // A database on disk, so the content is still there after the model changes and the server restarts.
  const runtime = `${PROJECT}/src/server/api/runtime.ts`;
  const source = readFileSync(runtime, 'utf8');
  const memory = 'return new InMemoryDatabaseAdapter();';
  if (!source.includes(memory)) throw new Error('tiny-project no longer creates its database here');
  mkdirSync(`${PROJECT}/data`, { recursive: true });
  writeFileSync(
    runtime,
    source.replace(memory, `return new LibSqlDatabaseAdapter('file:${PROJECT}/data/content.db');`)
  );
  writeModel(options);
}

export function removeProject(): void {
  rmSync(PROJECT, { recursive: true, force: true });
}

export async function startProject(): Promise<() => Promise<void>> {
  const child: ChildProcess = spawn(
    'node_modules/.bin/vite',
    ['--host', '127.0.0.1', '--port', '5188', '--strictPort'],
    { cwd: PROJECT, stdio: ['ignore', 'ignore', 'inherit'], detached: true }
  );
  const stop = async (): Promise<void> => {
    if (child.pid !== undefined && child.exitCode === null) {
      const ended = new Promise((resolve) => child.once('exit', resolve));
      process.kill(-child.pid, 'SIGTERM');
      await ended;
    }
  };
  try {
    await waitForApi();
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}

/** Resolves once the API answers and, when given, its services collection passes `ready`. */
export async function waitForApi(ready: (schema: string) => boolean = () => true): Promise<void> {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${ORIGIN}/api/content/collections`);
      if (response.ok && ready(await response.text())) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('The capture project did not start.');
}

export async function send(request: APIRequestContext, path: string, data: object): Promise<void> {
  const response = await request.post(`${ORIGIN}${path}`, {
    data,
    headers: { origin: ORIGIN }
  });
  if (!response.ok()) throw new Error(`${path}: ${response.status()} ${await response.text()}`);
}
