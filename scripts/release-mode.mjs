#!/usr/bin/env node
// Report release mode and whether the triggering commit actually introduces a stable version.
// The manual release-rc workflow handles prerelease publication (spec 092).
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decideAggregateRelease, detectReleaseMode, releaseCommit } from './release-decision.mjs';
import { readFirstParentPackages } from './release-first-parent.mjs';

const packages = readdirSync('packages')
  .map((directory) => JSON.parse(readFileSync(join('packages', directory, 'package.json'), 'utf8')))
  .filter((json) => json.private !== true)
  .map((json) => ({ name: json.name, version: json.version }));

const mode = detectReleaseMode(packages);
const preActive = existsSync(join('.changeset', 'pre.json'));
console.log(`Release mode: ${mode}${preActive ? ' (changesets pre mode active)' : ''}`);
let publish = false;
if (mode === 'stable' && !preActive) {
  const decision = decideAggregateRelease({
    head: packages,
    base: readFirstParentPackages(releaseCommit(process.env))
  });
  publish = decision.create;
  console.log(`Stable publication: ${decision.reason}`);
}
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `mode=${mode}\npre=${preActive}\npublish=${publish}\n`);
}
