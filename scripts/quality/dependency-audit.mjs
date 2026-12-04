#!/usr/bin/env node
// Spec 110: fails on a high or critical advisory inside the PRODUCTION dependency closure of a published
// package. Apps, build tools and test tooling are deliberately out of scope (see docs/AUDIT-1.2.md), so a
// development-only advisory never blocks a pull request. Needs the registry's advisory service.
//
// `pnpm audit` reports one path per finding, which cannot say whether a published package also reaches
// it, so the closure comes from `pnpm list --prod` and the two are intersected by name@version.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Accepted advisories: `module` → why it stays. Remove an entry as soon as its blocker is gone. */
export const ACCEPTED = {
  zod: 'Only @forge-cms/agent (experimental, local stdio MCP server). The fix is zod 4, a major upgrade.'
};

export function closureOf(listing) {
  const found = new Set();
  const walk = (node) => {
    for (const [name, dependency] of Object.entries(node.dependencies ?? {})) {
      found.add(`${name}@${dependency.version}`);
      walk(dependency);
    }
  };
  listing.forEach(walk);
  return found;
}

export function blocking(audit, closure, accepted = ACCEPTED) {
  return Object.values(audit.advisories ?? {})
    .filter((a) => a.severity === 'high' || a.severity === 'critical')
    .filter((a) => !(a.module_name in accepted))
    .flatMap((a) =>
      a.findings
        .filter((finding) => closure.has(`${a.module_name}@${finding.version}`))
        .map((finding) => `${a.severity}: ${a.module_name}@${finding.version} — ${a.url}`)
    );
}

function pnpmJson(args) {
  const options = { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 };
  try {
    return JSON.parse(execFileSync('pnpm', args, options));
  } catch (error) {
    // `pnpm audit` exits non-zero when it finds anything; its report is still on stdout.
    if (error.stdout) return JSON.parse(error.stdout);
    throw error;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const audit = pnpmJson(['audit', '--prod', '--json']);
  if (!audit.advisories) throw new Error('The advisory service returned no report.');
  const closure = closureOf(
    pnpmJson(['--filter', './packages/*', 'list', '--prod', '--depth', 'Infinity', '--json'])
  );
  const failures = blocking(audit, closure);
  console.log(`Published production closure: ${closure.size} packages.`);
  for (const [module, reason] of Object.entries(ACCEPTED))
    console.log(`Accepted: ${module} — ${reason}`);
  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log('No unaccepted high or critical advisory in a published package.');
}
