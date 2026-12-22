import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  decideAggregateRelease,
  assertTagTarget,
  isAlreadyPublishedError,
  releaseCommit,
  releaseTargetSha
} from './release-decision.mjs';

const family = (version) => [
  { name: '@forge-cms/core', version },
  { name: '@forge-cms/db', version }
];

describe('decideAggregateRelease (spec 072 §9)', () => {
  it('the Version Packages merge that bumps the family creates the release', () => {
    assert.deepEqual(decideAggregateRelease({ head: family('0.8.1'), base: family('0.8.0') }), {
      create: true,
      version: '0.8.1',
      reason: 'this commit introduces 0.8.1'
    });
  });

  it('a later ordinary main push with the same version does not tag (the v0.7.0 bug)', () => {
    const decision = decideAggregateRelease({ head: family('0.7.0'), base: family('0.7.0') });
    assert.equal(decision.create, false);
    assert.equal(decision.version, '0.7.0');
  });

  it('an unreadable first parent never tags', () => {
    assert.equal(decideAggregateRelease({ head: family('0.8.1'), base: null }).create, false);
  });

  it('a newly added public package counts as a transition', () => {
    const base = [{ name: '@forge-cms/core', version: '0.8.0' }];
    assert.equal(decideAggregateRelease({ head: family('0.8.1'), base }).create, true);
  });

  it('refuses a split family', () => {
    assert.throws(() =>
      decideAggregateRelease({
        head: [
          { name: '@forge-cms/core', version: '0.8.1' },
          { name: '@forge-cms/db', version: '0.8.0' }
        ],
        base: family('0.8.0')
      })
    );
  });
});

describe('isAlreadyPublishedError', () => {
  it('recognises the registry-lag conflict that failed the 0.7.0 run', () => {
    assert.equal(
      isAlreadyPublishedError(
        'npm error code E409\nnpm error 409 Conflict - PUT https://registry.npmjs.org/@forge-cms%2fadmin - Cannot publish over previously staged version "0.7.0".'
      ),
      true
    );
  });

  it('recognises the classic E403', () => {
    assert.equal(
      isAlreadyPublishedError(
        'npm ERR! code E403\nnpm ERR! 403 Forbidden - You cannot publish over the previously published versions: 0.7.0.'
      ),
      true
    );
  });

  it('does not swallow other failures', () => {
    assert.equal(isAlreadyPublishedError('npm error code E401\nUnable to authenticate'), false);
    assert.equal(isAlreadyPublishedError('npm error code E409\nConflict'), false);
  });
});

describe('releaseCommit (spec 073)', () => {
  it('decides for the triggering commit, not for HEAD left on changeset-release/main', () => {
    assert.equal(
      releaseCommit({ GITHUB_SHA: 'f4c22a9c32808186e374dccb705eb3a20b05cd1e' }),
      'f4c22a9c32808186e374dccb705eb3a20b05cd1e'
    );
  });

  it('falls back to HEAD outside CI', () => {
    assert.equal(releaseCommit({}), 'HEAD');
    assert.equal(releaseCommit({ GITHUB_SHA: '  ' }), 'HEAD');
  });
});

describe('releaseTargetSha (L01 finalize: tag the original publication commit)', () => {
  const original = '6563c94cdaafa4d842cbe6dbd96c4269a74046d4';
  const tooling = 'f5b5a539c60fffd31d761a7455ef742b2869ddbf';

  it('prefers RELEASE_TARGET_SHA over the runner-reserved GITHUB_SHA', () => {
    assert.equal(releaseTargetSha({ RELEASE_TARGET_SHA: original, GITHUB_SHA: tooling }), original);
  });

  it('falls back to GITHUB_SHA, or nothing', () => {
    assert.equal(releaseTargetSha({ GITHUB_SHA: tooling }), tooling);
    assert.equal(releaseTargetSha({ RELEASE_TARGET_SHA: ' ' }), undefined);
  });

  it('refuses a missing or invalid candidate SHA', () => {
    for (const bad of ['6563c94', 'main', original.toUpperCase(), `${original}0`]) {
      assert.throws(() => releaseTargetSha({ RELEASE_TARGET_SHA: bad }), /40-character/);
    }
  });

  it('an existing release whose tag points elsewhere is refused, not treated as done', () => {
    assert.doesNotThrow(() => assertTagTarget('v1.0.0-rc.2', original, original));
    assert.throws(() => assertTagTarget('v1.0.0-rc.2', tooling, original), /points at f5b5a53/);
    assert.throws(() => assertTagTarget('v1.0.0-rc.2', undefined, original), /nothing/);
  });
});

