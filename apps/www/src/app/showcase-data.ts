import { FORGE_CHANNELS } from './forge-release';
import type { SiteMessageKey, SiteText } from './i18n/i18n';

/**
 * Content of the Agent Kit page (spec 097). Visible copy is a catalog key (spec 101); code, commands,
 * file paths and product names are not translated, so they stay literal here.
 */

/**
 * The stage the reader is on: the last stage whose top has crossed the reading line. `tops` are the
 * stages' viewport-relative tops (in DOM order), `line` the reading line (half the viewport height).
 * Before the first stage reaches the line the first is active; it never returns -1.
 */
export function activeStageIndex(tops: readonly number[], line: number): number {
  let active = 0;
  tops.forEach((top, index) => {
    if (top <= line) active = index;
  });
  return active;
}

/** The Agent Kit terminal (spec 096 `forge-cms-agent init`), as staged rows. */
export interface TerminalRow {
  kind: 'command' | 'ok' | 'note' | 'prompt' | 'tool' | 'result';
  text: SiteText;
  detail?: SiteText;
}

export const agentTerminal: readonly TerminalRow[] = [
  { kind: 'command', text: { literal: 'pnpm exec forge-cms-agent init' } },
  {
    kind: 'ok',
    text: { key: 'agentKit.terminal.mcp' },
    detail: { key: 'agentKit.terminal.mcpDetail' }
  },
  { kind: 'ok', text: { key: 'agentKit.terminal.skills' }, detail: { literal: '.claude/skills/' } },
  {
    kind: 'ok',
    text: { key: 'agentKit.terminal.docs' },
    detail: { key: 'agentKit.terminal.docsDetail' }
  },
  {
    kind: 'ok',
    text: { key: 'agentKit.terminal.doctor' },
    detail: { literal: 'forge_project_doctor' }
  },
  { kind: 'prompt', text: { key: 'agentKit.terminal.prompt' } },
  {
    kind: 'tool',
    text: { literal: 'forge_project_detect' },
    detail: { key: 'agentKit.terminal.detect' }
  },
  {
    kind: 'tool',
    text: { literal: 'forge_docs_search' },
    detail: { key: 'agentKit.terminal.search' }
  },
  {
    kind: 'tool',
    text: { literal: 'forgecms-localization' },
    detail: { key: 'agentKit.terminal.skill' }
  },
  {
    kind: 'result',
    text: { key: 'agentKit.terminal.result' },
    detail: { key: 'agentKit.terminal.resultDetail' }
  }
];

export const agentRoles = [
  { name: { literal: 'MCP' }, role: 'agentKit.roles.mcp' },
  { name: { key: 'agentKit.skills' }, role: 'agentKit.roles.skills' },
  { name: { key: 'agentKit.roles.agent' }, role: 'agentKit.roles.agentRole' }
] as const satisfies readonly { name: SiteText; role: SiteMessageKey }[];

/** What the Agent Kit section says about availability. Derived from registry truth only. */
export function agentAvailabilityNote(): 'agentKit.published' | 'agentKit.candidate' {
  return FORGE_CHANNELS.agentPublished ? 'agentKit.published' : 'agentKit.candidate';
}
