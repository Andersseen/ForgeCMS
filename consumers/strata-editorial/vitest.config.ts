import ts from 'typescript';
import { defineConfig, type Plugin } from 'vitest/config';

// Unit tests run the ForgeCMS Local API on in-memory adapters; no Vite/Analog/Strata build involved.
// Strata controllers use STANDARD decorators (the root tsconfig's experimentalDecorators is for Angular).
// Vite 8 transforms with Oxc, which cannot lower standard decorators yet, so the TypeScript compiler does it.
const standardDecorators: Plugin = {
  name: 'standard-decorators',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('.ts') || id.includes('/node_modules/') || !/^\s*@[A-Z]\w*\(/m.test(code))
      return null;
    const output = ts.transpileModule(code, {
      fileName: id,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        experimentalDecorators: false,
        sourceMap: true
      }
    });
    return { code: output.outputText, map: output.sourceMapText };
  }
};

export default defineConfig({
  plugins: [standardDecorators],
  test: { include: ['tests/**/*.test.ts'], environment: 'node' }
});
