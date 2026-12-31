/**
 * The collection of the home page: the code a visitor reads, the project the screenshots and the video
 * were taken from (`scripts/capture/capture-admin.ts`) and the two switches between them. The capture
 * script writes this exact text to the project, so the picture is always what the code produces.
 */
export interface LiveModelOptions {
  /** `drafts: true`: the list gains a status, its filters and the Publish button. */
  drafts: boolean;
  /** One more field in the model, and so in the form. */
  duration: boolean;
}

export type LiveModelSwitch = keyof LiveModelOptions;

export interface LiveModelLine {
  text: string;
  /** Set on a line that only exists while its switch is on. */
  from?: LiveModelSwitch;
}

const LINES: readonly LiveModelLine[] = [
  { text: `import { defineCollection, defineField } from '@forge-cms/core';` },
  { text: `` },
  { text: `export const services = defineCollection({` },
  { text: `  slug: 'services',` },
  { text: `  drafts: true,`, from: 'drafts' },
  { text: `  admin: { useAsTitle: 'name' },` },
  { text: `  fields: {` },
  { text: `    name: defineField.text({ required: true }),` },
  { text: `    summary: defineField.textarea(),` },
  { text: `    price: defineField.number({ min: 0 }),` },
  { text: `    duration: defineField.select({`, from: 'duration' },
  { text: `      options: ['30 min', '45 min', '60 min']`, from: 'duration' },
  { text: `    }),`, from: 'duration' },
  { text: `    bookable: defineField.boolean()` },
  { text: `  }` },
  { text: `});` }
];

export function liveModelLines(options: LiveModelOptions): readonly LiveModelLine[] {
  return LINES.filter((line) => line.from === undefined || options[line.from]);
}

export function liveModelCode(options: LiveModelOptions): string {
  return liveModelLines(options)
    .map((line) => line.text)
    .join('\n');
}

/** What the switches change on screen: `drafts` the list, `duration` the form. */
export function liveModelShots(
  options: LiveModelOptions,
  theme: 'light' | 'dark'
): { list: string; form: string } {
  return {
    list: `list-${options.drafts ? 'drafts' : 'base'}-${theme}.webp`,
    form: `form-${options.duration ? 'duration' : 'base'}-${theme}.webp`
  };
}
