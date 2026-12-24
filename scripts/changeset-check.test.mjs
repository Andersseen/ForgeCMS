import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { requiresChangeset } from './changeset-check.mjs';
import { PUBLIC_FAMILY, isStableVersionBump } from './release-decision.mjs';

describe('requiresChangeset', () => {
  it('requires a changeset for package files', () => {
    assert.equal(requiresChangeset(['packages/core/src/index.ts']), true);
  });

  it('does not require a changeset for apps, docs, or repository config', () => {
    assert.equal(
      requiresChangeset(['apps/www/src/app.ts', 'docs/STATE.md', '.github/workflows/ci.yml']),
      false
    );
  });
});

describe('isStableVersionBump', () => {
  const directory = (name) => name.slice('@forge-cms/'.length);
  const family = (version) =>
    PUBLIC_FAMILY.map((name) => ({ name, version, dependencies: { zod: '^4.0.0' } }));

  /** What `changeset version` produces for 1.13.1 -> `to`. */
  const generated = (to = '1.14.0') => ({
    changes: [
      { status: 'D', path: '.changeset/register-collections.md' },
      { status: 'M', path: 'apps/www/package.json' },
      ...PUBLIC_FAMILY.flatMap((name) => [
        { status: 'M', path: `packages/${directory(name)}/CHANGELOG.md` },
        { status: 'M', path: `packages/${directory(name)}/package.json` }
      ])
    ],
    basePackages: family('1.13.1'),
    headPackages: family(to),
    changelogVersions: new Map(PUBLIC_FAMILY.map((name) => [name, to]))
  });
  const refused = (change) => {
    const input = generated();
    change(input);
    return isStableVersionBump(input).ok === false;
  };

  it('accepts a generated patch, minor or major version pull request', () => {
    for (const to of ['1.13.2', '1.14.0', '2.0.0']) {
      assert.equal(isStableVersionBump(generated(to)).ok, true, to);
    }
  });

  it('refuses a pull request that also changes package code or files', () => {
    for (const change of [
      { status: 'M', path: 'packages/core/src/index.ts' },
      { status: 'M', path: 'packages/core/README.md' },
      { status: 'A', path: 'packages/new/package.json' },
      { status: 'D', path: 'packages/core/CHANGELOG.md' }
    ]) {
      assert.equal(
        refused((input) => input.changes.push(change)),
        true,
        change.path
      );
    }
  });

  it('refuses a hand-made bump: no consumed changeset, or one added or edited', () => {
    assert.equal(
      refused((input) => input.changes.shift()),
      true
    );
    for (const status of ['A', 'M']) {
      assert.equal(
        refused((input) => input.changes.push({ status, path: '.changeset/other.md' })),
        true
      );
    }
  });

  it('refuses versions that are not one step of the whole family', () => {
    for (const to of ['1.13.1', '1.15.0', '1.13.0', '1.14.0-rc.0']) {
      assert.equal(isStableVersionBump(generated(to)).ok, false, to);
    }
    assert.equal(
      refused((input) => (input.headPackages[3].version = '1.13.1')),
      true
    );
    assert.equal(
      refused((input) => input.headPackages.pop()),
      true
    );
  });

  it('refuses a dependency change or a missing changelog entry', () => {
    assert.equal(
      refused((input) => (input.headPackages[0].dependencies = { zod: '^5.0.0' })),
      true
    );
    assert.equal(
      refused((input) => input.changelogVersions.set('@forge-cms/db', '1.13.1')),
      true
    );
  });
});
