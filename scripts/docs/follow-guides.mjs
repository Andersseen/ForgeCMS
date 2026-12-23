// Follows the two quickstart PAGES literally, with the `@latest` version of everything (spec 124).
//
// `quickstart-consumers.mjs` proves the example sources on a pinned, strict-peers combination: it answers "did we
// break it?". This answers the other question, "does the page still work for somebody who opens it today?": a new
// major of Analog, Vite, TypeScript, h3 or pnpm breaks a guide without a single commit here. It reads the Markdown
// and does what a person does, in page order, inside an empty directory:
//
//   ```sh blocks      run verbatim. A block that starts a server stays up for the blocks after it.
//   snippet blocks    are written to the path their `<!-- snippet: … -->` marker names.
//   ```json (add)     is merged into the file named in its first line.
//
// Then it checks what the page promises (scripts/docs/angular-quickstart-consumer.mjs has the shared journeys).
//
// Usage: node scripts/docs/follow-guides.mjs [server] [angular] [--packed]
//   Forge comes from npm, like for any reader. `--packed` takes it from this checkout instead, to try a page
//   before the release it documents (`FORGE_CERT_ARTIFACTS` reuses a packed set). FORGE_GUIDE_DIR keeps the project.
// Runs daily in .github/workflows/quickstart-latest.yml.

import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { resolveTarballs } from '../certification/artifacts.mjs';
import { browser, exercise } from './angular-quickstart-consumer.mjs';
import { guideSteps } from './guide-steps.mjs';
import { repoRoot } from './shared.mjs';

const args = process.argv.slice(2);
const packed = args.includes('--packed');
const stages = args.filter((arg) => !arg.startsWith('--'));
const selected = (name) => stages.length === 0 || stages.includes(name);

const ADMIN = { email: 'admin@example.com', password: 'a-long-passphrase' };
const servers = new Set();

function fail(message) {
  throw new Error(message);
}

/** A shell block, verbatim. Returns stdout; `cd` in the block moves the reader, so the new directory comes back too. */
function shell(code, cwd) {
  console.log(code.replace(/^(?=.)/gm, '  $ '));
  const marker = '__forge_guide_cwd__';
  const output = execFileSync('bash', ['-euo', 'pipefail', '-c', `${code}\necho "${marker}$PWD"`], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    // No CI variable: a reader's pnpm does not refuse to update the lockfile.
    env: { ...process.env, CI: '' }
  });
  const at = output.lastIndexOf(marker);
  return { stdout: output.slice(0, at), cwd: output.slice(at + marker.length).trim() };
}

