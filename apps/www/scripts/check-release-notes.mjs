/**
 * The website states the version of `packages/*` by itself, so a release without notes would show a number nobody
 * explains (spec 129). This fails the build when "What's new" has no heading for the current minor.
 *
 * It also asks for the next minor as soon as a pending changeset is one. Otherwise the first build to fail would be
 * the generated Version Packages pull request, where nobody can add the notes.
 */
import { readFile, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { argv, exit, stderr, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';

/** The `major.minor` lines that need a heading. `changesets` are the contents of the pending ones. */
export function requiredMinors(version, changesets) {
  const [major = 0, minor = 0] = version.split('.').map(Number);
  const bumps = (level) =>
    changesets.some((text) =>
      new RegExp(`^['"]?@forge-cms/[\\w-]+['"]?:\\s*${level}\\s*$`, 'm').test(text)
    );
  const next = bumps('major')
    ? [`${major + 1}.0`]
    : bumps('minor')
      ? [`${major}.${minor + 1}`]
      : [];
  return [`${major}.${minor}`, ...next];
}

/** The lines among `minors` that "What's new" does not cover with a `## 1.14…` heading. */
export function missingNotes(markdown, minors) {
  return minors.filter(
    (minor) => !new RegExp(`^## ${minor.replace('.', '\\.')}(?![\\d])`, 'm').test(markdown)
  );
}

const isMain = argv[1] !== undefined && resolve(argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const repo = resolve(app, '../..');
  const { version } = JSON.parse(
    await readFile(resolve(repo, 'packages/core/package.json'), 'utf8')
  );
  const pending = resolve(repo, '.changeset');
  const names = (await readdir(pending)).filter((n) => n.endsWith('.md') && n !== 'README.md');
  const changesets = await Promise.all(names.map((n) => readFile(resolve(pending, n), 'utf8')));
  const notes = await readFile(resolve(app, 'src/content/docs/whats-new.md'), 'utf8');
  const missing = missingNotes(notes, requiredMinors(version, changesets));
  if (missing.length > 0) {
    stderr.write(
      `✗ apps/www/src/content/docs/whats-new.md has no "## ${missing.join('", "## ')}" section (packages are at ${version}).\n`
    );
    exit(1);
  }
  stdout.write(`What's new covers ${version}\n`);
}
