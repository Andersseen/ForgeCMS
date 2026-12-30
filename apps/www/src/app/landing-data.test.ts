import { describe, expect, it } from 'vitest';
import {
  CURRENT_FORGE_VERSION,
  FORGE_CHANNELS,
  FORGE_PACKAGES,
  agentInstallCommand,
  packageVersionLabel
} from './forge-release';
import { analyticsFacts, capabilityGroups, packages } from './landing-data';
import { ROADMAP_CARDS, V2_MILESTONES } from './roadmap-data';
import { englishText, inEnglish } from './i18n/english.testing';

describe('landing content', () => {
  it('derives every stable package card from the one current version', () => {
    expect(CURRENT_FORGE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(packages.map((pkg) => pkg.name)).toEqual(FORGE_PACKAGES.map((pkg) => pkg.name));
    const stable = packages.filter((pkg) => pkg.availability === 'stable');
    expect(new Set(stable.map((pkg) => pkg.version))).toEqual(new Set([CURRENT_FORGE_VERSION]));
  });

  it('lists all twelve public packages, including s3 and the experimental agent', () => {
    expect(packages.map((pkg) => pkg.name)).toEqual([
      'core',
      'db',
      'auth',
      'storage',
      's3',
      'api',
      'runtime',
      'cloudflare',
      'angular',
      'admin',
      'testing',
      'agent'
    ]);
    expect(
      packages.filter((pkg) => pkg.availability === 'experimental').map((p) => p.name)
    ).toEqual(['agent']);
  });

  it('shows the stable version for the published experimental Agent Kit', () => {
    const agent = packages.find((pkg) => pkg.name === 'agent');
    expect(agent?.version).toBe(packageVersionLabel({ name: 'agent' }));
    expect(agent?.version).toBe(CURRENT_FORGE_VERSION);
    // The install command exists exactly when the registry confirms the package.
    expect(agentInstallCommand() !== null).toBe(FORGE_CHANNELS.agentPublished);
    if (!FORGE_CHANNELS.agentPublished) expect(agentInstallCommand()).toBeNull();
  });

  it('describes capabilities, not a future', () => {
    const copy = JSON.stringify(inEnglish(capabilityGroups));
    expect(copy).not.toMatch(/future|0\.4\./i);
    expect(copy).not.toMatch(/production[- ]ready|payload replacement|1\.0 stable/i);
  });

  it('groups capabilities by value', () => {
    expect(capabilityGroups.map((group) => group.id)).toEqual([
      'content',
      'backend',
      'angular',
      'operations'
    ]);
  });

  it('shows only the Analytics metrics that exist', () => {
    const copy = JSON.stringify(inEnglish(analyticsFacts)).toLowerCase();
    for (const absent of ['unique visitor', 'session', 'funnel', 'heatmap', 'conversion'])
      expect(copy).not.toContain(absent);
  });

  it('shows the canonical V2 checkpoint statuses', () => {
    expect(V2_MILESTONES).toHaveLength(10);
    expect(V2_MILESTONES[0]?.id).toBe('V2-01');
    expect(V2_MILESTONES[0]?.status).toBe('Shipped');
    expect(V2_MILESTONES.filter(({ status }) => status === 'Next').map(({ id }) => id)).toEqual([
      'V2-06'
    ]);
  });

  it('shows the canonical milestone text in English, from the catalog', () => {
    for (const [index, card] of ROADMAP_CARDS.entries()) {
      const milestone = V2_MILESTONES[index];
      expect(englishText(card.titleKey)).toBe(milestone?.title);
      expect(englishText(card.summaryKey)).toBe(milestone?.summary);
      expect(englishText(card.statusKey)).toBe(milestone?.status);
    }
  });
});
