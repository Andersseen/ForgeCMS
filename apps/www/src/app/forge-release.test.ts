/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import {
  CURRENT_FORGE_VERSION,
  CURRENT_RC_VERSION,
  FORGE_CHANNELS,
  FORGE_PACKAGES,
  agentInstallCommand,
  packageVersionLabel
} from './forge-release';

// Stable publication recorded by main CI run 39063229523; keep the accepted RC as release history
// and Agent Kit as experimental.
describe('release channels', () => {
  it('is the version of every public package, read and not written', () => {
    const versions = import.meta.glob<string>('../../../../packages/*/package.json', {
      import: 'version',
      eager: true
    });
    expect(Object.keys(versions)).toHaveLength(FORGE_PACKAGES.length);
    expect(new Set(Object.values(versions))).toEqual(new Set([CURRENT_FORGE_VERSION]));
    expect(CURRENT_FORGE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('names the public candidate as a prerelease, never the stable version', () => {
    expect(CURRENT_RC_VERSION).toBe('1.0.0-rc.2');
    expect(CURRENT_RC_VERSION).toMatch(/^1\.0\.0-rc\.\d+$/);
    expect(CURRENT_RC_VERSION).not.toBe(CURRENT_FORGE_VERSION);
  });

  it('reports the candidate and the Agent Kit as published', () => {
    expect(FORGE_CHANNELS.rcPublished).toBe(true);
    expect(FORGE_CHANNELS.stablePublished).toBe(true);
    expect(FORGE_CHANNELS.agentPublished).toBe(true);
  });

  it('labels Agent Kit with the stable package version while preserving its experimental status', () => {
    expect(packageVersionLabel({ name: 'agent' })).toBe(CURRENT_FORGE_VERSION);
    expect(packageVersionLabel({ name: 'core' })).toBe(CURRENT_FORGE_VERSION);
    expect(agentInstallCommand()).toBe(`pnpm add -D @forge-cms/agent@${CURRENT_FORGE_VERSION}`);
  });

  it('lists twelve packages of which only the Agent Kit is experimental', () => {
    expect(FORGE_PACKAGES).toHaveLength(12);
    expect(
      FORGE_PACKAGES.filter((pkg) => pkg.availability === 'experimental').map((pkg) => pkg.name)
    ).toEqual(['agent']);
  });
});
