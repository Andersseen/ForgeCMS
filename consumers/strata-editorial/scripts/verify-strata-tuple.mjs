// Prints the INSTALLED Strata tuple and classifies it against the RC support contract
// (Strata docs/COMPATIBILITY.md "RC0 support contract"): all three at the same 1.0.0-rc.N, exact framework
// tuple. Exit 0 = installed tuple is a published RC; exit 2 = pre-RC baseline (rehearsal only); 1 = invalid.
import { readFileSync } from 'node:fs';

const read = (name) =>
  JSON.parse(readFileSync(new URL(`../node_modules/${name}/package.json`, import.meta.url)));
const strata = ['@strata-sc/core', '@strata-sc/analog', '@strata-sc/server-components'].map((n) => [
  n,
  read(n).version
]);
const framework = {
  '@angular/core': '22.2.7',
  '@angular/compiler': '22.2.7',
  '@analogjs/router': '2.8.1',
  '@analogjs/platform': '2.9.7',
  vite: '8.3.8',
  nitropack: '2.13.6',
  h3: '1.15.11',
  typescript: '6.0.3',
  wrangler: '4.161.0',
  '@playwright/test': '1.65.0'
};
let ok = true;
for (const [name, want] of Object.entries(framework)) {
  const got = read(name).version;
  console.log(`${got === want ? 'ok  ' : 'FAIL'} ${name} ${got} (contract ${want})`);
  ok &&= got === want;
}
for (const [name, version] of strata) console.log(`     ${name} ${version}`);
const versions = new Set(strata.map(([, v]) => v));
const rc = versions.size === 1 && /^1\.0\.0-rc\.\d+$/.test([...versions][0]);
// Lockfile guard: Strata must resolve from the registry (integrity) and never link:/file:/workspace:.
const lock = readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8');
for (const [name] of strata) {
  const esc = name.replace('/', '\\/');
  if (
    new RegExp(`${esc}@(link|file|workspace):`).test(lock) ||
    new RegExp(`${esc}: *(link|file|workspace):`).test(lock)
  ) {
    console.log(`FAIL ${name} is not resolved from the registry`);
    ok = false;
  }
  if (!new RegExp(`${esc}@[^:]+:\\n +resolution: \\{integrity: sha512-`).test(lock)) {
    console.log(`FAIL ${name} has no registry integrity in pnpm-lock.yaml`);
    ok = false;
  }
}
if (!ok) {
  console.log('INVALID: framework tuple differs from the RC contract');
  process.exit(1);
}
if (rc) {
  console.log(`RC TUPLE: ${[...versions][0]}`);
  process.exit(0);
}
console.log('PRE-RC BASELINE: not the released RC. Evidence from this install is REHEARSAL ONLY.');
process.exit(2);
