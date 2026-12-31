import { describe, expect, it } from 'vitest';
import { FORGE_CHANNELS, agentInstallCommand } from './forge-release';
import { activeStageIndex, agentAvailabilityNote, agentTerminal } from './showcase-data';
import { englishText, inEnglish } from './i18n/english.testing';

describe('the section being read', () => {
  it('activates the last stage whose top crossed the reading line', () => {
    const line = 450;
    // Before the story: the first stage is active, never "none".
    expect(activeStageIndex([900, 1500, 2100, 2700, 3300], line)).toBe(0);
    expect(activeStageIndex([-200, 300, 900, 1500, 2100], line)).toBe(1);
    expect(activeStageIndex([-900, -400, 449, 1000, 1600], line)).toBe(2);
    // Exactly on the line counts as crossed.
    expect(activeStageIndex([-900, -400, 450, 1000, 1600], line)).toBe(2);
    // Past the end: the final stage stays active, so it is always reachable.
    expect(activeStageIndex([-3000, -2400, -1800, -1200, -600], line)).toBe(4);
  });

  it('is monotonic while scrolling down', () => {
    const tops = [600, 1200, 1800, 2400, 3000];
    let previous = 0;
    for (let scrolled = 0; scrolled <= 3200; scrolled += 40) {
      const index = activeStageIndex(
        tops.map((top) => top - scrolled),
        450
      );
      expect(index).toBeGreaterThanOrEqual(previous);
      previous = index;
    }
    expect(previous).toBe(4);
  });
});

describe('Agent Kit terminal', () => {
  it('leads with the spec 096 one-command init and stays read-only', () => {
    const rows = inEnglish(agentTerminal) as { kind: string; text: string; detail?: string }[];
    expect(rows[0]).toEqual({ kind: 'command', text: 'pnpm exec forge-cms-agent init' });
    expect(rows.some((row) => row.text.includes('8 ForgeCMS skills'))).toBe(true);
    const copy = JSON.stringify(rows).toLowerCase();
    // The MCP never writes, creates or publishes CMS content.
    expect(copy).not.toMatch(/forge_(create|update|write|publish|delete)/);
    expect(rows.at(-1)?.detail).toMatch(/reviewed by you/);
  });

  it('labels availability from registry truth only', () => {
    expect(englishText(agentAvailabilityNote()).includes('not on npm yet')).toBe(
      !FORGE_CHANNELS.agentPublished
    );
    // The terminal never shows an install of the package itself.
    expect(JSON.stringify(inEnglish(agentTerminal))).not.toMatch(/pnpm add|npm install/);
    expect(agentInstallCommand() === null).toBe(!FORGE_CHANNELS.agentPublished);
  });
});
