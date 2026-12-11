import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

/**
 * The public packages as they were at the first parent of the commit being released (the triggering
 * commit, see `releaseCommit`), or `null` when that commit cannot be read — e.g. a depth-1 checkout.
 * The CI release job checks out with `fetch-depth: 2`.
 */
export function readFirstParentPackages(commit) {
  const packages = [];
  for (const directory of readdirSync('packages')) {
    const result = spawnSync('git', ['show', `${commit}^1:packages/${directory}/package.json`], {
      encoding: 'utf8'
    });
    if (result.status !== 0) {
      // A package directory that did not exist at the parent is a new package, not an unreadable parent.
      const parent = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${commit}^1`], {
        encoding: 'utf8'
      });
      if (parent.status !== 0) return null;
      continue;
    }
    const packageJson = JSON.parse(result.stdout);
    if (packageJson.private !== true) {
      packages.push({ name: packageJson.name, version: packageJson.version });
    }
  }
  return packages;
}