describe('release-rc.yml finalize job (static guards)', () => {
  const yml = readFileSync(new URL('../.github/workflows/release-rc.yml', import.meta.url), 'utf8');
  const finalize = yml.slice(yml.indexOf('  finalize-rc:'));

  it('only runs in finalize mode and never publishes or mutates tags', () => {
    assert.match(finalize, /if: inputs\.mode == 'finalize'/);
    assert.doesNotMatch(finalize, /npm publish|release:publish-unpublished|dist-tag|pnpm publish/);
    assert.match(finalize, /--phase finalize/);
    assert.match(finalize, /--baseline/);
  });

  it('tags the original candidate SHA, not the dispatched tooling ref', () => {
    assert.match(finalize, /RELEASE_TARGET_SHA: \$\{\{ inputs\.sha \}\}/);
    assert.doesNotMatch(finalize, /^\s+GITHUB_SHA:/m);
  });

  it('creates the prerelease only after the verification step', () => {
    assert.ok(finalize.indexOf('--phase finalize') < finalize.indexOf('create-github-release.mjs'));
  });
});

describe('stable publication', () => {
  it('only authorizes the commit that introduces a stable version', (t) => {
    const cwd = mkdtempSync(join(tmpdir(), 'forge-stable-release-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
    git('init', '--quiet');
    git('config', 'user.email', 'tests@example.com');
    git('config', 'user.name', 'Release Tests');
    const pkg = join(cwd, 'packages', 'core');
    mkdirSync(pkg, { recursive: true });
    const commitVersion = (version) => {
      writeFileSync(
        join(pkg, 'package.json'),
        JSON.stringify({ name: '@forge-cms/core', version })
      );
      git('add', 'packages');
      git('commit', '--quiet', '-m', version);
    };
    const output = join(cwd, 'outputs');
    const mode = () => {
      writeFileSync(output, '');
      execFileSync(
        process.execPath,
        [fileURLToPath(new URL('./release-mode.mjs', import.meta.url))],
        {
          cwd,
          env: { ...process.env, GITHUB_SHA: git('rev-parse', 'HEAD'), GITHUB_OUTPUT: output }
        }
      );
      return readFileSync(output, 'utf8');
    };

    commitVersion('1.1.0');
    assert.match(mode(), /^publish=false$/m);
    commitVersion('1.2.0');
    assert.match(mode(), /^publish=true$/m);
    git('commit', '--quiet', '--allow-empty', '-m', 'Unrelated main push');
    assert.match(mode(), /^publish=false$/m);
    commitVersion('1.3.0-rc.0');
    assert.match(mode(), /^publish=false$/m);
  });

  it('keeps stable publishing protected and separate from creating the version PR', () => {
    const yml = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
    const stable = yml.slice(yml.indexOf('  release:\n'), yml.indexOf('  deploy:\n'));
    assert.match(stable, /environment: npm-release/);
    assert.match(stable, /id-token: write/);
    assert.match(stable, /github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
    assert.doesNotMatch(stable, /NODE_AUTH_TOKEN|NPM_TOKEN|registry-url:|publish: pnpm/);
    // Spec 108 (2026-12-22): the whole job is skipped, so no approval is asked for, without a new version.
    assert.match(stable, /needs: \[release-plan\]/);
    assert.match(stable, /&&\s+needs\.release-plan\.outputs\.publish == 'true'\n/);
    assert.equal(yml.match(/run: pnpm release:publish-unpublished/g)?.length, 1);
    assert.match(stable, /run: pnpm release:publish-unpublished/);
    assert.ok(
      stable.indexOf('npm install --global npm@') < stable.indexOf('release:publish-unpublished')
    );
  });

  it('plans the release after every check, without an approval or a way to publish', () => {
    const yml = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
    const plan = yml.slice(yml.indexOf('  release-plan:\n'), yml.indexOf('  release:\n'));
    assert.match(plan, /needs: \[checks, e2e, certify, reliability, stability\]/);
    assert.match(plan, /github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
    assert.match(plan, /publish: \$\{\{ steps\.mode\.outputs\.publish \}\}/);
    assert.match(plan, /uses: changesets\/action@/);
    assert.doesNotMatch(plan, /environment:|id-token|NPM_TOKEN|release:publish|publish: pnpm/);
  });
});
