// Turns a quickstart page into the ordered steps a reader performs. Pure; see `follow-guides.mjs`.

const FENCE = /^(?:<!-- snippet: (\S+) -->\n\n)?```(\w+)\n([\s\S]*?)\n```$/gm;

/** `docs/examples/<example>/<path in the reader's project>` */
const projectPath = (snippet) => snippet.split('/').slice(3).join('/');

/**
 * - `run`: an ```sh block
 * - `write`: a snippet block; `path` is relative to the project
 * - `merge`: a ```json block whose first line is `// <file> (add)`
 * Any other block (expected output, for example) is not a step.
 */
export function guideSteps(markdown) {
  const steps = [];
  for (const [, snippet, language, code] of markdown.matchAll(FENCE)) {
    if (snippet) steps.push({ kind: 'write', path: projectPath(snippet), code });
    else if (language === 'sh') steps.push({ kind: 'run', code });
    else if (language === 'json') {
      const add = /^\/\/ (\S+) \(add\)\n([\s\S]*)$/.exec(code);
      if (add) steps.push({ kind: 'merge', path: add[1], code: add[2] });
    }
  }
  return steps;
}