async function serve(code, cwd, url) {
  console.log(code.replace(/^(?=.)/gm, '  $ '), '(stays up)');
  const logs = [];
  const child = spawn('bash', ['-c', code], { cwd, detached: true, env: process.env });
  servers.add(child);
  child.stdout.on('data', (chunk) => logs.push(String(chunk)));
  child.stderr.on('data', (chunk) => logs.push(String(chunk)));
  for (let attempt = 0; attempt < 300; attempt++) {
    const response = await fetch(url).catch(() => undefined);
    if (response?.ok) return { child, logs };
    if (child.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  stop(child);
  return fail(`nothing answers at ${url}:\n${logs.join('')}`);
}

function stop(child) {
  servers.delete(child);
  try {
    process.kill(-child.pid);
  } catch {
    // already gone
  }
}

/**
 * `--packed`: the same commands, resolved to this checkout. npm is given the tarballs (it reuses them for the packages
 * that depend on each other); pnpm needs an override in the new project, in place before its first `add`.
 */
function install(code, tarballs, root) {
  if (!tarballs) return code;
  const overrides = Object.entries(tarballs).map(([name, file]) => `  '${name}': '${file}'\n`);
  writeFileSync(join(root, 'overrides.yaml'), `overrides:\n${overrides.join('')}`);
  return code
    .replace(/^npm install .*$/gm, (line) =>
      line.replace(/@forge-cms\/[\w-]+/g, (name) => tarballs[name])
    )
    .replace(/^(?=pnpm add)/m, `cp '${join(root, 'overrides.yaml')}' pnpm-workspace.yaml\n`);
}

function merge(target, addition) {
  for (const [key, value] of Object.entries(addition)) {
    if (value && typeof value === 'object' && !Array.isArray(value))
      target[key] = merge(target[key] ?? {}, value);
    else target[key] = value;
  }
  return target;
}

function writeStep(step, dir) {
  const file = join(dir, step.path);
  mkdirSync(dirname(file), { recursive: true });
  if (step.kind === 'merge') {
    const merged = merge(JSON.parse(readFileSync(file, 'utf8')), JSON.parse(step.code));
    writeFileSync(file, `${JSON.stringify(merged, null, 2)}\n`);
  } else writeFileSync(file, `${step.code}\n`);
  console.log(`  ${step.kind} ${step.path}`);
}

const readGuide = (slug) =>
  guideSteps(
    readFileSync(join(repoRoot, 'apps', 'www', 'src', 'content', 'docs', `${slug}.md`), 'utf8')
  );

function versions(dir) {
  const { dependencies, devDependencies } = JSON.parse(
    readFileSync(join(dir, 'package.json'), 'utf8')
  );
  const installed = Object.keys({ ...dependencies, ...devDependencies }).map((name) => {
    const file = join(dir, 'node_modules', name, 'package.json');
    return existsSync(file) ? `${name}@${JSON.parse(readFileSync(file, 'utf8')).version}` : name;
  });
  console.log(`  installed: ${installed.sort().join(' ')}`);
}

async function followServer(root, tarballs) {
  let cwd = join(root, 'server');
  mkdirSync(cwd, { recursive: true });
  let output = '';
  for (const step of readGuide('server-quickstart')) {
    if (step.kind !== 'run') writeStep(step, cwd);
    else {
      ({ stdout: output, cwd } = shell(install(step.code, tarballs, root), cwd));
      if (/^pnpm add/m.test(step.code)) versions(cwd);
    }
  }
  for (const expected of [
    'Local API: 1 note(s)',
    'HTTP handler: 200 1 note(s)',
    'Anonymous create refused: AccessDeniedError'
  ])
    if (!output.includes(expected)) fail(`the page promises "${expected}"; got:\n${output}`);
  console.log('  ✓ the server quickstart does what it says');
}

async function publishPost(origin) {
  const json = { 'content-type': 'application/json', origin };
  const login = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify(ADMIN)
  });
  if (login.status !== 200) fail(`sign-in with the first administrator: ${login.status}`);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const { user } = (await login.json()).data;
  const created = await fetch(`${origin}/api/v1/posts`, {
    method: 'POST',
    headers: { ...json, cookie },
    body: JSON.stringify({ title: 'Hello Analog', author: user.id, _status: 'published' })
  });
  if (created.status !== 201) fail(`create a post: ${created.status} ${await created.text()}`);
}

async function followAngular(root, tarballs) {
  let cwd = join(root, 'angular');
  mkdirSync(cwd, { recursive: true });
  const dev = 'http://localhost:5173';
  const production = 'http://localhost:3000';
  let server;
  for (const step of readGuide('angular-quickstart')) {
    if (step.kind !== 'run') {
      writeStep(step, cwd);
    } else if (/^npm install/m.test(step.code)) {
      ({ cwd } = shell(install(step.code, tarballs, root), cwd));
      versions(cwd);
    } else if (/^npm run dev$/m.test(step.code)) {
      server = await serve(step.code, cwd, `${dev}/api/v1/posts`);
    } else if (/^curl/m.test(step.code)) {
      const { stdout } = shell(step.code, cwd);
      if (!stdout.includes('"role":"admin"')) fail(`the first administrator: ${stdout}`);
      await publishPost(dev);
      await browser(dev, { admin: ADMIN });
      stop(server.child);
      console.log('  ✓ development server: first administrator, sign-in, styled admin');
    } else if (/dist\/analog\/server/.test(step.code)) {
      server = await serve(step.code, cwd, `${production}/api/v1/posts`);
      const setupToken = /^SETUP_TOKEN=(.*)$/m.exec(readFileSync(join(cwd, '.env'), 'utf8'))[1];
      await exercise(production, { admin: ADMIN, setupToken });
      await browser(production, { admin: ADMIN });
      stop(server.child);
      console.log('  ✓ production build: the whole journey');
    } else ({ cwd } = shell(step.code, cwd));
  }
}

const kept = process.env.FORGE_GUIDE_DIR;
const root = kept ?? mkdtempSync(join(tmpdir(), 'forge-cms-guides-'));
if (kept && existsSync(kept) && readdirSync(kept).length > 0) fail(`${kept} is not empty`);
mkdirSync(root, { recursive: true });
try {
  const tarballs = packed ? resolveTarballs(join(root, 'packs')) : undefined;
  if (selected('server')) {
    console.log('\nServer quickstart');
    await followServer(root, tarballs);
  }
  if (selected('angular')) {
    console.log('\nAngular/Analog quickstart');
    await followAngular(root, tarballs);
  }
  console.log('\nThe quickstarts can be followed today.');
} finally {
  for (const child of servers) stop(child);
  if (kept) console.log(`Project kept in ${root}`);
  else rmSync(root, { recursive: true, force: true });
}
