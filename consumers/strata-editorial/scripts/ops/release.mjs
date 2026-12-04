#!/usr/bin/env node
// Immutable releases with retained browser assets and an atomic switch (Node profile).
//
//   release.mjs install <dist/analog> --root /opt/forge-editorial --id <build-id> --sha <git-sha>
//   release.mjs switch  <id> --root /opt/forge-editorial
//   release.mjs rollback --root /opt/forge-editorial
//   release.mjs list --root /opt/forge-editorial
//
// Layout (verified against the real Nitro output, `dist/analog/{server,public}`):
//   <root>/releases/<id>/{server,public,RELEASE.json}   immutable once installed (mode a-w)
//   <root>/assets/                                      union of every installed release's public/assets
//                                                       (hashed, immutable; `.map` files are NEVER copied)
//   <root>/current -> releases/<id>                     switched atomically (symlink + rename)
//   <root>/previous -> releases/<id>                    what `rollback` returns to
// Nothing here touches the database: releases that change a collection need their own reviewed migration.
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const [command, operand] = args;
const root = resolve(flag('root') ?? '');
if (!flag('root')) fail('--root is required');
function fail(message) {
  console.error(`release: ${message}`);
  process.exit(1);
}
const ID = /^[A-Za-z0-9._-]{1,64}$/;

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      return entry.isDirectory() ? walk(path) : [path];
    });
}
/** One digest over every file path + content of a tree (sorted), recorded in RELEASE.json. */
export function treeDigest(dir) {
  const hash = createHash('sha256');
  for (const file of walk(dir)) {
    hash.update(relative(dir, file));
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }
  return `sha256:${hash.digest('hex')}`;
}
function point(link, targetId) {
  const tmp = `${link}.tmp-${process.pid}`;
  rmSync(tmp, { force: true });
  symlinkSync(join('releases', targetId), tmp);
  renameSync(tmp, link); // rename(2) over the old symlink: atomic
}
const targetOf = (link) =>
  existsSync(link) || lstatSync(link, { throwIfNoEntry: false })
    ? basename(readlinkSync(link))
    : undefined;

if (command === 'install') {
  const dist = resolve(operand ?? '');
  const id = flag('id');
  if (!id || !ID.test(id)) fail('--id must be a short token (the EDITORIAL_BUILD_ID)');
  if (!existsSync(join(dist, 'server/index.mjs')) || !existsSync(join(dist, 'public/assets'))) {
    fail(`${dist} is not a Nitro node-server output (expected server/index.mjs and public/assets)`);
  }
  const releaseDir = join(root, 'releases', id);
  if (existsSync(releaseDir)) fail(`release ${id} is already installed (releases are immutable)`);
  mkdirSync(join(root, 'releases'), { recursive: true });
  mkdirSync(join(root, 'assets'), { recursive: true });
  const staging = `${releaseDir}.staging`;
  rmSync(staging, { recursive: true, force: true });
  cpSync(join(dist, 'server'), join(staging, 'server'), { recursive: true });
  cpSync(join(dist, 'public'), join(staging, 'public'), {
    recursive: true,
    filter: (src) => !src.endsWith('.map') // source maps are never deployed
  });
  // Retained assets: add this release's hashed files; never overwrite or delete an existing one.
  for (const file of walk(join(staging, 'public/assets'))) {
    const target = join(root, 'assets', relative(join(staging, 'public/assets'), file));
    mkdirSync(join(target, '..'), { recursive: true });
    if (!existsSync(target)) cpSync(file, target);
  }
  const record = {
    id,
    sha: flag('sha') ?? 'unknown',
    installedAt: new Date().toISOString(),
    digest: treeDigest(staging),
    strataTuple: flag('tuple') ?? 'see pnpm-lock.yaml at sha'
  };
  writeFileSync(join(staging, 'RELEASE.json'), `${JSON.stringify(record, null, 2)}\n`);
  renameSync(staging, releaseDir);
  for (const file of walk(releaseDir)) chmodSync(file, 0o444);
  console.log(`installed ${id} ${record.digest}`);
} else if (command === 'switch') {
  const id = operand ?? '';
  if (!ID.test(id) || !existsSync(join(root, 'releases', id, 'RELEASE.json')))
    fail(`unknown release ${id}`);
  const current = targetOf(join(root, 'current'));
  if (current === id) fail(`${id} is already current`);
  if (current) point(join(root, 'previous'), current);
  point(join(root, 'current'), id);
  console.log(
    `current -> ${id}${current ? ` (previous -> ${current})` : ''}. Now: systemctl restart forge-editorial`
  );
} else if (command === 'rollback') {
  const previous = targetOf(join(root, 'previous'));
  const current = targetOf(join(root, 'current'));
  if (!previous) fail('no previous release recorded');
  point(join(root, 'previous'), current ?? previous);
  point(join(root, 'current'), previous);
  console.log(
    `current -> ${previous} (retained). The database was NOT rolled back. Now: systemctl restart forge-editorial`
  );
} else if (command === 'list') {
  const current = targetOf(join(root, 'current'));
  for (const id of readdirSync(join(root, 'releases')).filter((n) => !n.endsWith('.staging'))) {
    const record = JSON.parse(readFileSync(join(root, 'releases', id, 'RELEASE.json'), 'utf8'));
    console.log(`${id === current ? '*' : ' '} ${id}  ${record.sha}  ${record.digest}`);
  }
} else {
  fail('usage: install <dist> | switch <id> | rollback | list  (--root <dir>)');
}
